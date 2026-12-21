# platform-003　重啟與單一實例

**現行方案 001**　決策日期 2026-08-24　·　[決策索引](../README.md)

**適用範圍**　安裝版、開發啟動器及中控

## 現行決策

開發啟動依 PID 和程序身分辨識殘留實例。先指定實例 userData 再取得單一實例鎖，重複啟動通知原程序開中控。安裝版用 relaunch，開發版由獨立腳本等待舊程序退出。明確退出前先清理及儲存。

## 背景與採用理由

兩個程序若誤用同一實例，會爭用 PID、快取與工作階段。

## 替代方案與影響

直接再啟動可能撞鎖。分開重啟機制需維護啟動參數與退出次序，不能只仰賴 before-quit。

## 方案沿革

下表保留原決策摘要。現行適用條件見上文。

| 序號 | 版本 | 狀態 | 決策日期 | 當時記錄 |
| --- | --- | --- | --- | --- |
| 1 | 001 | 現行 | 2026-08-24 | 安裝版由應用程式重啟。開發版由啟動器等待舊程序結束後重新啟動。相同實例重複啟動時顯示中控。 |

## 實作與驗證

驗證隔離程序退出及重新載入，未實測安裝版重啟和鍵盤誤觸。

實作見[`src/main/index.ts`](../../../../src/main/index.ts)、[`src/main/paths.ts`](../../../../src/main/paths.ts)、[`src/main/lifecycle.ts`](../../../../src/main/lifecycle.ts)、[`scripts/restart-dev.mjs`](../../../../scripts/restart-dev.mjs)、[`scripts/cleanup-dev.mjs`](../../../../scripts/cleanup-dev.mjs)。

驗證依據見[`scripts/test-main-modules.mjs`](../../../../scripts/test-main-modules.mjs)、[`scripts/verify-storage-startup.mjs`](../../../../scripts/verify-storage-startup.mjs)。

歷史依據見[11. 開發環境的坑 · L122](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L122)、[22. 效能優化:桌寵是「常駐背景程式」,不是遊戲 · L232](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L232)、[39. 審批拒絕回饋、泡泡收合與寵物系統重啟 · L599](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L599)、[51. ⌘Q 誤觸:兩種殺法,兩層防護 · L794](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L794)、[49. Windows 相容與雙平台安裝包 · L938](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L938)。
