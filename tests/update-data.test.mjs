import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { buildMarket, sources } from '../tools/lib/market.mjs';
import { loadSources, updateFile } from '../tools/update-data.mjs';

const small = { minimum: 1 };
function fixture(Date = '1140102') {
  return {
    companies: [
      { 公司代號: '2330', 公司簡稱: '示例一', 產業別: '24', 電子郵件信箱: 'private@example.test' },
      { 公司代號: '0050', 公司簡稱: 'ETF' },
    ],
    listed: [
      { Date, Code: '2330', Name: '示例一', TradeVolume: '12,345', TradeValue: '1,234,567',
        OpeningPrice: '97', HighestPrice: '101', LowestPrice: '96', ClosingPrice: '100.50', Change: '-2.5000' },
      { Date, Code: '0050' }, { Date, Code: '2330A' },
    ],
    otcCompanies: [{ SecuritiesCompanyCode: '6789', CompanyAbbreviation: '示例二', SecuritiesIndustryCode: '01' }],
    otc: [{ Date, SecuritiesCompanyCode: '6789', Open: '51', High: '53', Low: '50', Close: '52',
      TradingShares: '1020', TransactionAmount: '52450', Change: '除息 ' }],
    institutions: [{ Date, SecuritiesCompanyCode: '6789', TotalDifference: '-1,000' }],
  };
}
const build = (raw, previous) => buildMarket(raw, previous, small);

test('使用政府授權的官方資料集，只輸出普通股、價量與同日上櫃法人', async () => {
  const raw = fixture();
  const feed = await loadSources(async source => {
    assert.match(source[0], /^https:\/\/(openapi\.twse\.com\.tw|www\.tpex\.org\.tw)\//);
    return raw[Object.keys(sources).find(key => sources[key] === source)];
  }, 0);
  const market = build(feed);
  assert.equal(market.version, 1);
  assert.equal(market.asOf, '2025-01-02');
  assert.deepEqual(market.attribution.years, ['2025']);
  assert.equal(market.attribution.datasets.length, 5);
  assert.equal(market.attribution.url, 'https://data.gov.tw/license');
  assert.deepEqual(market.stocks, [
    { id: '2330', name: '示例一', sector: '半導體業', market: '上市', bars: [
      { date: '2025-01-02', open: 97, high: 101, low: 96, close: 100.5, volume: 12345, amount: 1234567, change: -2.5, net: null },
    ] },
    { id: '6789', name: '示例二', sector: '水泥工業', market: '上櫃', bars: [
      { date: '2025-01-02', open: 51, high: 53, low: 50, close: 52, volume: 1020, amount: 52450, change: null, net: -1000 },
    ] },
  ]);
  assert.doesNotMatch(JSON.stringify(market), /private@example/);
});

test('同日更正不重複累加，法人空值、零值及遲到的同日資料分開處理', () => {
  const raw = fixture('2025-01-02');
  raw.institutions[0].Date = '1140101';
  let result = build(raw);
  assert.equal(result.stocks[1].bars[0].net, null);
  raw.institutions[0].Date = '1140102';
  raw.institutions[0].TotalDifference = '0';
  result = build(raw, result);
  assert.equal(result.stocks[1].bars[0].net, 0);
  raw.institutions = undefined;
  raw.otc[0].Close = '52.5';
  result = build(raw, result);
  assert.equal(result.stocks[1].bars.length, 1);
  assert.equal(result.stocks[1].bars[0].close, 52.5);
  assert.equal(result.stocks[1].bars[0].net, 0);
  const next = fixture('1140103');
  next.institutions = [];
  assert.equal(build(next, result).stocks[1].bars.at(-1).net, null);
});

test('只有法人下載失敗時可續跑，交易所日成交下載失敗則停止', async t => {
  const input = fixture();
  const warning = t.mock.method(console, 'warn', () => {});
  const raw = await loadSources(async source => {
    if (source === sources.institutions) throw new Error('法人來源暫停服務');
    return input[Object.keys(sources).find(key => sources[key] === source)];
  }, 0);
  assert.equal(warning.mock.callCount(), 1);
  assert.equal(build(raw).stocks[1].bars[0].net, null);
  await assert.rejects(loadSources(async () => { throw new Error('日成交下載失敗'); }, 0), /日成交下載失敗/);
});

test('只保留全市場最近 130 個交易日，當日未成交的股票不偽造價格', () => {
  const dates = Array.from({ length: 131 }, (_, i) => new Date(Date.UTC(2024, 8, i + 1)).toISOString().slice(0, 10));
  const previous = build(fixture(dates[129]));
  const stock = previous.stocks[0];
  stock.bars = dates.slice(0, 130).map(date => ({ ...stock.bars[0], date }));
  const next = fixture(dates[130]);
  for (let i = 1; i <= 9; i++) {
    const id = String(2330 + i);
    next.companies.push({ ...next.companies[0], 公司代號: id });
    next.listed.push({ ...next.listed[0], Code: id });
  }
  next.listed[0].OpeningPrice = '--';
  const result = build(next, previous);
  assert.equal(result.stocks[0].bars.length, 129);
  assert.equal(result.stocks[0].bars[0].date, dates[1]);
  assert.equal(result.stocks[0].bars.at(-1).date, dates[129]);
  assert.deepEqual(result.attribution.years, ['2024', '2025']);
  const resumed = build(fixture(dates[130]), previous);
  assert.equal(resumed.stocks[0].bars.length, 130);
  assert.equal(resumed.stocks[0].bars.at(-1).date, dates[130]);
});

test('交易日期異常、報價錯誤、空清單或大量缺漏時拒絕發布', () => {
  assert.throws(() => buildMarket(fixture()), /不完整/);
  assert.throws(() => build(fixture('1140230')), /交易日/);
  assert.throws(() => build(fixture(), build(fixture('1140103'))), /早於/);
  const raw = fixture();
  raw.otc[0].Date = '1140103';
  assert.throws(() => build(raw), /尚未同步/);
  raw.otc[0].Date = '1140102';
  raw.otc[0].High = '49';
  assert.throws(() => build(raw), /價量/);
  raw.otc = [];
  assert.throws(() => build(raw), /不完整/);
});

test('CLI 寫檔流程可新增子目錄、合併舊檔，失敗時保留原始內容', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'biaogu-update-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'data', 'market.json');
  await updateFile(path, () => fixture(), small);
  await updateFile(path, () => fixture('1140103'), small);
  const contents = await readFile(path, 'utf8');
  assert.deepEqual(JSON.parse(contents).stocks[0].bars.map(b => b.date), ['2025-01-02', '2025-01-03']);
  await assert.rejects(updateFile(path, () => fixture(), small), /早於/);
  await assert.rejects(updateFile(path, () => { throw new Error('網路異常'); }, small), /網路異常/);
  assert.equal(await readFile(path, 'utf8'), contents);
  assert.deepEqual(await readdir(join(dir, 'data')), ['market.json']);
  await writeFile(path, '{');
  await assert.rejects(updateFile(path, () => fixture(), small), SyntaxError);
  assert.equal(await readFile(path, 'utf8'), '{');
  await writeFile(path, 'null');
  await assert.rejects(updateFile(path, () => fixture(), small), /行情檔/);
  assert.equal(await readFile(path, 'utf8'), 'null');
});
