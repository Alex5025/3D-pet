# VRM Pet 工作摘要｜2026-12-04 至 2026-12-06

> 本文保留當時分支的設計與行號。現行工作樹使用 [live_settings 綁定](../design/design-api-mode.md) 與 [v3 啟動設定](../design/runtime-storage-spec.md)。

VRM Pet（`github.com/Alex5025/3D-pet`）是以 Electron、three.js 與 VRM 製作的桌寵。主 checkout 位於 `api-experiment`，從 `main` 的 `890dc57` 分出，12 月 4 日依序提交 `1ae0694`（API provider）與 `bc4f172`（隔離設計與索引）。兩者均已推至 `origin/api-experiment`，本機遠端追蹤分支與主 checkout 同指 `bc4f172`。同基點的 `pet-projects-migration` worktree 有 37 個已追蹤檔變更、2 個未追蹤檔，完成的是啟動與資料目錄調整；寵物與專案綁定遷移尚未開始。

| 項目 | 類別（已實作 / 已實作（未提交）/ 討論中） | 涉及檔案 | 說明 |
|---|---|---|---|
| OpenAI／Claude API | 已實作 | `src/main/agent/`、設定頁、共用型別及翻譯 | 兩種 API 接入既有 Agent 流程，逐檔差異見 A.1。 |
| 隔離設計與查詢索引 | 已實作 | `docs/design/design-api-mode.md`、`src/main/historyStore.ts` | 新增 P0 文件與 turns 索引，詳見 A.2。 |
| 啟動設定與實例隔離 | 已實作（未提交） | `scripts/storage-layout.mjs`、`src/main/paths.ts` 等 | app.yaml v4 決定資料目錄，完整清單見 A.3。 |
| 開發啟動與設定測試 | 已實作（未提交） | `scripts/dev.mjs`、`scripts/test-app-config.mjs`、`package.json` | 開發清理與啟動共用參數，新增 v4 測試。 |
| P0 綁定遷移 | 討論中 | `src/main/historyStore.ts`、`src/main/historyStore.test.ts` | 遷移綁定、移除模型欄位、處理舊列與回滾。 |
| 綁定儲存位置衝突 | 討論中 | `docs/design/design-api-mode.md` | 第 13 與 21 行指定不同寫入位置。 |
| API 模式與權限 | 討論中 | `docs/design/design-api-mode.md`、`src/main/agent/` | 已決定介面分區、CLI 環境隔離、工具權限與 sandbox 範圍。 |
| 歷史與金鑰 | 討論中 | `src/main/historyStore.ts`、`docs/design/design-api-mode.md` | 完整訊息需新表，金鑰由系統層保管。 |
| 手機與模式切換 | 討論中 | `docs/design/design-api-mode.md` | Mac CLI 優先，API 作離線後備。 |
| 切換 Agent 後殘留 session | 討論中 | `src/renderer/settings.ts` | 疑似沿用舊 ID，待驗證。 |
| dataDir 後續決策 | 討論中 | `scripts/storage-layout.mjs`、`scripts/cleanup-dev.mjs`、README | 舊 PID、checkout 預設、撞 port 與升級時機見 B.5。 |
| 暫存與快取 | 討論中 | `scripts/storage-layout.mjs`、實例目錄 | 舊目錄殘留、遷移範圍與清理期限見 B.6。 |
| Codex 模型分級 | 討論中 | Codex 派送策略 | L0 至 L3 提案尚待使用者確認。 |
| 螢幕錄製權限 | 討論中 | macOS 實機 | 權限流程尚待實機驗收。 |
| 跨實例角色同步 | 討論中 | `docs/SYSTEM-INVENTORY.md`、`src/main/characters.ts` | 已喚醒的另一個實例仍需即時更新。 |

## A. 已實作

### A.1　`1ae0694`　新增 OpenAI／Claude API 模式 provider 與設計文件

2026-12-04，相對父提交共 21 檔，+1083／−21。

