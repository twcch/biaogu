import test from 'node:test';
import assert from 'node:assert/strict';
import { exportPrefs, importPrefs, loadPrefs, readCache, savePrefs, validateMarket, writeCache } from '../storage.js';

const defaults = { watchlist: [], groups: [], language: 'zh-TW', upColor: 'red' };
const prefs = { watchlist: ['2330'], groups: [{ name: '晶片', ids: ['2330', '2454'] }], language: 'en', upColor: 'green' };
const nexus = {
  app: 'equilens', kind: 'settings', version: 1, market: 'TW', watchlist: ['2330'],
  groups: [{ name: ' 晶片 ', stockIds: ['2330', '2454', '2454'], key: 'ignored' }],
  language: 'en', upColor: 'green', remote: { host: 'ignored' }, providers: { token: 'ignored' },
};

// Node may expose its own localStorage. Keep every test isolated from that store.
function install(t, name, value) {
  const original = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, { configurable: true, value });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, name, original);
    else delete globalThis[name];
  });
}

test('preferences use fresh defaults and persist only approved fields', t => {
  const records = new Map();
  install(t, 'localStorage', { getItem: k => records.get(k) ?? null, setItem: (k, v) => records.set(k, v) });
  loadPrefs().watchlist.push('2330');
  assert.deepEqual(loadPrefs(), defaults);
  const saved = savePrefs({ ...prefs, watchlist: ['2330', '2330'], apiKey: 'ignored' });
  assert.deepEqual(saved, prefs);
  saved.groups[0].ids.length = 0;
  assert.deepEqual(loadPrefs(), prefs);
  assert.deepEqual(JSON.parse(records.get('biaogu.prefs.v1')), prefs);
  assert.throws(() => savePrefs({ ...prefs, upColor: 'blue' }));
  assert.deepEqual(loadPrefs(), prefs);
  records.set('biaogu.prefs.v1', '{broken');
  assert.deepEqual(loadPrefs(), defaults);
});

test('blocked storage does not prevent startup or falsely report a successful save', t => {
  const denied = () => { throw new Error('denied'); };
  install(t, 'localStorage', { getItem: denied, setItem: denied });
  assert.deepEqual(loadPrefs(), defaults);
  assert.throws(() => savePrefs(prefs), /denied/);
});

test('BiaoGu round trips JSON and imports only the relevant parts of TW Nexus v1', () => {
  const text = exportPrefs({ ...prefs, key: 'ignored', remote: 'ignored' });
  assert.doesNotMatch(text, /ignored/);
  assert.deepEqual(importPrefs(text), prefs);
  assert.deepEqual(importPrefs('\uFEFF' + JSON.stringify(nexus)), prefs);
  assert.deepEqual(importPrefs(JSON.stringify({ ...nexus, upColor: '' })), { ...prefs, upColor: 'red' });
});

test('standalone research groups preserve the current watchlist, language and colour', t => {
  install(t, 'localStorage', { getItem: () => JSON.stringify({ ...prefs, groups: [] }) });
  const text = JSON.stringify({ version: 1, market: 'TW', exportedAt: '2026-11-16 20:29', groups: nexus.groups });
  assert.deepEqual(importPrefs(text), prefs);
  assert.deepEqual(importPrefs(text, defaults), { ...defaults, groups: prefs.groups });
});

test('rejects unsupported, malformed or oversized preference backups', () => {
  for (const bad of [null, '', 'foo', '[]', ' '.repeat(2_000_001)]) assert.throws(() => importPrefs(bad));
  for (const patch of [
    { version: '1' }, { kind: 'market' }, { app: 'unknown' }, { market: 'US' },
    { watchlist: [2330] }, { watchlist: ['AAPL'] }, { watchlist: Array(2501).fill('2330') },
    { language: 'fr' }, { upColor: null }, { groups: null }, { groups: [null] },
    { groups: [...nexus.groups, ...nexus.groups] }, { groups: prefs.groups },
    { groups: [{ name: 'x', stockIds: ['<img>'] }] },
    { groups: [{ name: '<script>', stockIds: [] }] },
    { groups: [{ name: ' ', stockIds: [] }] },
    { groups: [{ name: 'x'.repeat(41), stockIds: [] }] },
  ]) assert.throws(() => importPrefs(JSON.stringify({ ...nexus, ...patch })));
});

const day = { date: '2026-06-01', open: 10, high: 12, low: 9, close: 11, volume: 0, amount: 0, change: null };
const stock = { id: '2330', name: '範例', market: '上市', sector: '半導體業', bars: [day] };
const market = { version: 1, asOf: '2026-06-02', stocks: [stock] };

test('market validation accepts one daily quote and signed or missing fields, without reshaping the input', () => {
  assert.equal(validateMarket(market), market);
  const next = { ...day, date: market.asOf, net: -50, change: -0.25 };
  const data = { ...market, stocks: [stock, { ...stock, id: '6488', market: '上櫃', bars: [{ ...day, net: null }, next] }] };
  assert.equal(validateMarket(data), data);
});

test('rejects invalid market metadata, symbols, dates and inconsistent price bars', () => {
  for (const patch of [
    { version: 2 }, { asOf: '2026-02-29' }, { asOf: '2026-06-31' }, { stocks: [] }, { stocks: [stock, stock] },
  ]) assert.throws(() => validateMarket({ ...market, ...patch }));
  for (const patch of [
    { id: 2330 }, { id: 'AAPL' }, { name: '<img>' }, { market: 'TWSE' }, { sector: {} },
    { bars: [] }, { bars: [day, day] }, { bars: [{ ...day, date: market.asOf }, day] },
  ]) assert.throws(() => validateMarket({ ...market, stocks: [{ ...stock, ...patch }] }));
  for (const patch of [
    { date: '2026-06-03' }, { date: '2026-02-31' }, { close: '11' }, { high: 10 }, { low: 11 },
    { open: 0 }, { volume: -1 }, { amount: Infinity }, { change: '0' }, { net: NaN },
  ]) assert.throws(() => validateMarket({ ...market, stocks: [{ ...stock, bars: [{ ...day, ...patch }] }] }));
});

test('cache rejects invalid data before opening storage and propagates open errors', async t => {
  install(t, 'indexedDB', { open() { throw new Error('denied'); } });
  await assert.rejects(writeCache({}), /行情/);
  await assert.rejects(writeCache(market), /denied/);
  await assert.rejects(readCache(), /denied/);
});

test('IndexedDB reads validate the snapshot, and writes wait for commit or abort', async t => {
  let cached, failCommit = false;
  const db = {
    close() {},
    transaction(name, mode) {
      assert.equal(name, 'market');
      let pending;
      const tx = { objectStore: () => ({
        get(key) { assert.equal(key, 'latest'); return { result: structuredClone(cached) }; },
        put(value, key) { assert.equal(key, 'latest'); pending = structuredClone(value); return {}; },
      }) };
      queueMicrotask(() => {
        if (failCommit) { tx.error = new Error('quota'); tx.onabort(); return; }
        if (mode === 'readwrite') cached = pending;
        tx.oncomplete();
      });
      return tx;
    },
  };
  install(t, 'indexedDB', { open() {
    const req = { result: db };
    queueMicrotask(() => req.onsuccess());
    return req;
  } });
  assert.equal(await readCache(), null);
  await writeCache(market);
  assert.deepEqual(await readCache(), market);
  failCommit = true;
  await assert.rejects(writeCache({ ...market, asOf: '2026-06-03' }), /quota/);
  assert.deepEqual(cached, market);
  failCommit = false;
  cached = {};
  await assert.rejects(readCache(), /行情/);
});
