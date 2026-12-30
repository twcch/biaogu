# 產生 BiaoGu 說明截圖

請準備 Node.js 22 以上、Google Chrome 與支援 `page.clock.setFixedTime` 的 Playwright。從專案根目錄執行，將 `PLAYWRIGHT` 設成已安裝的 Playwright 模組入口。工具使用本機的 Google Chrome，不必下載 Chromium 或修改專案相依套件。

```sh
PLAYWRIGHT="/path/to/node_modules/playwright/index.mjs" npm run screenshots
```

若 Node.js 已能直接載入 `playwright`，執行 `npm run screenshots` 即可。

| 裝置 | 視窗 | 輸出檔案 |
| --- | --- | --- |
| 桌面 | 1536 × 1024 | `docs/images/desktop.png`，只擷取視窗 |
| 手機 | 390 × 844 | `docs/images/mobile.png`，擷取完整頁面 |

## 資料與隔離方式

- `sample.mjs` 以固定種子產生 36 檔股票、每檔 130 筆示意日 K。價格、成交量、成交金額與上櫃法人資料均為模擬值。
- `capture.mjs` 使用 `tools/preview.mjs` 在本機臨時連接埠啟動預覽。每個裝置使用獨立的空白瀏覽器環境，固定為台北時間 2026 年 12 月 29 日 18:30。
- 頁面只能讀取本機預覽路徑 `/biaogu/`。工具攔截 `./data/market.json` 並替換為示意行情，封鎖對外請求及 Service Worker，不讀取個人瀏覽器設定或實際行情檔。
- 截圖前等待股票表格及日 K 畫布完成繪製。工具會覆寫上述兩張 PNG。更新畫面後，請檢視兩張圖並與相關說明一起提交。