| 檔案 | 新增 | 刪除 | 重點 |
|---|---:|---:|---|
| `docs/design/design-api-mode.md` | +33 | −0 | 記錄實驗版範圍、API 設定與後續決策。 |
| `package.json` | +1 | −0 | 新增 npm run test:api。 |
| `scripts/test-api-providers.mjs` | +257 | −0 | 以模擬服務驗證串流、分段工具呼叫、寫檔審批、路徑限制與錯誤。 |
| `src/main/agent/apiShared.ts` | +430 | −0 | 共用串流處理、對話狀態、取消、工具派送、工作區路徑限制與審批。 |
| `src/main/agent/claudeApiProvider.ts` | +157 | −0 | 串接 Anthropic Messages 串流與工具結果。 |
| `src/main/agent/openaiApiProvider.ts` | +119 | −0 | 串接 OpenAI 相容 Chat Completions 串流與工具呼叫。 |
| `src/main/agent/providers.ts` | +6 | −2 | 註冊兩種 API provider。 |
| `src/main/agent/selftest.ts` | +8 | −4 | 擴充自測用 provider 清單與種類型別。 |
| `src/main/characterStore.test.ts` | +2 | −1 | 補齊角色測試用的兩種 API mock。 |
| `src/main/ipc/settings.ts` | +2 | −1 | 模型清單 IPC 改用共用種類驗證。 |
| `src/main/petIpc.ts` | +2 | −1 | 更新寵物 Agent 時接受新種類。 |
| `src/main/settingsStore.ts` | +2 | −1 | 驗證已儲存專案 Agent 時接受新種類。 |
| `src/renderer/main.ts` | +3 | −2 | 桌寵辨識並顯示 API 種類。 |
| `src/renderer/settings.html` | +2 | −0 | 設定選單新增兩種 API 選項。 |
| `src/renderer/settings.ts` | +2 | −1 | 設定頁用共用函式辨識種類。 |
| `src/renderer/speechBubble.ts` | +5 | −7 | 氣泡的 Agent 選擇與標籤支援新種類。 |
| `src/shared/agentEvents.ts` | +12 | −1 | 集中種類標籤，由標籤定義 AgentKind 並提供驗證函式。 |
| `src/shared/i18n/en.ts` | +10 | −0 | 新增英文工具、審批、串流及錯誤訊息。 |
| `src/shared/i18n/ja.ts` | +10 | −0 | 新增日文工具、審批、串流及錯誤訊息。 |
| `src/shared/i18n/ko.ts` | +10 | −0 | 新增韓文工具、審批、串流及錯誤訊息。 |
| `src/shared/i18n/zh-Hant.ts` | +10 | −0 | 新增繁體中文工具、審批、串流及錯誤訊息。 |

### A.2　`bc4f172`　API 模式隔離原則與 turns provider 索引

2026-12-04，相對父提交共 2 檔，+12／−0。

| 檔案 | 新增 | 刪除 | 重點 |
|---|---:|---:|---|
| `docs/design/design-api-mode.md` | +11 | −0 | 新增 P0 分層與綁定遷移規則。 |
| `src/main/historyStore.ts` | +1 | −0 | 為 turns(provider) 建立 idx_turns_provider 索引。 |

### A.3　已實作（未提交）｜app.yaml v4 與 dataDir

工作樹位於 `/Users/alex/PycharmProjects/3D-pet/worktrees/pet-projects-migration`。下列內容來自相對 `bc4f172` 的工作目錄差異及兩個未追蹤檔的實際內容。

- v4 啟動設定依序為 `schemaVersion`、`port`、`charactersPath`、`dataDir`。移除 `VRM_PET_DATA_DIR`、`VRM_PET_SHARED_CHARACTERS`、`VRM_PET_BASELINE_DIR` 三個環境變數，無需另設 `storage.yaml`。
- macOS 打包版預設讀取 `~/Library/Application Support/VRM Pet/runtime-data/app.yaml`；未打包的 checkout 與 worktree 讀取 `<root>/runtime_data/app.yaml`。唯一覆寫方式為 `--app-config=<絕對路徑>`。
- 歷史資料庫位於 `<dataDir>/history.sqlite`，實例檔位於 `<dataDir>/instances`。讀到 v3 時，以設定檔所在目錄作為 `dataDir`，寫入暫存檔再原子重新命名為 v4。開發版解析路徑後若等同正式版預設的 `runtime-data`，即拒絕使用。
- `scripts/dev.mjs` 取代 npm 的 `predev`，先清理再啟動 electron-vite，並轉送設定檔參數。`scripts/test-app-config.mjs` 涵蓋路徑覆寫、環境隔離、非法設定、v3 升級及正式目錄保護。
- **先前工作階段回報**：typecheck 0 錯誤，`npm test` 10/10 通過。本次僅核對 Git 與檔案內容，未啟動專案或重跑測試。

