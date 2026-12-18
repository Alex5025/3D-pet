# 3D-pet 語音對話工作摘要（2026-12-04 至 2026-12-06）

> 本文保留當時分支的設計與行號。現行工作樹使用 [live_settings 綁定](../design/design-api-mode.md) 與 [v3 啟動設定](../design/runtime-storage-spec.md)。

## 1. 概述

12 月 4 日的 API 實驗提交位於主 checkout `/Users/alex/PycharmProjects/3D-pet` 的 `api-experiment` 分支。主 checkout 的 HEAD 與本機記錄的 `origin/api-experiment` 均為 `bc4f172`，包含已推送的 `1ae0694` 與 `bc4f172`。

截至 12 月 6 日，實作工作位於 `/Users/alex/PycharmProjects/3D-pet/worktrees/pet-projects-migration`。分支 `pet-projects-migration` 從 `bc4f172` 開出，HEAD 仍在該提交。工作樹共有 39 筆未提交變更，其中 37 個已追蹤檔有變更，另有未追蹤的 `scripts/dev.mjs` 與 `scripts/test-app-config.mjs`。

## 2. 總比較表

| 項目 | 狀態 | 細節描述 | 涉及檔案 |
|---|---|---|---|
| OpenAI 與 Claude API | 已完成 | `1ae0694` 將兩種 API 接入既有 Agent 流程，共改動 21 檔。`apiShared.ts` 共用串流、取消、工具派送、工作區路徑限制及寫檔審批；新增模擬測試指令 `npm run test:api`。 | `src/main/agent/`、`scripts/test-api-providers.mjs`、`package.json` |
| P0 隔離設計 | 已完成 | `bc4f172` 已記錄 API 與 CLI 都須遵守的分層原則：角色資料跨實例共用，專案綁定隨各自的歷史資料庫隔離。綁定遷移仍待實作。 | `docs/design/design-api-mode.md` |
| 供應商查詢索引 | 已完成 | `bc4f172` 在建表流程加入 `CREATE INDEX IF NOT EXISTS idx_turns_provider ON turns(provider)`。 | `src/main/historyStore.ts:43` |
| 共用資產路徑重構 | 已完成 | worktree 未提交差異抽出具名函式 `resolveSharedAssetRoot()`，並為對外的 `createPaths()` 補上註解。模型與動作根目錄的判斷結果不變；同檔另有資料遷移及日誌路徑的行為變更。 | `src/main/paths.ts` |
| 啟動設定與 dataDir | 已完成 | worktree 已實作、尚未提交。`app.yaml` v4 恰有四個必填欄位：數字 `schemaVersion: 4`、整數 `port`（1024–65535）、絕對路徑 `charactersPath` 與 `dataDir`。v4 拒絕未知鍵及舊 v2 鍵。 | `scripts/storage-layout.mjs` |
| 路徑覆寫與升級 | 已完成 | 移除 `VRM_PET_DATA_DIR`、`VRM_PET_SHARED_CHARACTERS`、`VRM_PET_BASELINE_DIR`；路徑只能透過 `--app-config=<絕對路徑>` 選擇其他設定檔來覆寫。讀到 v3 即原子升級為 v4；開發版若指向正式版預設資料目錄會被拒絕。 | `scripts/storage-layout.mjs` |
| 實例檔案與開發啟動 | 已完成 | PID 搬至 `<dataDir>/instances/pet-system.pid`，日誌搬至 `<dataDir>/instances/logs`。新增開發啟動腳本與設定測試。先前工作階段回報 typecheck 0 錯誤、`npm test` 10/10 通過，本次未重跑。 | `scripts/dev.mjs`、`scripts/test-app-config.mjs` |
| 啟用 pet_projects | 討論中 | 專案綁定應只 INSERT、永不 UPDATE，並修復首次匯入無條件清空。現行 `importLiveSettings()` 第 79 行依寵物與工作區 SELECT，第 84 行在儲存後執行無 WHERE 的 `DELETE FROM pet_projects`。須補測未匹配列保留、避免整表清空及交易回滾。 | `src/main/historyStore.ts`、`src/main/historyStore.test.ts` |
| 位置與鏡頭 | 討論中 | 將位置及鏡頭設定遷入 `characters.sqlite`，保存在對應角色的 `document` 中。 | `characters.sqlite` |
| PID 啟動規則 | 討論中 | 首次啟動沒有 PID 檔即放行；殘留的過期 PID 檔應清除並寫日誌，再繼續啟動。現行只有 `pet-system.pid`，內容只有 PID；啟動檢查遇到無檔或行程已消失便返回，不刪除過期檔，也不記錄清除日誌。 | `scripts/cleanup-dev.mjs`、`scripts/storage-layout.mjs` |
| 連接埠碰撞與舊行程 | 討論中 | YAML 已指定 port 且被占用時應直接報錯、不重試；未指定才遞增重試。終止舊行程必須寫日誌，且由預設開啟的 YAML 開關控制。PID 與 port 分存 `pet-system.pid`、`pet-system.port`。現行只有前者且只存 PID；Vite 設為 `strictPort: false`，即使 YAML 指定 port 也可順延。v4 強制填 port，沒有終止舊行程的開關，啟動檢查遇到活動 PID 會報錯。 | `electron.vite.config.ts:43`、`scripts/storage-layout.mjs` |
| Secrets | 討論中 | 提議使用獨立的 `secrets.yaml`，將實檔加入 `.gitignore`，並提供 `secrets.example.yaml`。API 金鑰另有系統鑰匙圈決策，兩者涵蓋的內容仍須釐清；實驗版從主程序環境取得金鑰。 | `secrets.yaml`、`.gitignore`、`secrets.example.yaml` |
| 停止支援舊版設定 | 討論中 | 刪除 v2、v3 讀寫邏輯，只保留 v4。現行讀取器仍辨識 v1 至 v4，接受舊版專用鍵，且會將 v3 原子寫回為 v4。 | `scripts/storage-layout.mjs` |
| instances 目錄用途 | 討論中 | 目標是只放行程資訊，不含日誌。現行 worktree 將日誌放在 `instances/logs`，同層也有 `Cache/` 與 `temp/`，仍須調整。 | `scripts/storage-layout.mjs:68` |
| 綁定資料表衝突 | 討論中 | 第 13 行指定 `history.sqlite.pet_projects`，第 21 行卻指定同一資料庫的 `live_settings.pets[].projects[].agent`。須先統一綁定與工具權限的儲存位置。 | `docs/design/design-api-mode.md:13`、第 21 行 |
| 切換 Agent 後的對話 | 討論中 | 種類切換處理器重設模型與力度，提交時仍讀取原 sessionId。疑似把舊 session 送給新 provider，待實機重現。 | `src/renderer/settings.ts` |
| 角色與專案資料歸屬 | 討論中 | 專案綁定存各自 `history.sqlite` 的 `pet_projects`，不寫進共用 `characters.sqlite`。個性、光影、物理晃動、`vrmPath`、`modelHash` 歸角色層，由開發版與正式版共用。現行首次匯入仍將綁定帶回即時設定。 | `src/main/historyStore.ts`、`docs/design/design-api-mode.md` |
| Agent 選擇與 Codex 環境 | 討論中 | 資料模型只存一個 `kind`，UI 分本地 CLI 與 API 兩區。實驗版已增加兩個 API 選項；分區仍待完成。啟動 Codex 前應從子行程環境移除 `OPENAI_*`；設計文件明列金鑰與端點兩鍵，保留主程序環境，並規劃可停用過濾。 | `src/renderer/settings.html`、`docs/design/design-api-mode.md:20` |
| API 對話與工具權限 | 討論中 | 完整訊息、工具呼叫與結果須存入 `history.sqlite` 新表並保留 30 天；現行完整對話僅存於執行中的 session。每個 API 工具應有獨立開關，預設關閉，隨「寵物＋專案」保存；停用立即生效，每次執行前重查，啟用從下一輪生效。實驗版已預設關閉工具。 | `src/main/agent/`、`src/main/historyStore.ts` |
| 沙盒與命令執行 | 討論中 | 同專案的寵物共用 Codex sandbox 設定 `<workspace>/.codex/config.toml`；各寵物分別設定權限。API 模式第一版不提供命令執行。 | `docs/design/design-api-mode.md` |
| API 金鑰與手機 | 討論中 | 金鑰按供應商在系統層全域管理，使用 Electron `safeStorage` 搭配作業系統鑰匙圈，不存設定檔或資料庫；現行實驗版讀取主程序環境。手機預設遠端連回 Mac 使用 CLI，只有 Mac 離線才直連 API，限用寵物工具。 | `docs/design/design-api-mode.md` |
| 暫存與快取清理 | 討論中 | 清理舊 `temp/` 中殘留的目錄；現行 `Cache/` 不在 30 天清理範圍內，是否納入仍待決定。 | `scripts/storage-layout.mjs` |
| Codex 模型分級 | 討論中 | L0 唯讀、不呼叫 Codex；L1 用小模型與 low；L2 用主力模型與 medium；L3 用最強模型與 high。失敗最多升級兩次，並記錄 token 用量。 | Codex 派送策略提案 |
| 螢幕錄製權限 | 討論中 | macOS 螢幕錄製授權流程仍待實機驗收。 | macOS 桌面端 |
| 跨實例角色同步 | 討論中 | 任一實例儲存共用角色後，另一個已喚醒實例應立即更新。現行另一個實例要等下次喚醒才重新載入。 | `src/main/characters.ts`、`docs/SYSTEM-INVENTORY.md` |

