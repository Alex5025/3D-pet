# platform-001　主程序模組邊界

**現行方案 002**　決策日期 2026-11-04　·　[決策索引](../README.md)

**適用範圍**　啟動、角色、視窗、對話、功率和 IPC

## 現行決策

入口組裝服務，按功能註冊 IPC。透過依賴注入及 getter 取得可替換的資源，由各服務管理監聽器、計時器及清理。

## 背景與採用理由

主程序入口同時負責視窗與大量事件，重建視窗後閉包可能仍指向舊實例。

## 替代方案與影響

集中在單一檔案便於直接存取，卻讓初始化順序和清理責任難以辨識。拆分後必須維護明確的依賴介面。

## 方案沿革

下表保留原決策摘要。現行適用條件見上文。

| 序號 | 版本 | 狀態 | 決策日期 | 當時記錄 |
| --- | --- | --- | --- | --- |
| 1 | 002 | 現行 | 2026-11-04 | 入口組裝服務與啟動流程。各服務按職責拆分，IPC 按功能分組。以依賴注入及動態取值存取可重建的視窗和儲存服務。 |
| 2 | 001 | 已取代 | 待確認 | 入口檔集中處理多個服務及 IPC 實作。 |

## 實作與驗證

模組測試驗證重複註冊、視窗重建授權及清理，沒有逐條驗證所有 IPC。

實作見[`src/main/index.ts`](../../../../src/main/index.ts)、[`src/main/resourceScope.ts`](../../../../src/main/resourceScope.ts)、[`src/main/ipc/pets.ts`](../../../../src/main/ipc/pets.ts)。

驗證依據見[`scripts/test-main-modules.mjs`](../../../../scripts/test-main-modules.mjs)。

歷史依據見[21. 全專案 Code Review · L214](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L214)、[65. 主程序依功能拆分 · L1074](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L1074)。
