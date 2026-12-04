# API 模式設計

實驗分支透過同一個 AgentProvider 介面支援 OpenAI Chat Completions 與 Claude Messages。兩者共用串流、審批、取消及工具結果回傳流程。現階段金鑰與端點由主程序讀取環境設定，正式註冊的 API provider 預設關閉所有工具，完整對話只保留在執行中的 session。

## P0（最高優先級）：角色層與專案層隔離原則

**適用範圍：API 模式與 CLI 模式皆適用。**

分層判斷：凡是 Git project（worktree／專案層級）的東西，屬於整個 3D 寵物系統都要遵守的專案層，寫在 history.sqlite（pet_projects）；凡是角色專屬的東西，通通寫在 characters.sqlite。

- 角色層（共用）：characters.sqlite 是共用的角色身分資料庫，開發版與正式版讀寫同一份。角色的個性、光影、物理特效（晃動幅度等外觀與行為參數）全部存在 characters.sqlite 的 document.parameters 中，兩邊必須保持一致、即時同步。模型路徑 vrmPath（及 modelHash）也屬於角色層，只存在 characters.sqlite 的 document 中。
- 專案層（隔離）：history.sqlite 依 VRM_PET_DATA_DIR 環境變數分路徑，開發版走 3D-pet-dev-data/runtime_data，正式版走 Application Support/VRM Pet/runtime-data，兩份完全獨立，互不干擾。
- pet_projects 表（寵物-專案綁定：petId、workspace、provider、sessionId、agent）必須從 live_settings 的 JSON 遷移到 history.sqlite 的 pet_projects 表，因為它描述的是寵物在某個工作區的運作狀態，屬於專案層，不應共用。pet_projects 移除 vrmPath 欄位：vrmPath 屬於角色層，只存在 characters.sqlite 的 document 裡；pet_projects 只保留 petId、workspace、provider、sessionId、agent 這類專案綁定資訊。
- 禁止把工作區綁定寫入 characters.sqlite，否則開發版寫入會污染正式版正在使用的角色資料。

## 定案決策

1. UI 分為地端（Codex、Claude Code、Antigravity）與 API（OpenAI、Claude）兩區，資料沿用單一 `kind` 欄位。
2. 桌面金鑰分供應商儲存，跨平台祕密儲存介面使用 Electron `safeStorage` 加解密，`service` 區分 OpenAI 與 Claude。主程序保管金鑰，設定頁只讀取是否已設定。環境變數優先於已儲存金鑰。
3. 啟動 Codex 前，從子行程的環境副本移除 `OPENAI_API_KEY` 與 `OPENAI_BASE_URL`，保留應用程式自身的 `process.env`。提供可停用此過濾的開關。
4. API 工具各自有獨立開關，預設全部關閉。開關與 `permission` 同屬 `AgentBinding`，依寵物與專案存入 `history.sqlite` 的 `live_settings`，路徑為 `pets[].projects[].agent`。`characters.sqlite` 不存這些權限。關閉立即生效，每次執行前重新檢查；開啟從下一輪生效。
5. Codex 沙盒由所有寵物共用專案的 `<workspace>/.codex/config.toml`。每隻寵物以 readonly、plan、ask、auto 控制權限。
6. 在 `history.sqlite` 新增完整 API 訊息表，保存模型訊息、工具呼叫與結果，沿用現有 `RETENTION_MS` 的 30 天清理規則。
7. UI 清楚標示 API 模式會依用量計費，並顯示實際使用的端點。
8. 手機預設遠端連回 Mac 使用 CLI。Mac 離線時才以直連 API 備援，只提供寵物工具。切換時開啟新對話。

## 實驗版連線設定

| 供應商 | 金鑰 | 端點與預設值 | 預設模型 |
|---|---|---|---|
| OpenAI | `OPENAI_API_KEY` | `OPENAI_BASE_URL`，預設 https://api.openai.com/v1 | `OPENAI_MODEL` |
| Claude | `ANTHROPIC_API_KEY` | `ANTHROPIC_BASE_URL`，預設 https://api.anthropic.com | `ANTHROPIC_MODEL` |

每隻寵物指定的模型優先。官方端點需要金鑰，自訂端點可使用無金鑰的本機伺服器。

## 待辦事項

- API 模式第一版無指令執行。
- 手機 API 模式設定方案：金鑰存放、端點與模型同步、背景重連（之後定案）。
- 接入金鑰儲存、Codex 環境過濾、工具權限設定、完整訊息表與 UI 計費及端點提示。

## 待修事項

尚未實測：在 `src/renderer/settings.ts` 切換 agent kind 時，`agent-session-id` 輸入欄未清空，`submitAgentBinding()` 可能將新 kind 與舊 sessionId 配對，例如 Claude 嘗試恢復 Codex thread id。修法為切換 kind 時明確清空 sessionId。本次提交保留原行為。
