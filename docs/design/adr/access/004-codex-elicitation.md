# access-004　Codex 確認請求的處理

**現行方案 003**　決策日期 2026-12-17　·　[決策索引](../README.md)

**適用範圍**　既有自動模式下的 MCP 表單、網址及對話身分

## 現行決策

只有已授權 thread、有處理器與請求 ID、來源為 pettools 且沒有欄位或必填值的確認表單可自動接受。其餘可路由請求送審，無有效處理器的請求拒絕。

## 背景與採用理由

外部 MCP 即使送出空白表單，也可能要求使用者同意有副作用的操作。

## 替代方案與影響

全面拒絕會阻斷內建工具。只依表單是否空白判斷又會誤放行外部請求，因此同時核對來源和有效授權。

## 方案沿革

下表保留原決策摘要。現行適用條件見上文。

| 序號 | 版本 | 狀態 | 決策日期 | 當時記錄 |
| --- | --- | --- | --- | --- |
| 1 | 003 | 現行 | 2026-12-17 | 僅有效對話中內建 pettools 的空白確認可以自動處理。外部 MCP 每次都要確認，未知對話拒絕。 |
| 2 | 002 | 已取代 | 2026-11-03 | 確認請求交由主程序辨識。含輸入或網址的請求經介面決定，未知對話拒絕；僅有效對話的空白確認可自動處理。 |
| 3 | 001 | 已取代 | 待確認 | 供應商在主程序收到確認請求前直接拒絕。 |

## 實作與驗證

核對 elicitation 分支和模擬核准流程。外部 MCP 的各種表單未逐一實測。

實作見[`src/main/agent/codexProvider.ts`](../../../../src/main/agent/codexProvider.ts)、[`src/main/agent/bridge.ts`](../../../../src/main/agent/bridge.ts)。

驗證依據見[`scripts/test-codex-approvals.mjs`](../../../../scripts/test-codex-approvals.mjs)。

歷史依據見[64. Codex 核准與統一測試入口 · L1067](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L1067)、[2026-12-17 API 金鑰與子程序隔離 · L1122](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L1122)。
