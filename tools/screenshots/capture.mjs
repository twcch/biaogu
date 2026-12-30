import { once } from 'node:events';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { preview } from '../preview.mjs';
import { sampleMarket } from './sample.mjs';
import { validateMarket } from '../../storage.js';

const { chromium } = await import(process.env.PLAYWRIGHT
  ? pathToFileURL(resolve(process.env.PLAYWRIGHT)).href
  : 'playwright');
const output = new URL('../../docs/images/', import.meta.url);
const sample = validateMarket(sampleMarket());
const server = preview();
let browser;

async function capture(name, width, height, mobile) {
  const origin = 'http://127.0.0.1:' + server.address().port;
  const context = await browser.newContext({
    viewport: { width, height }, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: 1,
    serviceWorkers: 'block', timezoneId: 'Asia/Taipei', locale: 'zh-TW', reducedMotion: 'reduce',
  });
  try {
    let intercepted = false;
    const errors = [];
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin || !url.pathname.startsWith('/biaogu/')) {
        errors.push('禁止存取預覽網站以外的資源');
        return route.abort('blockedbyclient');
      }
      if (url.pathname === '/biaogu/data/market.json') {
        intercepted = true;
        return route.fulfill({ json: sample });
      }
      return route.continue();
    });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.clock.setFixedTime(new Date(sample.asOf + 'T18:30:00+08:00'));
    await page.goto(origin + '/biaogu/');
    await page.locator('#workspace table').first().waitFor();
    await page.locator('#chart').waitFor();
    // drawChart 最後寫入當日的 aria-label，等待畫布實際完成繪製。
    await page.locator('#chart canvas[aria-label]').waitFor();
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    if (!intercepted) throw new Error('未截取示意行情，停止截圖');
    if (errors.length) throw new Error(errors.join('\n'));
    const path = fileURLToPath(new URL(name + '.png', output));
    await page.screenshot({ path, fullPage: mobile, animations: 'disabled' });
    console.log('已產生 ' + path);
  } finally {
    await context.close();
  }
}

try {
  await mkdir(output, { recursive: true });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  browser = await chromium.launch({
    channel: 'chrome', headless: true,
    args: ['--disable-background-networking', '--disable-component-update',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
  });
  await capture('desktop', 1536, 1024, false);
  await capture('mobile', 390, 844, true);
} finally {
  server.close();
  await browser?.close();
}
