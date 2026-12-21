# windows-002　拖放接收與參考資料

**現行方案 002**　決策日期 2026-07-30　·　[決策索引](../README.md)

**適用範圍**　macOS 疊層、模型、動作和對話參考檔

## 現行決策

在支援全域偵測的 macOS 上監看拖曳，依角色位置顯示獨立接收視窗。依類型處理 VRM、VRMA 或工作參考資料。Windows 不啟用該全域偵測。

## 背景與採用理由

即使取消滑鼠穿透，macOS 疊層實驗仍收不到系統檔案拖放。

## 替代方案與影響

讓整個疊層接收事件會干擾其他應用。獨立視窗須管理偵測器失敗、退避及結束清理。

## 方案沿革

下表保留原決策摘要。現行適用條件見上文。

| 序號 | 版本 | 狀態 | 決策日期 | 當時記錄 |
| --- | --- | --- | --- | --- |
| 1 | 002 | 現行 | 2026-07-30 | 偵測拖曳後，在角色所在位置顯示獨立接收窗。依檔案類型轉交模型、動作或參考檔案處理。 |
| 2 | 001 | 已放棄 | 2026-07-30 | 讓透明疊層始終接收滑鼠事件，嘗試直接承接系統拖放。 |

## 實作與驗證

已測偵測器錯誤與重複事件，未用 Finder 實際拖放。

實作見[`src/main/drop.ts`](../../../../src/main/drop.ts)、[`src/main/dragMonitor.ts`](../../../../src/main/dragMonitor.ts)、[`src/main/platform.ts`](../../../../src/main/platform.ts)、[`src/main/references.ts`](../../../../src/main/references.ts)。

驗證依據見[`scripts/test-drag-monitor.mjs`](../../../../scripts/test-drag-monitor.mjs)。

歷史依據見[35. 拖放檔案穿透疊層——疊層視窗收不到 OS 拖放,接收窗解法 · L558](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L558)、[35. 拖放檔案穿透疊層——疊層視窗收不到 OS 拖放,接收窗解法 · L561](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L561)。
