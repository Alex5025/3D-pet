# storage-004　持久資料與執行期檔案分離

**現行方案 003**　決策日期 2026-11-04　·　[決策索引](../README.md)

**適用範圍**　開發工作樹、安裝版、日誌、快取及暫時附件

## 現行決策

開發版由工作樹 runtime_data/app.yaml 或指定設定定位資料。安裝版使用產品資料目錄。history.sqlite 屬於實例，日誌、PID、快取和暫存檔由實例路徑管理。共用角色庫另行指定。

## 背景與採用理由

開發測試的快取、PID 及會話若與安裝版混用，清理一個實例可能影響另一個。

## 替代方案與影響

舊方案共用整個使用者目錄，測試也會改到正式對話。分離後須分別備份各實例的持久資料，舊資料只在遷移時匯入。

## 方案沿革

下表保留原決策摘要。現行適用條件見上文。

| 序號 | 版本 | 狀態 | 決策日期 | 當時記錄 |
| --- | --- | --- | --- | --- |
| 1 | 003 | 現行 | 2026-11-04 | 工作樹長期資料放在 runtime_data/，日誌、PID、快取及臨時附件另放實例目錄。舊設定與對話只複製或匯入，不覆寫新設定。 |
| 2 | 002 | 已取代 | 2026-10-22 | 開發版與安裝版共用同一使用者目錄及對話紀錄，另可指定隔離目錄。 |
| 3 | 001 | 已取代 | 待確認 | 開發資料限於專案內，打包後才使用系統使用者資料夾。 |

## 實作與驗證

啟動及路徑測試檢查來源保留、外部設定和 PID。未操作正式資料。

實作見[`src/main/runtimeStorage.ts`](../../../../src/main/runtimeStorage.ts)、[`src/main/paths.ts`](../../../../src/main/paths.ts)、[`scripts/storage-layout.mjs`](../../../../scripts/storage-layout.mjs)、[`scripts/instance-config.mjs`](../../../../scripts/instance-config.mjs)。

驗證依據見[`scripts/test-app-config.mjs`](../../../../scripts/test-app-config.mjs)、[`scripts/test-storage.mjs`](../../../../scripts/test-storage.mjs)、[`scripts/verify-storage-startup.mjs`](../../../../scripts/verify-storage-startup.mjs)。

歷史依據見[12. 開發原則:資料的歸屬——未打包,就不進 Library · L137](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L137)、[58. 開發版與安裝版共用使用者資料目錄 · L1014](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L1014)、[2026-11-04：工作樹資料持久化與 SQLite 歷史 · L1086](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L1086)、[2026-11-11：依生效時機拆分啟動與即時設定 · L1091](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L1091)。
