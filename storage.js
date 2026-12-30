// 只取指定欄位，避免把 Nexus 備份中的遠端設定或服務金鑰帶入瀏覽器。
const PREFS_KEY = 'biaogu.prefs.v1';
const defaults = () => ({ watchlist: [], groups: [], language: 'zh-TW', upColor: 'red' });
const isRecord = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const isId = v => typeof v === 'string' && /^[1-9]\d{3}$/.test(v);
const isText = (v, max) => typeof v === 'string' && v.length <= max && !/[\u0000-\u001f\u007f<>]/.test(v);

function stockIds(ids, max) {
  if (!Array.isArray(ids) || ids.length > max || !ids.every(isId)) throw new Error('股票清單格式錯誤');
  return [...new Set(ids)];
}

function normalizePrefs(value, nexus = false) {
  if (!isRecord(value) || !Array.isArray(value.groups) || value.groups.length > 200) {
    throw new Error('群組清單格式錯誤');
  }
  // Nexus 以空字串表示使用市場預設的漲跌色。
  const { language = 'zh-TW', upColor: color = 'red' } = value;
  const upColor = nexus && color === '' ? 'red' : color;
  if (!['zh-TW', 'en'].includes(language) || !['red', 'green'].includes(upColor)) {
    throw new Error('語言或漲跌顏色格式錯誤');
  }
  const names = new Set();
  const groups = value.groups.map(group => {
    if (!isRecord(group) || !isText(group.name, 40) || !group.name.trim()) {
      throw new Error('群組名稱格式錯誤');
    }
    const name = group.name.trim();
    if (names.has(name)) throw new Error('群組名稱重複');
    names.add(name);
    return { name, ids: stockIds(nexus ? group.stockIds : group.ids, 500) };
  });
  return { watchlist: stockIds(value.watchlist, 2500), groups, language, upColor };
}

export function loadPrefs() {
  try {
    const raw = globalThis.localStorage.getItem(PREFS_KEY);
    return raw === null ? defaults() : normalizePrefs(JSON.parse(raw));
  } catch {
    return defaults();
  }
}

export function savePrefs(prefs) {
  const next = normalizePrefs(prefs);
  globalThis.localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  return next;
}

export function exportPrefs(prefs) {
  return JSON.stringify({ app: 'biaogu', kind: 'settings', version: 1, market: 'TW', ...normalizePrefs(prefs) }, null, 2);
}

export function importPrefs(text, current) {
  if (typeof text !== 'string' || text.length > 2_000_000) throw new Error('設定檔格式或大小不符');
  let value;
  try { value = JSON.parse(text.trim()); }
  catch { throw new Error('設定檔必須是 JSON'); }
  if (!isRecord(value) || value.version !== 1 || value.market !== 'TW') {
    throw new Error('請使用 BiaoGu 或衡析的台股設定檔');
  }
  // 舊版獨立匯出的研究群組沒有 app/種別，匯入時不覆蓋其他偏好。
  if (value.app === undefined && value.kind === undefined && value.watchlist === undefined) {
    const { watchlist, language, upColor } = current ?? loadPrefs();
    return normalizePrefs({ watchlist, language, upColor, groups: value.groups }, true);
  }
  if (!['biaogu', 'equilens'].includes(value.app) || value.kind !== 'settings') {
    throw new Error('設定檔來源或類型不符');
  }
  return normalizePrefs(value, value.app === 'equilens');
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

const positive = n => Number.isFinite(n) && n > 0;
const nonNegative = n => Number.isFinite(n) && n >= 0;

export function validateMarket(market) {
  if (!isRecord(market) || market.version !== 1 || !validDate(market.asOf) ||
      !Array.isArray(market.stocks) || !market.stocks.length || market.stocks.length > 9000) {
    throw new Error('行情檔格式、日期或版本不符');
  }
  const ids = new Set(), dates = new Set([market.asOf]);
  for (const stock of market.stocks) {
    if (!isRecord(stock) || !isId(stock.id) || ids.has(stock.id) ||
        !isText(stock.name, 100) || !stock.name.trim() || !isText(stock.sector, 100) ||
        !['上市', '上櫃'].includes(stock.market) ||
        !Array.isArray(stock.bars) || !stock.bars.length || stock.bars.length > 130) {
      throw new Error('個股資料格式錯誤或代碼重複');
    }
    ids.add(stock.id);
    let previous = '';
    for (const bar of stock.bars) {
      if (!isRecord(bar) || (!dates.has(bar.date) && !validDate(bar.date)) ||
          bar.date <= previous || bar.date > market.asOf) {
        throw new Error('日 K 日期錯誤或未依日期遞增');
      }
      dates.add(bar.date);
      previous = bar.date;
      if (!positive(bar.open) || !positive(bar.high) || !positive(bar.low) || !positive(bar.close) ||
          bar.low > Math.min(bar.open, bar.close) || bar.high < Math.max(bar.open, bar.close) ||
          !nonNegative(bar.volume) || !nonNegative(bar.amount) ||
          (bar.change !== null && !Number.isFinite(bar.change)) ||
          (bar.net != null && !Number.isFinite(bar.net))) {
        throw new Error('日 K 價量或法人資料錯誤');
      }
    }
  }
  return market;
}

async function withCache(mode, operation) {
  const db = await new Promise((resolve, reject) => {
    const open = globalThis.indexedDB.open('biaogu', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('market');
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('market', mode);
      const request = operation(tx.objectStore('market'));
      // 寫入請求成功後，仍須等整筆交易提交才算儲存完成。
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error || new Error('行情快取交易已中止'));
    });
  } finally {
    db.close();
  }
}

export async function readCache() {
  const market = await withCache('readonly', store => store.get('latest'));
  return market === undefined ? null : validateMarket(market);
}

export async function writeCache(market) {
  validateMarket(market);
  await withCache('readwrite', store => store.put(market, 'latest'));
}