## 3. 分節細節

### 已完成

- **已推送的兩筆提交。** `git show --stat 1ae0694` 顯示 21 檔、增加 1,083 行、刪除 21 行，涵蓋兩個 provider、共用工具層、IPC、設定與氣泡介面、共用型別、四種語系及模擬測試。`bc4f172` 的差異只有 P0 設計文件與一條 SQL 索引。
- **未提交的路徑實作。** 預設角色資料庫仍以應用程式資料夾作為模型及動作的根目錄；自訂角色資料庫仍使用資料庫所在目錄。`paths.ts` 另外調整舊資料遷移條件，並透過 `app.setAppLogsPath(layout.logs)` 設置 Electron 日誌位置。
- **升級與測試範圍。** v3 升級以設定檔所在目錄作為 `dataDir`，先寫暫存檔再重新命名。`dev.mjs` 讓啟動檢查與 Electron 使用同一組設定參數；`test-app-config.mjs` 涵蓋參數覆寫、非法設定、升級及正式目錄保護。表中測試結果引自先前會話。

### 討論中未實作

- **綁定遷移。** 將 `live_settings` 的專案綁定遷至 `pet_projects`，保留寵物、工作區、provider、sessionId 與 agent，移除角色層的 `vrmPath`。`isCurrent` 是否與目前工作區設定重複仍待決定。首次匯入若已有即時設定會在第 76 行返回；真正進行匯入時，即使只有部分舊列匹配，第 84 行仍清空整表。
- **角色文件。** 位置與鏡頭要隨角色保存。P0 文件第 11 行將個性與外觀參數放在 `document.parameters`，模型路徑與雜湊只指明在 `document`；遷移時仍須對齊確切欄位。
- **啟動契約。** 須定義「未指定 port」如何與 v4 的必填規則並存，以及何時套用終止舊行程的開關。現行 `assertStopped()` 以訊號 0 檢查 PID 是否存活；探測本身不會終止行程。舊 PID 的偵測、一般 checkout 預設使用自己的 `runtime_data`，以及是否將 v3 升級從路徑解析拆出，也曾列為待決事項。

### 其他待辦

- **先對齊設計，再驗證切換行為。** 統一設計文件第 13、21 行的寫入位置。以已有 session 的寵物切換 provider，核對設定提交與下一輪實際使用的 sessionId。
- **補齊 12 月 4 日起的 API 決策。** API 區應顯示實際端點及計費提示。Codex 子行程過濾至少涵蓋 `OPENAI_API_KEY`、`OPENAI_BASE_URL`；每隻寵物的權限可選 `readonly`、`plan`、`ask`、`auto`。設定頁只顯示金鑰是否已設定。手機預設不存金鑰，切換模式開新對話，以 API 為主要模式的手機如何設定仍待決定。
- **清理與驗收。** 先前觀察到舊暫存目錄殘留 `images-*`、`perm-*` 及帶 socket 的 `tools-*`。尚待確認快取保留期與模型分級提案，並在 macOS 實機驗收螢幕錄製權限，以及兩個已喚醒實例間的角色更新。
