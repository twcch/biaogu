// node tools/i18n-keys.mjs          列出全部介面字串
// node tools/i18n-keys.mjs --missing en   檢查英文缺漏
import { readFile, readdir } from 'node:fs/promises';
import { PATTERNS } from '../analysis.js';

const args = process.argv.slice(2);
if (args.length && args.join(' ') !== '--missing en') {
  console.error('Usage: node tools/i18n-keys.mjs [--missing en]');
  process.exit(2);
}

const site = new URL('../', import.meta.url);
// 動態傳給 t() 的市場和型態名稱無法從函式呼叫中直接擷取。
const keys = new Set(['上市', '上櫃', ...Object.values(PATTERNS)]);
const literal = /\bt\s*\(\s*(['"])((?:\\.|(?!\1)[^\\\r\n])*)\1\s*\)/g;
for (const name of await readdir(site)) {
  if (!name.endsWith('.js')) continue;
  const source = await readFile(new URL(name, site), 'utf8');
  for (const [, , text] of source.matchAll(literal)) {
    keys.add(text.replace(/\\(['"\\])/g, '$1'));
  }
}

const dictionary = args.length ? JSON.parse(await readFile(new URL('locales/en.json', site), 'utf8')) : null;
const list = [...keys].filter(key => !dictionary || typeof dictionary[key] !== 'string' || !dictionary[key].trim());
for (const key of list.sort()) console.log(key);
if (args.length) {
  console.log(`Missing en: ${list.length}`);
  if (list.length) process.exitCode = 1;
}
