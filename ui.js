const paths = {
  search: '<circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/>',
  gear: '<path d="m9.5 4 .7-2h3.6l.7 2 2.2 1.3 2.2-.4 1.9 3.2-1.4 1.7v4.4l1.4 1.7-1.9 3.2-2.2-.4-2.2 1.3-.7 2h-3.6l-.7-2-2.2-1.3-2.2.4-1.9-3.2 1.4-1.7V9.8L3.2 8.1l1.9-3.2 2.2.4Z"/><circle cx="12" cy="12" r="3.5"/>',
  star: '<path d="m12 2 3 6.6 7.2.8-5.4 5 1.5 7.1-6.3-3.6-6.3 3.6 1.5-7.1-5.4-5 7.2-.8Z"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',
  refresh: '<path d="M21 4v6h-6m-12 10v-6h6M4 9a8.5 8.5 0 0 1 14-3l3 4M3 14l3 4a8.5 8.5 0 0 0 14-3"/>',
  prev: '<path d="m15 6-6 6 6 6"/>',
  next: '<path d="m9 6 6 6-6 6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  arrow: '<path d="M12 4v16m-6-6 6 6 6-6"/>',
};
export const icon = (name, size = 20) => `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">${paths[name]}</svg>`;
export const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const fmt = (x, digits = 2) => Number.isFinite(x) ? x.toLocaleString('en-US', {minimumFractionDigits:digits,maximumFractionDigits:digits}) : '—';
export const signed = x => (x > 0 ? '+' : '') + fmt(x);
export const pct = x => x == null ? '—' : signed(x) + '%';
export const tone = x => x > 0 ? 'up' : x < 0 ? 'down' : '';
export const $ = selector => document.querySelector(selector);
let english = {}, language;
export async function setLanguage(lang) {
  language = lang;
  if (lang === 'en' && !Object.keys(english).length) english = await (await fetch('./locales/en.json')).json();
  document.documentElement.lang = lang === 'en' ? 'en' : 'zh-Hant';
}
export const t = key => (language === 'en' ? english[key] : '') || key;

export const unit = () => language==='en' ? 1e9 : 1e8;
export const currencyDigits = () => language==='en' ? 3 : 2;
