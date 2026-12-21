# storage-001　設定依生效時間分流

**現行方案 003**　決策日期 2026-11-11　·　[決策索引](../README.md)

**適用範圍**　連接埠、共用角色庫路徑、語言、角色選取、專案、位置及 Agent 工作階段

## 現行決策

啟動時解析第三版 `app.yaml` 的 port、charactersPath 和選填的絕對路徑 dataDir。角色選取、位置、語言和各專案 Agent 設定寫入本機 live_settings，角色本體另存共用庫。啟動檔異動須重啟。

## 背景與採用理由

啟動參數與拖曳位置的生效時間不同。舊版在退出時重寫整份設定，可能蓋掉外部修改。

## 替代方案與影響

雙向同步兩個來源會產生衝突。舊 YAML 只供遷移，手動改它不再能改變即時狀態。

## 方案沿革

下表保留原決策摘要。現行適用條件見上文。

| 序號 | 版本 | 狀態 | 決策日期 | 當時記錄 |
| --- | --- | --- | --- | --- |
| 1 | 003 | 現行 | 2026-11-11 | 啟動時由 app.yaml 第三版讀取連接埠與共用角色庫位置。即時設定由 history.sqlite 管理，兩邊不做雙向同步。 |
| 2 | 002 | 已取代 | 2026-11-04 | 工作樹以 app.yaml 儲存設定，SQLite 另存對話與最近兩次設定版本。 |
| 3 | 001 | 已取代 | 2026-10-29 | 本地 app.yaml 第二版同時保存啟動參數、角色引用、位置及專案執行設定。 |

## 實作與驗證

設定測試涵蓋外部檔、路徑隔離及復原。日誌早期只列兩個啟動欄位，現行另支援資料目錄。

實作見[`src/main/settingsStore.ts`](../../../../src/main/settingsStore.ts)、[`src/main/historyStore.ts`](../../../../src/main/historyStore.ts)、[`scripts/instance-config.mjs`](../../../../scripts/instance-config.mjs)、[`scripts/storage-layout.mjs`](../../../../scripts/storage-layout.mjs)。

驗證依據見[`scripts/test-app-config.mjs`](../../../../scripts/test-app-config.mjs)、[`scripts/test-storage.mjs`](../../../../scripts/test-storage.mjs)。

歷史依據見[58. 開發版與安裝版共用使用者資料目錄 · L1014](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L1014)、[61. 共用角色、各世界獨立啟動與多專案 · L1043](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L1043)、[2026-11-04：工作樹資料持久化與 SQLite 歷史 · L1084](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L1084)、[2026-11-11：依生效時機拆分啟動與即時設定 · L1091](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L1091)。
