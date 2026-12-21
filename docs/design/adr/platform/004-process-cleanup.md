# platform-004　取消任務與子程序回收

**現行方案 001**　決策日期 2026-07-29　·　[決策索引](../README.md)

**適用範圍**　代理取消、角色休眠及應用退出

## 現行決策

只清理由本實例啟動的 CLI。POSIX 使用獨立程序群組，Windows 依 PID 結束程序樹。Claude 在移除登記前比對子程序身分。關閉活動連線與刪除對話歷史分開處理。

## 背景與採用理由

取消時輔助程序可能繼續持有輸出管線，上一輪延遲的 close 事件也可能誤清下一輪。

## 替代方案與影響

只結束父程序可能留下子程序。按群組回收須隔離群組，等待退出也須有強制結束時限。

## 方案沿革

本次首次獨立編號為 001。編號起點不代表功能首次上線。

## 實作與驗證

測試涵蓋 Codex 取消與最後一隻休息。Claude 競態有歷史紀錄，本輪未重跑真實 CLI 或 Windows 程序樹。

實作見[`src/main/agent/cliProcess.ts`](../../../../src/main/agent/cliProcess.ts)、[`src/main/agent/claudeProvider.ts`](../../../../src/main/agent/claudeProvider.ts)、[`src/main/agent/bridge.ts`](../../../../src/main/agent/bridge.ts)。

驗證依據見[`scripts/test-codex-approvals.mjs`](../../../../scripts/test-codex-approvals.mjs)。

歷史依據見[34. 效能優化 · L525](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L525)。
