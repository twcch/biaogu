# BiaoGu 開發規則

## 說明文件

每次有新版本就重寫受影響的說明，每項功能都有自己的說明文件。變更功能、畫面、預設值、排程或資料來源時，在同一個提交或分支完成下列事項。

1. 更新 `docs/features/` 的繁體中文功能文件與 `docs/features/README.md` 索引，新增或移除功能時同步增刪。文件先列標題及用途，再依需要說明入口、用法、運作方式、設定、資料來源與請求量、注意事項及相關檔案。條件與數字用表格。
2. 更新 `README.zh-TW.md`、`README.md` 與 `docs/ARCHITECTURE.md` 受影響的內容。大幅改版時重寫主說明。
3. 在 `docs/CHANGELOG.zh-TW.md` 最上面新增日期、版本標題、重點及功能連結。
4. 以程式為準核對門檻、時間、預設值、請求量和路徑。`tests/docs.test.mjs` 檢查功能索引、相對連結、主說明及版本紀錄。
5. 畫面明顯變更時依 `tools/screenshots/README.md` 重新產生 `docs/images/` 的桌面與手機截圖，僅使用示意資料。

## 程式

- 網站入口為根目錄的 `index.html`。GitHub Pages 只發布 `tools/pages.mjs` 明列的前端檔案。使用原生 JavaScript ES modules、相對路徑，無前端建置步驟。Node.js 22 以上用於開發、測試和每日行情整理。
- 繁體中文為介面字串的 key，英文翻譯在 `locales/en.json`。新增字串後執行 `node tools/i18n-keys.mjs --missing en` 直到 0。
- 在根目錄執行 `npm test`。修改行情流程時用模擬資料測試日期、缺值、重跑及保留規則。不要以示意資料覆蓋公開行情檔。
- `.local/` 存放個人資料與備份，絕不提交。不可把金鑰、個人設定或未授權公開的資料寫進網站或部署產物。
