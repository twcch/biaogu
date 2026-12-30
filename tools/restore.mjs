// Restore only the published snapshot, never a local user's preferences or
// per-symbol supplements. Keep the checked-in seed on the first deployment.
import {readFile, writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {validateMarket} from '../storage.js';

const seedFile = new URL('../data/market.json', import.meta.url);

export async function restore(base, file = seedFile, get = fetch) {
  const seed = validateMarket(JSON.parse(await readFile(file, 'utf8')));
  const url = new URL('data/market.json', base.replace(/\/+$/, '') + '/');
  if (url.protocol !== 'https:') throw new Error('An HTTPS Pages URL is required');
  url.searchParams.set('run', process.env.GITHUB_RUN_ID || Date.now());
  const res = await get(url, {signal: AbortSignal.timeout(60000)});
  if (res.status === 404) return seed.asOf;
  if (!res.ok) throw new Error('Failed to load existing history: ' + res.status);
  const previous = validateMarket(await res.json());
  if (previous.asOf < seed.asOf) return seed.asOf;
  if (!previous.stocks.some(s => s.bars.at(-1).date === previous.asOf)) {
    throw new Error('No quotes on deployment date');
  }
  await writeFile(file, JSON.stringify(previous)+'\n');
  return previous.asOf;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  console.log('Starting market history from', await restore(process.env.PAGES_URL));
}
