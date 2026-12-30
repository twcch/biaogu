import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchHistory } from '../history.js';
import { validateMarket } from '../storage.js';

const quote = {
  date: '2026-03-18', open: 15, high: 16, low: 13, close: 14, volume: 20, amount: 280, change: -1, net: null,
};
const stock = { id: '2330', name: '範例', market: '上市', sector: '半導體業', bars: [quote] };
const row = (month, day, change = '+0.50') => [
  [Number(month.slice(0, 4)) - 1911, month.slice(4, 6), String(day).padStart(2, '0')].join('/'),
  '1,000', '10,000', '9.5', '10', '9', '10', change, '3',
];
const ok = data => ({ ok: true, json: async () => ({ stat: 'OK', data }) });

// Fake only the clock, delay and network. Every request is intercepted here.
let now = 0;
function network(t, respond, waiting) {
  const requests = [];
  t.mock.method(performance, 'now', () => now);
  t.mock.method(globalThis, 'setTimeout', (callback, ms) => {
    queueMicrotask(() => {
      waiting?.();
      now += ms;
      callback();
    });
  });
  t.mock.method(globalThis, 'fetch', async (href, options) => {
    const url = new URL(href);
    requests.push({ url, options, at: now });
    return respond(url.searchParams.get('date'), options);
  });
  return requests;
}

test('fetches only one symbol, rate limits seven months, and preserves local and cutoff bars', async t => {
  const requests = network(t, date => ok([
    row(date, 3, '-0.25'), row(date, 1, 'X0.00'), row(date, 2),
    row(date, 18), row(date, 19), row(date, 32), ['other'],
  ]));
  const updates = [];
  const bars = await fetchHistory(stock, { onProgress: batch => updates.push(batch) });
  assert.deepEqual(requests.map(r => r.url.searchParams.get('date')),
    ['20260301', '20260201', '20260101', '20251201', '20251101', '20251001', '20250901']);
  for (let i = 0; i < requests.length; i++) {
    const { url, options, at } = requests[i];
    if (i) assert.ok(at - requests[i - 1].at >= 2500);
    assert.equal(url.origin + url.pathname, 'https://www.twse.com.tw/rwd/zh/afterTrading/STOCK_DAY');
    assert.deepEqual([...url.searchParams.keys()].sort(), ['date', 'response', 'stockNo']);
    assert.equal(url.searchParams.get('stockNo'), '2330');
    assert.equal(url.searchParams.get('response'), 'json');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.referrerPolicy, 'no-referrer');
    assert.equal(options.redirect, 'error');
    assert.equal(options.body, undefined);
    assert.ok(options.signal instanceof AbortSignal);
  }
  assert.equal(updates.length, 7);
  assert.equal(updates[0].length, 4);
  assert.deepEqual(updates[0].map(b => b.change), [null, 0.5, -0.25, -1]);
  assert.equal(bars.length, 34);
  assert.deepEqual(bars.at(-1), quote);
  assert.equal(bars[0].volume, 1000);
  assert.equal(bars[0].amount, 10000);
  assert.equal(stock.bars.length, 1);
  validateMarket({ version: 1, asOf: quote.date, stocks: [{ ...stock, bars }] });
  // A second read of the same months must not hit TWSE again.
  assert.deepEqual(await fetchHistory(stock), bars);
  await assert.rejects(fetchHistory({ ...stock, bars }), /沒有更多/);
  assert.equal(requests.length, 7);
});

test('skips covered months and keeps at most 130 ascending dates', async t => {
  const requests = network(t, date => ok(Array.from({ length: 25 }, (_, i) => row(date, i + 1))));
  const bars = await fetchHistory({ ...stock, id: '1101', bars: [{ ...quote, date: '2026-03-01' }, quote] });
  assert.equal(requests.length, 6);
  assert.equal(requests[0].url.searchParams.get('date'), '20260201');
  assert.equal(bars.length, 130);
  assert.equal(bars.at(-1), quote);
  assert.equal(bars[0].date, '2025-09-23');
  await assert.rejects(fetchHistory({ ...stock, id: '1101', bars }));
  assert.equal(requests.length, 6);
});

test('never sends a request for an unsupported symbol, market, date or cancelled operation', async t => {
  const requests = network(t, () => ok([]));
  for (const patch of [
    { id: '2330&foo=1' }, { id: 2330 }, { id: '0050' }, { market: '上櫃' },
    { bars: [] }, { bars: [{ date: '2026-02-30' }] },
  ]) await assert.rejects(fetchHistory({ ...stock, ...patch }));
  await assert.rejects(fetchHistory(stock, { signal: AbortSignal.abort() }), { name: 'AbortError' });
  assert.equal(requests.length, 0);
});

test('stops on request failure and exposes only completed months to progress', async t => {
  const requests = network(t, date => date === '20260301' ? ok([row(date, 6)]) : { ok: false });
  const updates = [];
  await assert.rejects(fetchHistory({ ...stock, id: '1111' }, { onProgress: rows => updates.push(rows) }));
  assert.equal(requests.length, 2);
  assert.equal(updates.length, 1);
  assert.equal(updates[0][0].date, '2026-03-06');
});

test('empty months and malformed results cannot masquerade as useful history', async t => {
  const requests = network(t, () => ok([]));
  await assert.rejects(fetchHistory({ ...stock, id: '2222' }), /沒有更多/);
  assert.equal(requests.length, 7);
  t.mock.method(globalThis, 'fetch', async () => ok([['invalid']]));
  await assert.rejects(fetchHistory({ ...stock, id: '2222' }), /格式/);
});

test('supports cancellation while rate limited as well as in-flight timeout', async t => {
  const controller = new AbortController();
  const requests = network(t, () => ok([]), () => controller.abort());
  await assert.rejects(fetchHistory({ ...stock, id: '3333' }, { signal: controller.signal }), { name: 'AbortError' });
  assert.ok(requests.length <= 1);
  t.mock.method(AbortSignal, 'timeout', ms => {
    assert.equal(ms, 15_000);
    return AbortSignal.abort(new DOMException('timed out', 'TimeoutError'));
  });
  await assert.rejects(fetchHistory({ ...stock, id: '4444' }), { name: 'TimeoutError' });
});
