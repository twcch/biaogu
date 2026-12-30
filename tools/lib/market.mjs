import { validateMarket } from '../../storage.js';

// 只使用政府資料開放平臺列出的當日資料集。累積每日快照，不抓取網站歷史查詢。
const twse = 'https://openapi.twse.com.tw/v1/';
const tpex = 'https://www.tpex.org.tw/openapi/v1/';
export const sources = {
  listed: [twse + 'exchangeReport/STOCK_DAY_ALL', '盤後資訊 > 個股日成交資訊', 11549],
  otc: [tpex + 'tpex_mainboard_daily_close_quotes', '上櫃股票收盤行情', 11371],
  companies: [twse + 'opendata/t187ap03_L', '上市公司基本資料', 18419],
  otcCompanies: [tpex + 'mopsfin_t187ap03_O', '上櫃公司基本資料', 25036],
  institutions: [tpex + 'tpex_3insti_daily_trading', '上櫃股票三大法人買賣明細資訊', 11856],
};

const sectors = {
  '01': '水泥工業', '02': '食品工業', '03': '塑膠工業', '04': '紡織纖維', '05': '電機機械',
  '06': '電器電纜', '08': '玻璃陶瓷', '09': '造紙工業', '10': '鋼鐵工業', '11': '橡膠工業',
  '12': '汽車工業', '14': '建材營造', '15': '航運業', '16': '觀光餐旅', '17': '金融保險',
  '18': '貿易百貨', '19': '綜合', '20': '其他', '21': '化學工業', '22': '生技醫療業',
  '23': '油電燃氣業', '24': '半導體業', '25': '電腦及週邊設備業', '26': '光電業',
  '27': '通信網路業', '28': '電子零組件業', '29': '電子通路業', '30': '資訊服務業',
  '31': '其他電子業', '32': '文化創意業', '33': '農業科技業', '34': '電子商務',
  '35': '綠能環保', '36': '數位雲端', '37': '運動休閒', '38': '居家生活',
};

function tradingDate(raw) {
  const digits = String(raw).trim().replace(/[-/]/g, '');
  if (/^\d{7,8}$/.test(digits)) {
    const year = Number(digits.slice(0, -4)) + (digits.length === 7 ? 1911 : 0);
    const date = [year, digits.slice(-4, -2), digits.slice(-2)].join('-');
    if (Number.isFinite(Date.parse(date)) && new Date(date).toISOString().startsWith(date)) return date;
  }
  throw new Error('無效交易日 ' + raw);
}

function number(value) {
  const text = String(value).trim();
  if (!/^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(text)) return null;
  const n = Number(text.replaceAll(',', ''));
  return Number.isFinite(n) ? n : null;
}

function readBar(row, date, net) {
  const [open, high, low, close, volume, amount] = [
    row.OpeningPrice ?? row.Open, row.HighestPrice ?? row.High, row.LowestPrice ?? row.Low,
    row.ClosingPrice ?? row.Close, row.TradeVolume ?? row.TradingShares, row.TradeValue ?? row.TransactionAmount,
  ].map(number);
  // 暫停交易、無有效開收盤價等情況不產生當日日 K。除權息等非數值漲跌保留空值。
  if (![open, high, low, close].every(n => n > 0) ||
      ![volume, amount].every(n => Number.isSafeInteger(n) && n >= 0)) return null;
  return { date, open, high, low, close, volume, amount, change: number(row.Change), net };
}

