# access-003　工具審批責任

**現行方案 001**　決策日期 2026-07-28　·　[決策索引](../README.md)

**適用範圍**　Codex、Claude、主程序與審批介面

## 現行決策

Codex 接收服務端請求，Claude 經本機權限代理。橋接層標示等待、暫停閒置逾時判斷並路由答覆。取消或回合結束清掉等待狀態。

## 背景與採用理由

工具等待人員判斷可能比一般請求更久，正常的等待不應被當成程序卡住。

## 替代方案與影響

直接套一般逾時會中斷尚待確認的任務。暫停計時後仍須允許取消，並防止延遲答覆送錯回合。

## 方案沿革

下表保留原決策摘要。現行適用條件見上文。

| 序號 | 版本 | 狀態 | 決策日期 | 當時記錄 |
| --- | --- | --- | --- | --- |
| 1 | 001 | 現行 | 2026-07-28 | Codex 使用服務端審批請求，Claude 經本機權限代理。橋接層整合答覆，在等待使用者時暫停逾時判定。 |

## 實作與驗證

已測核准中取消和工作階段隔離。未接入真實 Claude 服務。

實作見[`src/main/agent/bridge.ts`](../../../../src/main/agent/bridge.ts)、[`src/main/agent/codexProvider.ts`](../../../../src/main/agent/codexProvider.ts)、[`src/main/agent/claudeProvider.ts`](../../../../src/main/agent/claudeProvider.ts)、[`src/main/agent/permPromptServer.mjs`](../../../../src/main/agent/permPromptServer.mjs)。

驗證依據見[`scripts/test-codex-approvals.mjs`](../../../../scripts/test-codex-approvals.mjs)、[`scripts/test-characters.mjs`](../../../../scripts/test-characters.mjs)。

歷史依據見[27. v2:工具執行與審批 · L398](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L398)、[39. 審批拒絕回饋、泡泡收合與寵物系統重啟 · L599](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L599)。
