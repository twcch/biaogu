# BiaoGu

A browser-based research desk for Taiwan's listed and OTC stocks. Host it on GitHub Pages, then open it on desktop or mobile. No account, API key, or running application server is required.

[繁體中文](README.zh-TW.md) · [Feature guides](docs/features/README.md) · [Changelog](docs/CHANGELOG.zh-TW.md) · [Architecture](docs/ARCHITECTURE.md)

![BiaoGu overview with synthetic quotes](docs/images/desktop.png)

## Deploy

1. Push the repository to `main`. Keep `.local/` and personal backups out of Git.
2. Choose **Settings → Pages → Source → GitHub Actions**.
3. Run **Actions → BiaoGu Pages → Run workflow** or push to `main`. Open the URL reported by the deploy job. For the project repository `twcch/biaogu`, the default Pages URL is `https://twcch.github.io/biaogu/`.

The site starts at [index.html](index.html) in the repository root. [Pages packaging](tools/pages.mjs) copies only public web assets to a temporary directory on the runner. The [workflow](.github/workflows/pages.yml) checks the project, restores the published JSON, merges the latest daily snapshot and deploys the result. It runs at 20:17 on weekdays and 07:37 Tuesday through Saturday, Taiwan time. If a scheduled update fails, the previous deployment stays live. Back up `data/market.json` before changing the site's URL.

## Use

- Search by ticker or name, sort the table, filter by market or one of nine patterns, and star a stock to save it. Select a row to view candles, volume and 5/20/60-session moving averages. On [mobile](docs/images/mobile.png), tapping a stock scrolls to its chart.
- Compare turnover-weighted sector and custom group returns. Select a heatmap tile to inspect the stocks in that sector. English amounts are in NT$ billions. Traditional Chinese uses units of NT$100 million.
- Change language or price colors under Settings. Your watchlist, groups and preferences stay in localStorage. IndexedDB holds quotes. Use JSON export and import to move settings between devices. Compatible Taiwan settings and [group lists](research-groups/groups.json) from the former app can also be imported.
- The public file starts with 1,964 quotes from 2026-12-29 and accumulates up to 130 reported sessions. On first load the browser can request missing history for the turnover leader if it is TWSE-listed and has fewer than 21 bars. Other TWSE stocks support manual requests. These requests send the symbol and month directly to TWSE. Results remain local. OTC history builds with each publication.
- Prices are unadjusted. Scores use available technical, institutional and sector inputs. Only some OTC stocks have institutional data. Missing inputs stay blank. This edition covers end-of-day research and omits continuous monitoring, notifications, native clients, and AI integrations.

The screenshot uses synthetic data. The bundled market data comes from TWSE and TPEx via the Securities and Futures Bureau, Financial Supervisory Commission, under the [Open Government Data License, version 1.0](https://data.gov.tw/license). See [attribution, data sources and request limits](docs/features/data.md). The code is [MIT licensed](LICENSE).

## Development

Use Node.js 22 or newer. The site has no package dependencies or build step.

```sh
npm start       # http://127.0.0.1:4173/biaogu/
npm test        # local tests
npm run i18n    # check English translations
npm run update  # refresh the bundled market file from the public APIs
```

[Documentation screenshots](tools/screenshots/README.md) use a separate Playwright installation and synthetic fixtures.
