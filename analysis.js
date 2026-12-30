// Inputs are validated, ascending daily bars. Prices are unadjusted, quantities
// are shares, and an absent exchange reference price stays unknown.
export const PATTERNS = Object.freeze({
  breakout: '突破前高', base: '突破平台', bullish: '均線多頭', golden: '月線上穿季線',
  volume: '帶量上漲', double: '雙底突破', round: '圓底突破', cup: '杯柄突破', ascending: '上升三角形',
});

const clamp = n => Math.max(0, Math.min(100, n));
const sum = values => values.reduce((a, b) => a + b, 0);
const mean = values => sum(values) / values.length;
const high = bars => Math.max(...bars.map(b => b.high));
const low = bars => Math.min(...bars.map(b => b.low));
// Prevent a flat price series from creating false crosses due to floating-point
// summation over different windows. Keep precision well beyond the price tick.
const ma = (bars, n) => bars.length < n ? null
  : Math.round(mean(bars.slice(-n).map(b => b.close)) * 1e8) / 1e8;
const percent = (part, base) => Math.round(part / base * 1e10) / 1e8;
const rate = (value, base) => percent(value - base, base);
const netChange = bars => rate(bars.at(-1).close, bars.at(-21).close);

function technical(bars, ma5, ma20, ma60) {
  if (bars.length < 21) return null;
  const close = bars.at(-1).close;
  const trend = [close > ma20, ma5 > ma20];
  if (ma60 !== null) trend.push(ma20 > ma60);
  const slope = rate(ma20, ma(bars.slice(0, -1), 20));
  const drawdown = rate(close, Math.max(...bars.slice(-20).map(b => b.close)));
  const deviation = rate(close, ma20);
  return Math.round(40 * trend.filter(Boolean).length / trend.length
    + .25 * clamp(50 + 2 * netChange(bars))
    + .2 * clamp(50 + 50 * slope)
    + .15 * clamp(100 + 4 * drawdown - 3 * Math.max(0, deviation - 15)));
}

function chips(bars) {
  const recent = bars.slice(-20);
  if (recent.length < 20 || recent.some(b => !Number.isFinite(b.net) || !Number.isFinite(b.volume))) return null;
  const volume = sum(recent.map(b => b.volume));
  if (volume <= 0) return null;
  const ratio = 100 * sum(recent.map(b => b.net)) / volume;
  const positive = recent.filter(b => b.net > 0).length / recent.length;
  return Math.round(.6 * clamp(50 + 5 * ratio) + 40 * positive);
}

function scoreIndustry(members) {
  // Don't mix days across different releases, or treat a lone stock as a sector.
  const latest = members.reduce((date, s) => s.asOf > date ? s.asOf : date, '');
  const sample = members.filter(s => s.asOf === latest && s.factors.technical !== null);
  if (sample.length < 2 || sample.length * 2 < members.length) return;
  const breadth = sample.filter(s => s.close > s.ma20).length / sample.length;
  const rates = sample.map(s => netChange(s.bars)).sort((a, b) => a - b);
  const mid = Math.floor(rates.length / 2);
  const median = rates.length % 2 ? rates[mid] : (rates[mid - 1] + rates[mid]) / 2;
  const score = Math.round(60 * breadth + .4 * clamp(50 + 2 * median));
  for (const s of sample) s.factors.industry = score;
}

function weightedScore(factors) {
  let weight = 0, points = 0;
  for (const [key, w] of [['technical', 30], ['chips', 30], ['industry', 25]]) {
    if (factors[key] === null) continue;
    weight += w;
    points += w * factors[key];
  }
  return weight ? Math.round(points / weight) : null;
}

// A trough must have three sessions on either side. The signal day is
// excluded from both the shape and its neckline.
function doubleBottom(bars, close) {
  const lows = [];
  for (let i = 3; i < bars.length - 3; i++) {
    const v = bars[i].low;
    if (v === low(bars.slice(i - 3, i + 4)) && v < bars[i - 1].low) lows.push(i);
  }
  for (let k = 1; k < lows.length; k++) {
    const a = lows[k - 1], b = lows[k];
    if (b - a < 10 || bars.length - b > 20) continue;
    const neck = high(bars.slice(a + 1, b));
    const depth = percent(neck - Math.min(bars[a].low, bars[b].low), neck);
    if (depth >= 5 && depth <= 45 && percent(Math.abs(bars[a].low - bars[b].low), neck) <= 3.5
        && high(bars.slice(b)) <= neck && close > neck) return true;
  }
  return false;
}

