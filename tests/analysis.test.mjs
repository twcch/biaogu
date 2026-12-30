import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, PATTERNS, rankGroups } from '../analysis.js';

function stock(closes, id = '2330', sector = '半導體業') {
  const bars = closes.map((close, i) => ({
    date: new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10),
    open: close, high: close + 1, low: close - 1, close,
    volume: 1_000_000, amount: close * 1_000_000,
    change: i ? close - closes[i - 1] : null,
  }));
  return { id, name: '示例', sector, market: '上市', bars };
}

const flat = n => Array(n).fill(100);
const rising = n => Array.from({ length: n }, (_, i) => 100 + i);

test('single quote uses the exchange price change and leaves unavailable history blank', () => {
  const s = stock([105]);
  s.bars[0].change = 5;
  const [quote, empty] = analyze([s, stock([], '1111')]);
  assert.equal(quote.pct, 5);
  assert.equal(quote.close, 105);
  assert.equal(quote.change, 5);
  assert.equal(quote.amount, 105_000_000);
  assert.equal(quote.volume, 1_000_000);
  assert.equal(quote.ma5, null);
  assert.equal(quote.score, null);
  assert.deepEqual(quote.factors, { technical: null, chips: null, industry: null });
  assert.deepEqual(quote.patterns, []);
  for (const key of ['close', 'change', 'pct', 'amount', 'volume', 'ma5', 'ma20', 'ma60', 'score']) {
    assert.equal(empty[key], null, key);
  }
  assert.equal(s.score, undefined);
  assert.equal(quote.name, s.name);
  assert.deepEqual(quote.bars, s.bars);
});

test('missing and invalid reference prices do not create a flat move or a synthetic gap', () => {
  const s = stock([180, 100]);
  s.bars.at(-1).change = null;
  assert.equal(analyze([s])[0].pct, null);
  s.bars.at(-1).change = 100;
  assert.equal(analyze([s])[0].pct, null);
  s.bars.at(-1).change = 0;
  assert.equal(analyze([s])[0].pct, 0);
});

test('averages and trend patterns only use full windows and confirmed crossings', () => {
  const [short, risingStock, crossover] = analyze([
    stock(rising(20)), stock(rising(60), '2331'), stock([...flat(60), 102], '2332'),
  ]);
  assert.equal(short.ma5, 117);
  assert.equal(short.ma20, 109.5);
  assert.equal(short.ma60, null);
  assert.equal(short.factors.technical, null);
  assert.equal(risingStock.ma60, 129.5);
  assert.ok(risingStock.patterns.includes('bullish'));
  assert.ok(!risingStock.patterns.includes('golden'));
  assert.ok(crossover.patterns.includes('golden'));
  assert.ok(crossover.patterns.includes('breakout'));
  assert.ok(!crossover.patterns.includes('volume'));
});

test('no missing volume or institutional net is treated as a zero observation', () => {
  const s = stock(flat(20));
  for (const r of s.bars) r.net = 50_000;
  const [full] = analyze([s]);
  assert.equal(full.factors.chips, 85);
  assert.equal(full.score, 85);
  s.bars[0].volume = null;
  assert.equal(analyze([s])[0].score, null);
  s.bars[0].volume = 1_000_000;
  s.bars[0].net = null;
  assert.equal(analyze([s])[0].score, null);
  for (const r of s.bars) r.net = 0;
  assert.equal(analyze([s])[0].factors.chips, 30);
});

test('sector breadth and median return use a same-day peer sample, and weights are normalized', () => {
  const s = stock([...flat(20), 110]);
  const peer = stock([...flat(20), 90], '2331');
  const [single] = analyze([s]);
  assert.equal(single.factors.industry, null);
  assert.equal(single.score, Math.round(single.factors.technical));
  const [a, b] = analyze([s, peer]);
  assert.equal(a.factors.industry, 50);
  assert.equal(b.factors.industry, 50);
  assert.equal(a.score, Math.round((a.factors.technical * 30 + 50 * 25) / 55));
  assert.ok(a.score > b.score);
  assert.equal(analyze([s, stock(flat(22), '2332')])[0].factors.industry, null);
  assert.equal(analyze([s, peer, stock([], '2333'), stock([], '2334'), stock([], '2335')])[0].factors.industry, null);
});