| 工作樹檔案 | 新增 | 刪除 |
|---|---:|---:|
| `README.en.md` | +8 | −10 |
| `README.ja.md` | +7 | −9 |
| `README.md` | +8 | −10 |
| `docs/design/design-api-mode.md` | +1 | −1 |
| `docs/DEVLOG.md` | +4 | −0 |
| `docs/SYSTEM-INVENTORY.md` | +10 | −11 |
| `package.json` | +1 | −2 |
| `runtime_data/README.md` | +4 | −2 |
| `scripts/cleanup-dev.mjs` | +4 | −52 |
| `scripts/data-dir.mjs` | +1 | −1 |
| `scripts/instance-config.mjs` | +10 | −22 |
| `scripts/restart-dev.mjs` | +1 | −1 |
| `scripts/restart-pet-system.sh` | +3 | −3 |
| `scripts/run-logged.mjs` | +1 | −1 |
| `scripts/start-pet-system.sh` | +4 | −4 |
| `scripts/storage-layout.d.mts` | +4 | −2 |
| `scripts/storage-layout.mjs` | +63 | −25 |
| `scripts/test-api-providers.mjs` | +2 | −1 |
| `scripts/test-cli-environment.mjs` | +3 | −2 |
| `scripts/test-main-modules.mjs` | +22 | −3 |
| `scripts/test-pet-screen-tool.mjs` | +1 | −1 |
| `scripts/test-screen-capture.mjs` | +1 | −1 |
| `scripts/test-screen-preview.mjs` | +1 | −1 |
| `scripts/test-storage.mjs` | +9 | −13 |
| `scripts/verify-storage-startup.mjs` | +12 | −11 |
| `src/main/characterStore.test.ts` | +14 | −4 |
| `src/main/characters.ts` | +6 | −4 |
| `src/main/chatStorage.test.ts` | +4 | −2 |
| `src/main/historyStore.test.ts` | +3 | −2 |
| `src/main/index.ts` | +4 | −0 |
| `src/main/lifecycle.ts` | +1 | −1 |
| `src/main/paths.ts` | +15 | −7 |
| `src/main/runtimeStorage.ts` | +2 | −1 |
| `src/main/settingsStore.ts` | +25 | −16 |
| `wiki/Getting-Started-en.md` | +3 | −1 |
| `wiki/Getting-Started-ja.md` | +3 | −1 |
| `wiki/Getting-Started-zh-Hant.md` | +3 | −1 |
| **已追蹤檔合計（37 檔）** | **+268** | **−229** |
| `scripts/dev.mjs` | 未追蹤 | — |
| `scripts/test-app-config.mjs` | 未追蹤 | — |

## B. 討論中／已決策但尚未實作

以下行號以主 checkout 的 `bc4f172` 為準。已寫入設計文件的規則與執行時行為分開列明。

### B.1　P0：專案綁定與角色資料隔離

- CLI 與 API 同樣適用。每個專案／worktree 的 `history.sqlite` 各自保存 `pet_projects`，目標欄位為 `petId`、`workspace`、`provider`、`sessionId`、`agent`。工作區綁定絕不寫入共用的 `characters.sqlite`。
- 對話定案將個性、光影、搖擺、`vrmPath`、`modelHash` 都歸入角色層，只放在 `characters.sqlite` 的 `document.parameters`，開發版與正式版經 `charactersPath` 共用。文件目前只將個性與外觀參數明指為 `document.parameters`，兩個模型欄位僅寫為 `document`，精確位置仍須對齊（`docs/design/design-api-mode.md:11`）。
- 綁定遷移是此 worktree 第一優先，尚未開始。須將 `live_settings` JSON 的 `pets[].projects[].agent` 搬入 `pet_projects`，移除該表的 `vrmPath`，並決定是否保留與 `live_settings` 之 `workspacePath` 語意重疊的 `isCurrent`。
- `src/main/historyStore.ts:47` 定義現有資料表，第 55 行仍將資料庫 `user_version` 設為 3，尚無對應的 ALTER 遷移。這個版本號獨立於 app.yaml v4。
- `importLiveSettings()` 依寵物與工作區查找舊綁定後，無條件執行 `DELETE FROM pet_projects`（`src/main/historyStore.ts:79`、`src/main/historyStore.ts:84`）。改用該表長期保存綁定前，須修改此清空行為，補測整表清空、未匹配列的保留，以及遷移失敗時的交易回滾。目前這三種情況缺少測試驗證。

### B.2　設計文件的綁定位置衝突

`docs/design/design-api-mode.md:13` 要求綁定遷入 `pet_projects`；同檔第 21 行卻要求含 API 工具開關的 `AgentBinding` 寫入 `live_settings.pets[].projects[].agent`。兩者都指向 `history.sqlite`，衝突在於哪個表持有綁定。遷移前須統一讀寫位置與文件。

### B.3　2026-12-04 API 模式決策

