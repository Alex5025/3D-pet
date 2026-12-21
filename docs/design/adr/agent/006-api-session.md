# agent-006　API 對話的工具與續聊邊界

**現行方案 001**　決策日期 待確認　·　[決策索引](../README.md)

**適用範圍**　OpenAI 與 Claude API

## 現行決策

預設 API 訊息留在程序記憶體，關閉後不能靠本機逐字稿恢復完整供應商對話。工作區工具預設關閉，唯讀不提供檔案工具，計畫模式不提供寫入。啟用後 ask 及 auto 寫入均須確認。

## 背景與採用理由

本機可見的聊天歷史與遠端模型重建上下文所需的訊息不同。

## 替代方案與影響

持久化完整請求要處理圖片、工具回覆和清理。現行設計節省持久儲存，但重啟續聊仍待開發。未提供任意命令工具。

## 方案沿革

本次首次獨立編號為 001。編號起點不代表功能首次上線。

## 實作與驗證

已核對工具開關、政策與預設儲存介面。測試用模擬回覆，未驗證外部模型。此項依程式補錄，原決策日期待確認。

實作見[`src/main/agent/apiShared.ts`](../../../../src/main/agent/apiShared.ts)、[`src/main/agent/openaiApiProvider.ts`](../../../../src/main/agent/openaiApiProvider.ts)、[`src/main/agent/claudeApiProvider.ts`](../../../../src/main/agent/claudeApiProvider.ts)。

驗證依據見[`scripts/test-api-providers.mjs`](../../../../scripts/test-api-providers.mjs)。

設計範圍見[API 模式](../../design-api-mode.md)。