test('price must exceed the prior high and volume must reach 1.3 times the prior average', () => {
  const s = stock([...flat(30), 101]);
  s.bars.at(-1).volume = 1_300_000;
  const [atHigh] = analyze([s]);
  assert.ok(!atHigh.patterns.includes('breakout'));
  assert.ok(atHigh.patterns.includes('volume'));
  Object.assign(s.bars.at(-1), { close: 103, high: 104, change: 3 });
  assert.ok(analyze([s])[0].patterns.includes('base'));
  s.bars.at(-1).volume--;
  const [thin] = analyze([s]);
  assert.ok(thin.patterns.includes('breakout'));
  assert.ok(!thin.patterns.includes('base'));
  assert.ok(!thin.patterns.includes('volume'));
});

test('group order uses amount-weighted moves, ignores duplicate IDs and sorts unavailable groups last', () => {
  const stocks = [
    { id: '2330', pct: 5, amount: 3e7 },
    { id: '2331', pct: -3, amount: 1e7 },
    { id: '2332', pct: null, amount: 2e7 },
    { id: '2333', pct: 2, amount: 0 },
  ];
  const groups = [
    { name: '下跌', ids: ['2331'] },
    { name: '缺值', ids: ['2332', '2333'] },
    { name: '上漲', ids: ['2330', '2331', '2330'] },
  ];
  const rows = rankGroups(stocks, groups);
  assert.deepEqual(rows.map(r => r.name), ['上漲', '下跌', '缺值']);
  assert.deepEqual(rows[0], { name: '上漲', ids: ['2330', '2331'], amount: 4e7, pct: 3, up: 1, down: 1 });
  assert.equal(rows[2].pct, null);
  assert.equal(groups[2].ids.length, 3);
});

test('the four longer shapes require a breakout on rising volume and complete prior windows', () => {
  const fives = [...Array(9).fill(100), ...Array(9).fill(94), ...Array(9).fill(85),
    ...Array(9).fill(94), ...Array(9).fill(100)];
  const bottoms = flat(45);
  bottoms[10] = 90;
  bottoms[31] = 91;
  const triangle = [90, 93, 96].flatMap(start => [start, ...flat(9)]);
  const examples = {
    round: fives,
    cup: [...fives, 100, 99, 99, 98, 98, 97, 97],
    double: bottoms,
    ascending: triangle,
  };
  for (const [key, history] of Object.entries(examples)) {
    const s = stock([...history, 104]);
    s.bars.at(-1).volume = 1_500_000;
    const [row] = analyze([s]);
    assert.ok(row.patterns.includes(key), key);
    assert.ok(row.patterns.every(id => Object.hasOwn(PATTERNS, id)));
    const shorter = { ...s, bars: s.bars.slice(1) };
    assert.ok(!analyze([shorter])[0].patterns.includes(key), key);
    s.bars.at(-1).volume = 1_000_000;
    assert.ok(!analyze([s])[0].patterns.includes(key), key);
  }
});

test('a V reversal, unequal troughs and a steep handle do not trigger bowl, double or cup', () => {
  const check = closes => {
    const s = stock([...closes, 104]);
    s.bars.at(-1).volume = 1_500_000;
    return analyze([s])[0].patterns;
  };
  const v = flat(45);
  v[25] = 90;
  assert.ok(!check(v).includes('round'));
  v[10] = 82;
  assert.ok(!check(v).includes('double'));
  const bowl = [100, 94, 85, 94, 100].flatMap(n => Array(9).fill(n));
  assert.ok(!check([...bowl, 99, 98, 98, 96, 95, 93, 88]).includes('cup'));
});

test('price stability and zero trading volume cannot create a breakout', () => {
  const s = stock(Array(130).fill(100.1));
  for (const b of s.bars) {
    b.net = 0;
    b.volume = 0;
  }
  const [row] = analyze([s]);
  assert.equal(row.factors.chips, null);
  assert.equal(row.factors.technical, 38);
  assert.deepEqual(row.patterns, []);
});

test('the 7% bowl depth and 2.5% triangle ceiling include their exact limits', () => {
  const bowl = stock([...([100, 97, 94, 97, 100].flatMap(n => Array(9).fill(n))), 105]);
  bowl.bars.at(-1).volume = 1_500_000;
  assert.ok(analyze([bowl])[0].patterns.includes('round'));
  const triangle = stock([...[90, 93, 96].flatMap(start => [start, ...Array(9).fill(99)]), 105]);
  triangle.bars.at(-1).volume = 1_500_000;
  triangle.bars[2].high = 102.5;
  assert.ok(analyze([triangle])[0].patterns.includes('ascending'));
  triangle.bars[2].high = 102.51;
  assert.ok(!analyze([triangle])[0].patterns.includes('ascending'));
});
