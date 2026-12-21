# agent-001　供應商接入方式

**現行方案 002**　決策日期 2026-08-17　·　[決策索引](../README.md)

**適用範圍**　Codex、Claude Code、Antigravity

## 現行決策

首次切換若尚無綁定，以預設 Codex 設定合併選項。橋接層依種類選擇 Codex、Claude、agy、OpenAI API 或 Claude API。Codex 維護服務，Claude CLI 逐輪執行。agy 沒有單輪 MCP 組態，故不改寫其全域設定來掛載工具。

## 背景與採用理由

不同工具有常駐和逐輪兩種生命週期，視窗需要統一的事件與取消入口。

## 替代方案與影響

讓介面直接呼叫 CLI 會重複處理結束與取消。統一介面仍須按供應商區分工具與續聊能力。

## 方案沿革

下表保留原決策摘要。現行適用條件見上文。

| 序號 | 版本 | 狀態 | 決策日期 | 當時記錄 |
| --- | --- | --- | --- | --- |
| 1 | 002 | 現行 | 2026-08-17 | 在既有供應商介面加入 Antigravity，以 agy 命令列承接單輪與接續對話。Codex 保持常駐服務，Claude 逐輪啟動。 |
| 2 | 001 | 已取代 | 2026-07-27 | 最初只接 Codex 和 Claude，由共同橋接層管理取消、關閉與工作階段。 |

## 實作與驗證

已查核五種註冊與 Mock 替換。舊摘要只涵蓋 CLI，API 加入的決策日期待確認。未連外測試。

實作見[`src/main/agent/providers.ts`](../../../../src/main/agent/providers.ts)、[`src/main/agent/bridge.ts`](../../../../src/main/agent/bridge.ts)、[`src/main/agent/agyProvider.ts`](../../../../src/main/agent/agyProvider.ts)、[`src/renderer/main.ts`](../../../../src/renderer/main.ts)。

驗證依據見[`scripts/test-api-providers.mjs`](../../../../scripts/test-api-providers.mjs)、[`scripts/test-codex-approvals.mjs`](../../../../scripts/test-codex-approvals.mjs)。

歷史依據見[25. 對話泡泡串接 Codex / Claude · L339](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L339)、[47. 第三家 provider:agy · L894](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L894)、[60. 未儲存 AI 設定的寵物無法直接切換供應商 · L1031](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L1031)、[2026-12-17 API 金鑰與子程序隔離 · L1122](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L1122)。
