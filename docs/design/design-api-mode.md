# API 模式設計

實驗分支透過同一個 AgentProvider 介面支援 OpenAI Chat Completions 與 Claude Messages。兩者共用串流、審批、取消及工具結果回傳流程。現階段金鑰與端點由主程序讀取環境設定，正式註冊的 API provider 預設關閉所有工具，完整對話只保留在執行中的 session。

## 現行資料歸屬

1. API 與 CLI 均以每個實例的 `history.sqlite` 內 `live_settings` 為專案綁定的唯一來源。工作區位於 `pets[].projects[]`，供應商、權限與工作階段保存於該專案的 `agent`。舊表 `pet_projects` 僅供舊資料遷移處理。
2. `characters.sqlite` 共用角色身分、個性、光影、物理參數、`vrmPath` 與 `modelHash`。移除寵物僅解除本實例綁定，保留共用角色與原本 30 天對話保存規則，不建立 `.trash`。詳見[儲存規範](runtime-storage-spec.md)。
3. Codex 沙盒由工作區的 `.codex/config.toml` 管理。API 金鑰只在主程序讀取，CLI 子程序使用受限環境。詳見[金鑰及子程序決策](adr/access/007-credentials.md)。

## 暫緩項目

下列項目保留設計方向，尚未列為本輪交付或驗收範圍。

| 序號 | 範圍 | 暫緩內容 |
| --- | --- | --- |
| 1 | D1–D3 | 桌面 CLI／API 分區並沿用單一 kind、各供應商的 safeStorage 金鑰管理、可關閉 Codex 環境過濾的設定 |
| 2 | D4–D5 | 每寵物與專案的工具開關、關閉立即生效與開啟下一輪生效 |
| 3 | D6–D9 | 完整 API 訊息及工具結果保存 30 天、重啟續聊、用量計費與不含機密的端點提示 |
| 4 | D10 | 切換供應商時重設舊 Session ID、處理新舊 session 錯配 |
| 5 | D11 | 將專案綁定遷移到 pet_projects |
| 6 | D12–D17 | 手機遠端 Mac CLI、離線 API 後備、模式切換另開對話、手機金鑰、端點與模型同步及背景重連 |

## 實驗版連線設定

| 序號 | 供應商 | 金鑰 | 端點與預設值 | 預設模型 |
|---|---|---|---|---|
| 1 | OpenAI | `OPENAI_API_KEY` | `OPENAI_BASE_URL`，預設 https://api.openai.com/v1 | `OPENAI_MODEL` |
| 2 | Claude | `ANTHROPIC_API_KEY` | `ANTHROPIC_BASE_URL`，預設 https://api.anthropic.com | `ANTHROPIC_MODEL` |

每隻寵物指定的模型優先。官方端點需要金鑰，自訂端點可使用無金鑰的本機伺服器。
