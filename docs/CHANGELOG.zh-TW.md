# BiaoGu 版本紀錄

## 2026-12-30 · BiaoGu 網站入口移至根目錄

- [行情總覽](features/overview.md)的入口改為根目錄的 `index.html`，本機預覽路徑改為 `/biaogu/`。
- [每日行情更新](features/data.md)改讀寫 `data/market.json`，發布時只複製網站所需檔案。

## 2026-12-30 · BiaoGu 1.0，改為 GitHub Pages 靜態網站

- 電腦和手機共用[行情總覽](features/overview.md)與[互動日 K](features/stock-detail.md)。使用免金鑰的台股盤後開放資料。
- [GitHub Actions 每日更新](features/data.md)收集上市、上櫃行情與上櫃法人資料，保留最多 130 個已收錄交易日。上市股可在瀏覽器補查。
- [個股評分](features/research-score.md)依可用的技術、籌碼及產業資料重算，移除話題因子。保留[九種型態篩選](features/patterns.md)、[族群排行](features/group-rank.md)與[產業熱圖](features/heatmap.md)。
- [自選股與研究族群](features/groups-watchlist.md)保存在瀏覽器，可從[設定與備份](features/settings.md)匯入舊版台股名單。不同裝置間手動移轉。
- 移除本機伺服器、手機代理、原生 App、安裝與通道腳本、其他市場、金鑰服務、當沖監控、五檔錄製、推播、分點與權證追蹤、新聞及 AI 日報。舊版本紀錄留在 Git 歷史。

[功能說明索引](features/README.md) · [主說明](../README.zh-TW.md)
