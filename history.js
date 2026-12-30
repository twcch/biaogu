// 單一上市股按月份補日 K。所有同頁查詢共用起始時間限制。
const endpoint = 'https://www.twse.com.tw/rwd/zh/afterTrading/STOCK_DAY';
const months = new Map();
let nextStart = 0;

function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', cancel);
      resolve();
    }, ms);
    function cancel() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal?.addEventListener('abort', cancel, { once: true });
  });
}

function number(value) {
  if (Number.isFinite(value)) return value;
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!/^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(text)) return null;
  const n = Number(text.replaceAll(',', ''));
  return Number.isFinite(n) ? n : null;
}

function parseRow(row, month) {
  if (!Array.isArray(row)) return null;
  const dateParts = /^(\d{3})\/(\d{2})\/(\d{2})$/.exec(String(row[0]).trim());
  if (!dateParts) return null;
  const date = [Number(dateParts[1]) + 1911, dateParts[2], dateParts[3]].join('-');
  if (!date.startsWith(month) || new Date(date).getUTCDate() !== Number(dateParts[3])) return null;
  const [volume, amount, open, high, low, close, change] = row.slice(1, 8).map(number);
  if (!(open > 0 && high > 0 && low > 0 && close > 0) ||
      low > Math.min(open, close) || high < Math.max(open, close) ||
      !Number.isFinite(volume) || volume < 0 || !Number.isFinite(amount) || amount < 0) return null;
  return { date, open, high, low, close, volume, amount, change: change ?? null };
}

async function readMonth(id, month, signal) {
  while (performance.now() < nextStart) {
    await wait(Math.ceil(nextStart - performance.now()), signal);
    signal?.throwIfAborted();
  }
  const url = new URL(endpoint);
  url.searchParams.set('date', month.replace('-', '') + '01');
  url.searchParams.set('stockNo', id);
  url.searchParams.set('response', 'json');
  const timeout = AbortSignal.timeout(15_000);
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  nextStart = performance.now() + 2500;
  const response = await fetch(url.href, {
    signal: requestSignal, credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error',
  });
  if (!response.ok) throw new Error('證交所查詢失敗');
  const body = await response.json();
  requestSignal.throwIfAborted();
  if (/沒有符合條件的資料/.test(body?.stat)) return [];
  if (body?.stat !== 'OK' || !Array.isArray(body.data)) throw new Error('證交所回應格式錯誤');
  const rows = body.data.map(row => parseRow(row, month)).filter(Boolean);
  if (body.data.length && !rows.length) throw new Error('證交所日 K 格式錯誤');
  return rows;
}

export async function fetchHistory(stock, { signal, onProgress } = {}) {
  signal?.throwIfAborted();
  const { id, market, bars } = stock ?? {};
  const cutoff = Array.isArray(bars) && bars.at(-1)?.date;
  if (market !== '上市' || typeof id !== 'string' || !/^[1-9]\d{3}$/.test(id) ||
      typeof cutoff !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(cutoff) ||
      new Date(cutoff).getUTCDate() !== Number(cutoff.slice(-2))) {
    throw new Error('請選擇已有日 K 的上市普通股');
  }
  const byDate = new Map(bars.map(bar => [bar.date, bar]));
  const cursor = new Date(cutoff.slice(0, 7) + '-01');
  let merged = bars;
  for (let i = 0; i < 7 && merged.length < 130; i++) {
    const month = cursor.toISOString().slice(0, 7);
    cursor.setUTCMonth(cursor.getUTCMonth() - 1);
    // 逐日累積的資料若涵蓋月初及之前，保留原有行情並跳過此月。
    // 僅有最新一筆時，仍須補齊本月之前的交易日。
    if (bars[0].date <= month + '-01' && bars.some(bar => bar.date.startsWith(month))) continue;
    const key = id + ':' + month;
    const through = month === cutoff.slice(0, 7) ? cutoff : month + '-31';
    let cached = months.get(key);
    if (!cached || cached.through < through) {
      const rows = await readMonth(id, month, signal);
      cached = { through, rows };
      if (rows.length) months.set(key, cached);
    }
    for (const bar of cached.rows) {
      if (bar.date <= cutoff && !byDate.has(bar.date)) byDate.set(bar.date, bar);
    }
    merged = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-130);
    await onProgress?.(merged);
    signal?.throwIfAborted();
  }
  if (merged.length === bars.length) throw new Error('沒有更多日 K');
  return merged;
}
