// Preview and publish the same public files. Never serve the whole checkout.
import {copyFile, mkdir} from 'node:fs/promises';
import {dirname, join} from 'node:path';
import {pathToFileURL} from 'node:url';

export const publicFiles = [
  'index.html', 'styles.css', 'icon.svg', 'manifest.webmanifest',
  'app.js', 'ui.js', 'views.js', 'chart.js', 'worker.js', 'analysis.js', 'storage.js', 'history.js',
  'data/market.json', 'locales/en.json',
];

export async function preparePages(output) {
  await mkdir(output);
  for (const name of publicFiles) {
    const target = join(output, name);
    await mkdir(dirname(target), {recursive: true});
    await copyFile(new URL('../' + name, import.meta.url), target);
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  await preparePages(process.argv[2]);
}
