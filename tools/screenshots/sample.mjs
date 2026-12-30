// 固定代號、名稱與產業僅供畫面示意。下列價格、漲跌價差、成交額（億元）
// 與產生的日 K、法人數字全部為模擬值，不讀取專案行情或個人設定。
const companies = [
  ['2330', '台積電', '半導體業', 1325, 25, 683.42],
  ['2317', '鴻海', '其他電子業', 228.5, -3.5, 321.68],
  ['2454', '聯發科', '半導體業', 1495, 35, 247.29],
  ['2382', '廣達', '電腦及週邊設備業', 285.5, -5, 194.12],
  ['3231', '緯創', '電腦及週邊設備業', 146.5, 5, 172.86],
  ['2308', '台達電', '電子零組件業', 946, 28, 161.57],
  ['2303', '聯電', '半導體業', 50.2, -.7, 142.32],
  ['3711', '日月光投控', '半導體業', 204.5, 1.5, 136.78],
  ['3017', '奇鋐', '電腦及週邊設備業', 1135, 45, 125.54],
  ['6669', '緯穎', '電腦及週邊設備業', 3340, -50, 119.76],
  ['2603', '長榮', '航運業', 191, -4, 109.73],
  ['5274', '信驊', '半導體業', 3280, 115, 97.68, '上櫃'],
  ['2881', '富邦金', '金融保險業', 93.4, 1.1, 92.83],
  ['2882', '國泰金', '金融保險業', 65.8, -.6, 84.79],
  ['3037', '欣興', '電子零組件業', 174, 2, 82.77],
  ['6488', '環球晶', '半導體業', 403.5, -8.5, 81.44, '上櫃'],
  ['8299', '群聯', '半導體業', 727, 22, 75.39, '上櫃'],
  ['6223', '旺矽', '半導體業', 1620, 100, 69.02, '上櫃'],
  ['2609', '陽明', '航運業', 59.7, -1.3, 58.33],
  ['2891', '中信金', '金融保險業', 46.5, .35, 55.58],
  ['2615', '萬海', '航運業', 79.4, 2.3, 54.13],
  ['2412', '中華電', '通信網路業', 136, 0, 49.18],
  ['3008', '大立光', '光電業', 2475, -45, 46.72],
  ['5347', '世界', '半導體業', 115, 4, 45.87, '上櫃'],
  ['2357', '華碩', '電腦及週邊設備業', 680, 8, 42.16],
  ['2345', '智邦', '通信網路業', 926, -16, 41.3],
  ['6505', '台塑化', '油電燃氣業', 53.7, -.2, 38.95],
  ['2002', '中鋼', '鋼鐵工業', 22.15, .15, 37.39],
  ['1301', '台塑', '塑膠工業', 42.6, -.55, 36.01],
  ['1303', '南亞', '塑膠工業', 47.25, .6, 32.73],
  ['1216', '統一', '食品工業', 84.1, .3, 30.72],
  ['8069', '元太', '光電業', 228.5, 3, 28.86, '上櫃'],
  ['3374', '精材', '半導體業', 174, -3, 27.92, '上櫃'],
  ['4743', '合一', '生技醫療業', 125, -2, 22.81, '上櫃'],
  ['6446', '藥華藥', '生技醫療業', 548, 13, 21.51],
  ['1101', '台泥', '水泥工業', 29.65, 0, 19.13],
];

function calendar() {
  const days = [];
  const holidays = new Set(['09-25', '09-28', '10-09', '10-26', '12-25']);
  for (let day = new Date('2026-12-29'); days.length < 130; day.setUTCDate(day.getUTCDate() - 1)) {
    const date = day.toISOString().slice(0, 10);
    if (day.getUTCDay() % 6 && !holidays.has(date.slice(5))) days.unshift(date);
  }
  return days;
}

function tick(price) {
  const step = price < 10 ? .01 : price < 50 ? .05 : price < 100 ? .1 : price < 500 ? .5 : price < 1000 ? 1 : 5;
  return Number((Math.round(price / step) * step).toFixed(2));
}

function series([id, name, sector, last, delta, turnover, market = '上市'], days) {
  // 每檔各用一個固定種子。從指定的最後兩日收盤往前生成走勢，確保重拍時漲跌幅穩定。
  let seed = Number(id);
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  }
  const closes = Array(days.length);
  closes[129] = last;
  closes[128] = tick(last - delta);
  const phase = random() * Math.PI * 2;
  const drift = id === '2330' ? .002 : (random() - .45) * .004;
  for (let i = 127; i >= 0; i--) {
    const cycle = Math.sin(i * .23 + phase) * .006 + Math.cos(i * .4 + phase) * .005;
    closes[i] = tick(closes[i + 1] / (1 + drift + cycle + (random() - .5) * .036));
  }
  const bars = days.map((date, i) => {
    const close = closes[i], previous = closes[i - 1] ?? close;
    const open = tick(previous * (1 + (random() - .5) * .016));
    const high = tick(Math.max(open, close) * (1.003 + random() * .012));
    const low = tick(Math.min(open, close) * (.997 - random() * .012));
    const avg = (high + low + open + close) / 4;
    const activity = .33 + random() ** 2 * .95 + Math.abs(close / previous - 1) * 12;
    const amount = Math.round(turnover * 1e8 * (i === 129 ? 1 : activity));
    const volume = Math.round(amount / avg);
    const net = market === '上櫃' ? Math.round(volume * ((random() - .5) * .21 + .02 * Math.sin(phase))) : null;
    return { date, open, high, low, close, amount, volume, change: i ? Number((close - previous).toFixed(2)) : null, net };
  });
  return { id, name, sector, market, bars };
}

export function sampleMarket() {
  const days = calendar();
  return {
    version: 1, asOf: days.at(-1), stocks: companies.map(company => series(company, days)),
    attribution: { provider: 'BiaoGu 示意資料', years: ['2026'], datasets: [] },
  };
}
