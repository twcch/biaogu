import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { buildMarket, sources } from './lib/market.mjs';

const output = fileURLToPath(new URL('../data/market.json', import.meta.url));

async function download([url, name]) {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const rows = await res.json();
      if (!Array.isArray(rows) || !rows.length) throw new Error('無資料');
      return rows;
    } catch (error) {
      if (attempt === 2) throw new Error(name + '下載失敗，' + (error.cause?.message ?? error.message));
      await delay(3000 * (attempt + 1));
    }
  }
}

export async function loadSources(get = download, interval = 1500) {
  const raw = {};
  for (const [key, source] of Object.entries(sources)) {
    if (key !== 'listed') await delay(interval);
    try {
      raw[key] = await get(source);
    } catch (error) {
      if (key !== 'institutions') throw error;
      console.warn('略過上櫃法人資料，' + error.message);
    }
  }
  return raw;
}

export async function updateFile(file, load = loadSources, options) {
  let previous;
  try {
    previous = JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const market = buildMarket(await load(), previous, options);
  const today = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
  if (market.asOf > today) throw new Error('來源交易日超過台灣今天日期');
  await mkdir(dirname(file), { recursive: true });
  const temp = file + '.' + process.pid + '.tmp';
  try {
    await writeFile(temp, JSON.stringify(market) + '\n');
    await rename(temp, file);
  } finally {
    await rm(temp, { force: true });
  }
  return market;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const file = resolve(process.argv[2] ?? output);
    const { asOf, stocks } = await updateFile(file);
    const active = stocks.filter(s => s.bars.at(-1).date === asOf);
    const net = active.filter(s => s.bars.at(-1).net != null).length;
    console.log(`${asOf} 共 ${active.length} 檔有日 K、${net} 檔有上櫃三大法人資料，已寫入 ${file}`);
  } catch (error) {
    console.error('行情未更新，' + error.message);
    process.exitCode = 1;
  }
}
