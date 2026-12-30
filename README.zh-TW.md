# BiaoGu

BiaoGu 是放在 GitHub Pages 的台股盤後研究工具。在電腦或手機開啟網站，就可以查看上市、上櫃行情，建立自己的觀察名單，或用日 K 和產業排行比較個股。看盤免安裝、免登入、免 API 金鑰。

[功能說明](docs/features/README.md) · [版本紀錄](docs/CHANGELOG.zh-TW.md) · [架構](docs/ARCHITECTURE.md) · [English](README.md)

![BiaoGu 電腦版的股票排行與日 K，採用示意資料](docs/images/desktop.png)

*截圖採用 36 檔合成行情。網站預附 2026 年 12 月 29 日的公開收盤資料，共 1,964 檔，實際日期以頁面右上角為準。*

## 第一次使用

1. 在「行情總覽」輸入股票代號或名稱，或依成交額、漲跌幅、評分排序。按星號加入自選股。
2. 點一列股票查看日 K。月、季、半年最多顯示 22、65、130 筆。上市股可按「向證交所補日 K」。首次載入符合條件時，首頁會自動補查成交額第一名的上市股。
3. 在「族群排行」新增研究族群，輸入成員代號或帶入自選股，再比較各組的成交額加權漲跌幅。也可以從「資金熱圖」點選色塊查看個股。
4. 打開齒輪切換繁體中文、英文與紅綠漲跌色，或下載設定備份。可匯入舊版台股設定及[研究族群範例](research-groups/groups.json)。

手機與電腦使用同一個網址。[手機版示意圖](docs/images/mobile.png)中，清單與日 K 上下排列。點選股票會捲到圖表。在支援的瀏覽器可加入主畫面，開啟網站仍需要網路。

## 部署到 GitHub Pages

1. 將專案放在 GitHub 儲存庫的 `main` 分支。使用 GitHub Free 時可選公開儲存庫。不要提交 `.local/`、金鑰或私人備份。
2. 開啟 **Settings → Pages → Build and deployment → Source**，選 **GitHub Actions**。
3. 在 **Actions → BiaoGu Pages → Run workflow** 手動執行一次，或推送到 `main`。成功後從 `deploy` 工作開啟網站。若使用 `twcch/biaogu` 專案儲存庫，預設 Pages 網址為 `https://twcch.github.io/biaogu/`。

入口為專案根目錄的 [index.html](index.html)，網站使用相對路徑。[部署流程](.github/workflows/pages.yml)只將 [tools/pages.mjs](tools/pages.mjs) 列出的公開檔案複製到執行環境的暫存目錄並發布。部署前會執行測試、讀取上次發布的行情，接著向官方資料源更新。無須建立後端主機或填入 Secrets。[GitHub Pages 官方設定](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## 一天的流程

| 台灣時間 | 動作 |
| --- | --- |
| 週一至週五 20:17 | GitHub Actions 下載兩市公司清單與收盤行情，另查上櫃法人資料 |
| 週二至週六 07:37 | 再查一次，補上較晚更新的資料 |
| 開啟網頁或按重新整理 | 讀取最近一次發布的行情，更新瀏覽器快取 |
| 選股時 | 在瀏覽器計算移動平均、[研究評分](docs/features/research-score.md)及[九種型態](docs/features/patterns.md) |

排程可能延遲。兩市日期不同或主要行情不完整時，排程保留原站，等下一輪重試。手動或推送部署時，更新失敗會提示警告並沿用已驗證的快照。

## 資料來源、儲存與限制

- 行情來自證交所與櫃買中心五項官方資料集，依[政府資料開放授權條款第 1 版](https://data.gov.tw/license)使用。完整顯名、請求量和來源連結見[盤後行情與每日更新](docs/features/data.md)及網站頁尾。
- 公開檔從單日開始逐日累積，保留最近 130 個已收錄交易日。錯過的日期不保證能補回。上櫃股依賴每日累積，上市股可直接向證交所補查，單檔最多 7 次請求，補查結果只存於使用者瀏覽器。
- 收盤價未還原權息。技術評分至少需要 21 筆日 K，籌碼評分需要 20 筆完整法人資料，僅部分上櫃股有資料。缺值顯示「—」，總分依可用因子重算。評分與型態供研究參考。
- 自選、族群與顯示偏好在 `localStorage`，行情快取在 IndexedDB。裝置間不會同步。更換瀏覽器或清除網站資料前，先[匯出設定](docs/features/settings.md)。匯出內容不含行情。
- 這個版本專注盤後研究，已移除本機行情伺服器、手機代理、原生 App、盤中監控、錄製、推播、AI 和付費金鑰設定。

## 本機預覽與開發

需要 Node.js 22 以上。沒有套件安裝與前端建置步驟，日常看盤只需要靜態網站。

```sh
npm start
npm test
npm run i18n
npm run update
```

`npm start` 會在 [本機預覽網址](http://127.0.0.1:4173/biaogu/) 提供根目錄的網頁。`npm run update` 會連外查詢並改寫本機 `data/market.json`。只想試跑可另指定輸出檔，例如 `node tools/update-data.mjs .local/market.json`。截圖另見[說明工具](tools/screenshots/README.md)。

## 常見問題

**重新整理後為什麼還是昨天的行情？** 重新整理會讀取已發布的檔案。先檢查右上角交易日和 Actions 紀錄，確認兩市是否都已更新。

**為什麼只有一根 K 棒或找不到型態？** 公開行情剛開始累積時，多數股票只有一筆。可先補查上市股，或等後續交易日更新。型態判斷至少需要 21 筆。

**可以換網址嗎？** 可以。先備份網站的 `data/market.json`，必要時以備份取代新站的初始行情。若網域也改變，請先匯出個人設定再到新站匯入。

程式碼採 [MIT 授權](LICENSE)。