function snapshot(market, companies, quotes, nets, minimum) {
  const rows = new Map();
  for (const company of companies) {
    const id = String(company.公司代號 ?? company.SecuritiesCompanyCode).trim();
    if (!/^[1-9]\d{3}$/.test(id)) continue;
    if (rows.has(id)) throw new Error('重複公司代號 ' + id);
    const name = (company.公司簡稱 ?? company.CompanyAbbreviation)?.trim();
    const code = String(company.產業別 ?? company.SecuritiesIndustryCode).trim().padStart(2, '0');
    rows.set(id, { id, name, market, sector: Object.hasOwn(sectors, code) ? sectors[code] : '其他', bar: null });
  }
  let asOf, count = 0;
  for (const quote of quotes) {
    const row = rows.get(String(quote.Code ?? quote.SecuritiesCompanyCode).trim());
    if (!row) continue;
    const day = tradingDate(quote.Date);
    if (asOf && asOf !== day) throw new Error(market + '行情混入不同交易日');
    asOf = day;
    if (row.bar) throw new Error('重複行情 ' + row.id);
    row.bar = readBar(quote, day, nets.get(day + row.id) ?? null);
    if (!row.bar) continue;
    row.name = (quote.Name ?? quote.CompanyName)?.trim() || row.name;
    count++;
  }
  if (!asOf || count < minimum || count < rows.size * 0.9) throw new Error(market + '行情或公司清單不完整');
  return { asOf, rows };
}

export function buildMarket(raw, previous, { minimum = 600 } = {}) {
  const nets = new Map();
  for (const row of raw.institutions ?? []) {
    if (!row) continue;
    const value = number(row.TotalDifference);
    const id = String(row.SecuritiesCompanyCode).trim();
    if (!Number.isSafeInteger(value) || !/^[1-9]\d{3}$/.test(id)) continue;
    try { nets.set(tradingDate(row.Date) + id, value); }
    catch { /* 無法核對日期的法人資料不可併入當日行情。 */ }
  }
  const listed = snapshot('上市', raw.companies, raw.listed, new Map(), minimum);
  const otc = snapshot('上櫃', raw.otcCompanies, raw.otc, nets, minimum);
  const { asOf } = listed;
  if (asOf !== otc.asOf) throw new Error(`交易日尚未同步，上市 ${asOf}、上櫃 ${otc.asOf}`);
  if (previous !== undefined) {
    validateMarket(previous);
    if (previous.asOf > asOf) throw new Error('來源交易日早於既有行情');
  }
  const history = new Map();
  const dates = new Set([asOf]);
  for (const { id, bars } of previous?.stocks ?? []) {
    history.set(id, bars);
    for (const bar of bars) dates.add(bar.date);
  }
  const first = [...dates].sort().slice(-130)[0];
  const stocks = [];
  // 上櫃轉上市時，兩份公司清單可能暫時同時包含該公司，以有報價的一方為準。
  const current = listed.rows;
  for (const [id, row] of otc.rows) {
    if (row.bar && current.get(id)?.bar) throw new Error('兩市報價代號重複 ' + id);
    if (!current.has(id) || row.bar) current.set(id, row);
  }
  for (const { bar, ...stock } of current.values()) {
    const bars = (history.get(stock.id) ?? []).filter(b => b.date >= first);
    if (bar) {
      // 同日重跑允許行情更正，也可補上較晚公布的法人資料。
      if (bars.at(-1)?.date === asOf) {
        const prior = bars.pop();
        if (stock.market === '上櫃') bar.net ??= prior.net ?? null;
      }
      bars.push(bar);
    }
    if (bars.length) stocks.push({ ...stock, bars });
  }
  stocks.sort((a, b) => a.id.localeCompare(b.id));
  const attribution = {
    provider: '金融監督管理委員會證券期貨局（臺灣證券交易所、證券櫃檯買賣中心）',
    years: [...new Set([first.slice(0, 4), asOf.slice(0, 4)])],
    datasets: Object.values(sources).map(([, name, id]) => ({ name, url: 'https://data.gov.tw/dataset/' + id })),
    license: '政府資料開放授權條款第 1 版（Open Government Data License）',
    notice: '此開放資料依政府資料開放授權條款進行公眾釋出，使用者於遵守本條款各項規定之前提下，得利用之。',
    url: 'https://data.gov.tw/license',
  };
  return validateMarket({ version: 1, asOf, stocks, attribution });
}