1. 資料模型只存單一 `kind`。UI 分本地 CLI（Codex、Claude Code、Antigravity）與 API（OpenAI、Claude）兩區，API 顯示實際端點與用量計費提示。實驗提交已增加種類及選項，兩區呈現屬設計要求。
2. 啟動 Codex 前，從子行程環境副本移除 `OPENAI_API_KEY`、`OPENAI_BASE_URL`，保留主程序環境。設計另要求可停用此過濾（`docs/design/design-api-mode.md:20`）。
3. API 完整對話須持久化到 `history.sqlite` 新表，保存完整訊息、工具呼叫（tool calls）及工具結果（tool results），並依 `RETENTION_MS` 保留 30 天。現有 `turns` 缺少完整工具訊息欄位，provider 索引也未增加這些欄位。實驗版完整對話仍只在執行中的 session 內（`docs/design/design-api-mode.md:3`、第 23 行；`src/main/historyStore.ts:37`、第 120 行）。
4. 每個 API 工具各有開關，預設關閉，與 `permission` 同層放在 `AgentBinding`，依寵物＋專案保存。停用立即生效，每次執行工具前重新查核；啟用自下一輪生效。實體儲存位置依 B.2 統一。
5. Codex sandbox 由同專案的寵物共用 `<workspace>/.codex/config.toml`，不設每寵物 sandbox。細粒度審批權限為 `readonly`、`plan`、`ask`、`auto`。API 模式 v1 不提供命令執行。
6. API 金鑰於系統層全域管理，每個供應商一份，以 `service` 區分 OpenAI 與 Claude。規劃介面為 `getSecret`、`setSecret`、`deleteSecret`；以 Electron `safeStorage` 配合 macOS Keychain、Windows Credential Manager＋DPAPI、Linux libsecret，另規劃 AES 加密檔案後備。金鑰不存角色檔、`history.sqlite` 或 `app.yaml`。設定頁只讀是否已設定，環境變數優先；目前實驗版從主程序環境讀取金鑰。
7. 手機預設遠端連回 Mac 使用 CLI，Mac 離線才直連 API，後備模式僅限寵物工具。手機預設不存金鑰。切換模式即開新對話；手機若以 API 為主要模式，其設定方式尚未決定。

### B.4　切換 Agent 種類可能沿用舊 session

設定頁提交時會讀取 `agent-session-id`（`src/renderer/settings.ts:294`）。切換 `agent-kind` 的處理器只重設模型與力度後提交，另按「新對話」才有明確清空欄位的流程（同檔第 312、331 行）。疑似可把舊 session ID 送給新 provider，尚未實機重現。預定修法是在 kind 改變時明確清空 `sessionId`，並驗證持久化後也已清除。

### B.5　dataDir 留下的四個待決點

| 項目 | 現況與待決事項 |
|---|---|
| 舊實例 PID | 舊 PID 位於 `<base>/3D-pet/instances/pet-system.pid`，新日常清理查看 `<dataDir>/instances/pet-system.pid`，切換前需手動停止舊實例。是否補舊位置偵測待決。 |
| 一般 checkout | 未打包且沒有 app.yaml 時，現在預設使用該 checkout 自己的 `runtime_data`。此預設行為變更待確認。 |
| 連接埠 | 開發版預設 5173，正式版預設 5174。工作樹文件依 Vite 的 `strictPort: false` 描述撞 port 時順延；是否改回嚴格失敗待決。 |
| v3 升級時機 | 呼叫 `storageLayout()` 解析路徑即可觸發 v3 → v4 原子寫回。是否將升級拆成獨立步驟待決。 |

### B.6　維運觀察（未決）

先前工作階段觀察到舊 `instances/temp` 殘留大量空的 `images-*`、`perm-*` 目錄，以及 17 個帶 socket 的 `tools-*` 目錄，缺少掃除機制。新版遷移不搬舊 `Cache/`、`temp/`、`logs/`。`Cache/` 亦不在 30 天清理範圍內。殘留數量為當時觀察值，本次未重新盤點。

### B.7　其他待辦與驗收

- **Codex 模型分級**仍是提案，尚未經使用者確認。L0 唯讀且不送 Codex，L1 用小模型與 low，L2 用主力模型與 medium，L3 用最強模型與 high。失敗後最多升級兩次，記錄 token 用量。
- **macOS 螢幕錄製權限**尚未完成實機驗收。
- **角色跨實例即時同步**仍有落差。現行行為是本實例套用成功後，其他實例下次喚醒才載入；目標是開發版或正式版寫入共用角色後，另一個已喚醒實例也立即更新（`docs/SYSTEM-INVENTORY.md:179`、`docs/design/design-api-mode.md:11`）。
