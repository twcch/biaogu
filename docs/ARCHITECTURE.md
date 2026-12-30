# BiaoGu architecture

```text
TWSE / TPEx public APIs → scheduled GitHub Actions → data/market.json
                                   ↑                        ↓
                       last Pages snapshot            GitHub Pages
                                                            ↓
TWSE single-stock history ← browser request       HTML, CSS, ES modules
                                  └──────────────→ local bars + analysis
                                                   ↓               ↓
                                                IndexedDB      localStorage
                                               (market data)   (preferences)
```

## Static boundary

The entry point is [index.html](../index.html) in the repository root. The [Pages packaging tool](../tools/pages.mjs) copies only the public files into a temporary directory on the runner. All local URLs are relative, including the Worker and manifest. The application does not need routes on the host. A single HTML document serves all layouts. Device-local preferences are shared by pages of the same origin. The app never asks for secrets. The content security policy limits data connections to the current origin and TWSE.

| File | Responsibility |
| --- | --- |
| [app.js](../app.js) | Load and validate quotes, reconcile local history, manage navigation, dialogs, group and watchlist state |
| [views.js](../views.js) | Market breadth, ranked list, detail, groups and area-weighted sector treemap |
| [ui.js](../ui.js) | Escaping, icons, numeric formatting, Traditional Chinese keys and the English dictionary |
| [chart.js](../chart.js) | Responsive canvas, candles and moving averages, pointer and keyboard inspection |
| [analysis.js](../analysis.js) | Pure scoring, pattern detection and group ranking shared between the UI, [Worker](../worker.js) and tests |
| [history.js](../history.js) | Rate-limited, cancellable TWSE monthly requests for one stock |
| [storage.js](../storage.js) | Market validation, IndexedDB and localStorage adapters, safe settings migration |
| [styles.css](../styles.css) | Desktop split view, stacked layouts at 980 px and below, compact mobile table |

## Data lifecycle

[Pages workflow](../.github/workflows/pages.yml) runs on main pushes, manual dispatch and two weekday UTC schedules. It uses Node 24 and only grants deployment credentials to the deploy job. [Restore](../tools/restore.mjs) reads the prior public snapshot using the configured HTTPS base URL. A first-run 404 leaves the bundled seed in place. [Update](../tools/update-data.mjs) and [market rules](../tools/lib/market.mjs) collect five feeds, validate dates and coverage, upsert each bar by symbol and date, and replace the output atomically. A missing institutional feed does not invalidate price data. Scheduled failures leave the prior deployment intact. The source branch receives no automated commits.

The public version 1 JSON contains `asOf`, `attribution` and `stocks`. Each stock has `id`, `name`, `market`, `sector` and ascending `bars`. Bars use ISO trading dates, unadjusted OHLC, volume in shares, turnover in TWD and a nullable daily price change. The optional `net` is signed institutional net buying in shares. Quotes whose last date differs from `asOf` stay out of current rankings. Public history covers at most 130 observed sessions. See [source contracts](features/data.md).

The browser merges the downloaded snapshot with cached daily bars and prefers published corrections on the same date. More recent cached data wins over an older deployment. Initial scoring runs in a Web Worker with a synchronous fallback. When local history arrives, only the corresponding industry needs rescoring. The browser never publishes these additional bars. The site requires network access to load its shell.

## Development

Run `npm start` for a loopback-only static preview under `/biaogu/`. Run `npm test` for deterministic analysis, storage, fetch, market and documentation checks. Run `npm run i18n` to find untranslated interface strings. Follow [screenshot instructions](../tools/screenshots/README.md) for desktop and mobile documentation. No generated distribution folder or production dependency installation is needed.