// A 45-session bowl has five nine-session segments. Checking the average
// of each segment rejects a single-day drop followed by an immediate rebound.
function bowl(bars) {
  const [a, b, c, d, e] = [0, 9, 18, 27, 36].map(i => ma(bars.slice(i, i + 9), 9));
  const rim = Math.max(a, e);
  const depth = rim - low(bars);
  const depthPct = percent(depth, rim);
  if (a > b && b > c && c < d && d < e && percent(Math.abs(a - e), rim) < 7
      && depthPct >= 7 && depthPct <= 40) return { rim, depth };
  return null;
}

function detect({ bars, close, change, volume, ma5, ma20, ma60 }) {
  if (bars.length < 21) return [];
  const matches = [];
  const prior = bars.slice(0, -1);
  const history = prior.slice(-20);
  if (close > high(history)) matches.push('breakout');
  if (ma60 !== null && close > ma5 && ma5 > ma20 && ma20 > ma60) matches.push('bullish');
  if (prior.length >= 60 && ma20 > ma60 && ma(prior, 20) <= ma(prior, 60)) matches.push('golden');
  const avg = mean(history.map(b => b.volume));
  if (!(change > 0 && avg > 0 && volume * 10 >= 13 * avg)) return matches;
  matches.push('volume');

  if (prior.length >= 30) {
    const box = prior.slice(-30);
    if (close > high(box)) {
      if (percent(high(box) - low(box), ma(box, 30)) <= 18) matches.push('base');
      const [a, b, c] = [0, 10, 20].map(i => box.slice(i, i + 10));
      const tops = [high(a), high(b), high(c)];
      if (rate(Math.max(...tops), Math.min(...tops)) <= 2.5
          && low(a) < low(b) && low(b) < low(c) && rate(low(c), low(a)) > 3) matches.push('ascending');
    }
  }
  if (prior.length >= 45) {
    const window = prior.slice(-45);
    if (doubleBottom(window, close)) matches.push('double');
    if (close > high(window) && bowl(window)) matches.push('round');
  }
  if (prior.length >= 52) {
    const cup = bowl(prior.slice(-52, -7)), handle = prior.slice(-7);
    if (cup && handle.at(-1).close < handle[0].close && close > high(handle)
        && low(handle) < cup.rim && percent(cup.rim - low(handle), cup.depth) <= 45
        && rate(high(handle), cup.rim) <= 4) matches.push('cup');
  }
  return matches;
}

export function analyze(stocks) {
  const sectors = new Map();
  const result = stocks.map(stock => {
    const bars = stock.bars ?? [], last = bars.at(-1);
    const close = last?.close ?? null, change = last?.change ?? null;
    const pct = change !== null && close - change > 0 ? change / (close - change) * 100 : null;
    const ma5 = ma(bars, 5), ma20 = ma(bars, 20), ma60 = ma(bars, 60);
    const row = {
      ...stock, bars, asOf: last?.date ?? null, close, change, pct,
      amount: last?.amount ?? null, volume: last?.volume ?? null, ma5, ma20, ma60,
      factors: { technical: technical(bars, ma5, ma20, ma60), chips: chips(bars), industry: null },
    };
    row.patterns = detect(row);
    if (stock.sector && stock.sector !== '未分類') {
      if (!sectors.has(stock.sector)) sectors.set(stock.sector, []);
      sectors.get(stock.sector).push(row);
    }
    return row;
  });
  for (const members of sectors.values()) scoreIndustry(members);
  for (const row of result) row.score = weightedScore(row.factors);
  return result;
}

export function rankGroups(stocks, groups) {
  const byId = new Map(stocks.map(s => [s.id, s]));
  const rows = groups.map(group => {
    const ids = [...new Set(group.ids)];
    const quotes = ids.map(id => byId.get(id)).filter(s => Number.isFinite(s?.pct) && s.amount > 0);
    const amount = sum(quotes.map(s => s.amount));
    return {
      name: group.name, ids, amount,
      pct: amount ? sum(quotes.map(s => s.pct * s.amount)) / amount : null,
      up: quotes.filter(s => s.pct > 0).length, down: quotes.filter(s => s.pct < 0).length,
    };
  });
  return rows.sort((a, b) => (b.pct ?? -Infinity) - (a.pct ?? -Infinity) || b.amount - a.amount);
}
