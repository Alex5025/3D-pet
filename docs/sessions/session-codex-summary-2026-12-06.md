# 3D-pet 程式變更與設計決議｜2026-12-04 至 2026-12-06

> 本文保留當時分支的設計與行號。現行工作樹使用 [live_settings 綁定](../design/design-api-mode.md) 與 [v3 啟動設定](../design/runtime-storage-spec.md)。

## 1. 概述

本次遷移工作位於分支 `pet-projects-migration`，worktree 為 `/Users/alex/PycharmProjects/3D-pet/worktrees/pet-projects-migration`，從 `bc4f172` 開出，HEAD 仍在該提交。主 checkout 位於 `/Users/alex/PycharmProjects/3D-pet`，分支為 `api-experiment`。本機遠端追蹤參照 `origin/api-experiment` 指向 `bc4f172`，其父提交依序為 `1ae0694`、`890dc57`，因此兩筆 12 月 4 日提交都已推送至 origin。

下表供接手遷移時核對哪些行為已有程式、哪些仍需實作。「已完成」涵蓋已推送提交與 worktree 已寫入的程式，交付位置另列於細節。行號預設指 worktree；預計修改的路徑是依現有程式責任定位。

## 2. 總比較表

| 項目 | 狀態 | 檔案路徑 | 細節描述 |
|---|---|---|---|
| OpenAI／Claude API 模式 | 已完成 | `src/main/agent/openaiApiProvider.ts`、`src/main/agent/claudeApiProvider.ts`、`src/main/agent/apiShared.ts` | `1ae0694` 加入兩個實驗 provider、共用串流與工具流程，並串接 IPC、設定頁和模擬測試。 |
| P0 角色與專案隔離 | 已完成 | `docs/design/design-api-mode.md:5–14` | `bc4f172` 將 API 與 CLI 同受約束的原則寫入設計文件。角色資料跨實例共用，工作區綁定與對話依實例隔離；表遷移仍待實作。 |
| 對話索引 | 已完成 | `src/main/historyStore.ts:43` | `bc4f172` 新增 `CREATE INDEX IF NOT EXISTS idx_turns_provider ON turns(provider)`。 |
| 共用資產根目錄重構 | 已完成 | `src/main/paths.ts:17–34` | 僅見於未提交差異。抽出具名函式並補上對外函式註解；同一角色資料庫路徑仍算出相同資產根目錄。第 86–93 行另有啟動行為變動。 |
| v4 啟動設定與路徑來源 | 已完成 | `scripts/storage-layout.mjs:27–68`、`src/main/settingsStore.ts:62–95`、`src/main/paths.ts:86–93` | 未提交。磁碟 v4 欄位為 schemaVersion、port、charactersPath、dataDir。移除三個舊路徑環境變數的執行期用途。 |
| v3 原子升級 | 已完成 | `scripts/storage-layout.mjs:50–65`、`src/main/runtimeStorage.ts:7–8` | 未提交。首次求取佈局即可將 v3 改寫為 v4；主程序快取算出的佈局。 |
| 日誌與 PID 搬遷 | 已完成 | `scripts/storage-layout.mjs:66–68`、`src/main/paths.ts:59–61,93` | 未提交。PID 在 `<dataDir>/instances/pet-system.pid`，日誌在 `<dataDir>/instances/logs/`。 |
| 開發連接埠與碰撞現況 | 已完成 | `scripts/instance-config.mjs:14–21`、`electron.vite.config.ts:43`、`src/main/windows.ts:133–134` | 開發引導預設 5173，Vite 可順延。未提交變更改用共用設定讀取器；5173 與 strictPort: false 在基準提交已存在。「正式版預設 5174」未獲執行碼支持。 |
| 開發入口與 v4 測試 | 已完成 | `scripts/dev.mjs:4–15`、`scripts/test-app-config.mjs:9–52`、`package.json` | 兩支腳本皆未追蹤。前者統一清理與啟動參數，後者涵蓋路徑隔離、設定驗證、升級與舊變數停用。 |
| 專案綁定與匯入修復 | 已定案未實作 | `src/main/historyStore.ts:47–52,73–88`、`src/main/settingsStore.ts`、`src/main/historyStore.test.ts` | 啟用 pet_projects、移除 vrmPath，綁定只 INSERT、不 UPDATE，修復整表 DELETE。使用者指出第 79、84 行；兩份 checkout 均為 79 行 SELECT、84 行無 WHERE 的 DELETE，執行受第 76 行條件控制。 |
| 角色位置與鏡頭 | 已定案未實作 | `src/shared/projects.ts`、`src/shared/character.ts`、`src/main/characters.ts:100`、`src/main/settingsStore.ts:223`、`src/main/characterStore.ts` | 將 x、y、z、rotY、camZ 移入 characters.sqlite 的角色 document。目前存為 LocalPet.state，角色參數白名單尚無這些欄位。 |
| PID 啟動判定 | 已定案未實作 | `scripts/storage-layout.mjs:75–80`、`scripts/cleanup-dev.mjs:5`、`scripts/start-pet-system.sh:20–28`、`src/main/paths.ts:59–61` | 採嚴格失敗規則，首次無檔放行，殘檔清除並記錄後放行。目前空缺、無效數字或已退出的 PID 可放行，檢查函式未刪殘檔或寫日誌。 |
| port 碰撞與雙檔 | 已定案未實作 | `scripts/instance-config.mjs`、`electron.vite.config.ts:43`、`scripts/storage-layout.mjs:31–38,66–68`、`scripts/cleanup-dev.mjs`、`src/main/paths.ts`、`src/main/settingsStore.ts` | YAML 指定 port 被占用就報錯；未指定才遞增重試；終止舊行程必須寫日誌，並受預設開啟的 YAML 開關控制。現有 v4 必填 port、無此開關，只有 pet-system.pid，尚無 pet-system.port。 |
| 獨立密鑰設定 | 已定案未實作 | `secrets.yaml`、`secrets.example.yaml`、`.gitignore`、`src/main/agent/openaiApiProvider.ts:17`、`src/main/agent/claudeApiProvider.ts:22` | 獨立保存密鑰，忽略實際檔並提供範例。目前兩個設定載入器預設讀主程序環境變數。 |
| 啟動設定只保留 v4 | 已定案未實作 | `scripts/storage-layout.mjs:27–40,59–65`、`scripts/instance-config.mjs:16`、`src/main/settingsStore.ts:75–96`、`scripts/test-app-config.mjs` | 定案刪除 v2/v3 讀寫。現行讀取器接受 v1 至 v4，開發引導可寫 v1，設定儲存層仍辨識舊版。 |
| instances 只放行程資訊 | 已定案未實作 | `scripts/storage-layout.mjs:66–68,83–85`、`scripts/run-logged.mjs:7–13`、`scripts/restart-pet-system.sh`、`src/main/runtimeStorage.ts:26`、`src/main/paths.ts:93` | 日誌須移出 instances。目前該處除 PID 外，還配置 logs、Cache 與 temp。新日誌目的地尚未指定。 |

## 3. 細節

### 已完成的程式變更

兩筆提交均在 12 月 4 日（UTC）。`1ae0694` 接上 OpenAI Chat Completions 與 Anthropic Messages，加入 provider 註冊、工具寫檔授權、四語文案與串流模擬測試。`bc4f172` 僅變更設計文件和索引；其中以舊環境變數描述專案隔離的文字，已由 worktree 改成依啟動設定選擇資料目錄。

worktree 的 `resolveSharedAssetRoot()` 保留原判斷：預設角色資料庫對應產品資料夾，自訂資料庫對應其父目錄。另在 `configureDataPaths()` 限縮舊資料準備條件為未打包、連結 worktree 且無明確設定覆寫，並將 Electron 日誌導向新位置。舊版佈局為 `<base>/3D-pet/instances`，新版為 `<dataDir>/instances`，兩版的 PID 檔名相同。

v4 的兩個路徑必須是絕對路徑，port 必須是 1024–65535 的整數。開發預設從 checkout 的 `runtime_data/app.yaml` 讀取，打包版從產品資料夾的 `runtime-data/app.yaml` 讀取，可用 `--app-config=<絕對路徑>` 覆寫。v3 缺少 dataDir 時，`storageLayout()` 取設定檔的父目錄，在同目錄排他建立暫存檔，再以 rename 發布並清理暫存檔。因此只求取路徑也可能寫入磁碟。設定層另有 v3 升級分支；記憶體完整快照仍以版本 2 表示。

`VRM_PET_DATA_DIR`、`VRM_PET_SHARED_CHARACTERS`、`VRM_PET_BASELINE_DIR` 已退出執行期路徑選擇。名稱仍出現在回歸測試中，歷史開發紀錄亦保留舊用法。`scripts/dev.mjs` 將清理與 electron-vite 啟動放在同一入口，並傳遞設定覆寫及終止訊號。`scripts/test-app-config.mjs` 也檢查舊變數無效、未知欄位、相對路徑與指向正式資料目錄的連結。

**驗證紀錄**　先前工作階段回報 typecheck 0 錯誤、`npm test` 10/10 通過（主 checkout 的 `session-summary-2026-12-06.md:70`）。本次只核對 Git 與原始碼，未重跑測試或型別檢查。

### 已定案未實作的設計與現況差異

| 核對點 | 原始碼現況與實作缺口 |
|---|---|
| 綁定表與實際資料列 | 兩份 checkout 的 `src/main/historyStore.ts:47–51` 皆定義 petId、workspace、vrmPath、isCurrent、provider、sessionId、agent，主鍵為 (petId, workspace)。第 87–88 行仍從 live_settings JSON 讀綁定。搜尋現行程式未見對該表的業務 INSERT 或 UPDATE；測試以 INSERT 建立舊列（主 checkout 的 `src/main/historyStore.test.ts:29`、worktree 第 30 行）。兩處 checkout 的預設 runtime_data 下皆無 history.sqlite，未存取外部執行資料，實際資料列數未知。既有主鍵會拒絕重複鍵，僅 INSERT 的設計仍需處理同一綁定再次寫入的語意。 |
| 匯入交易 | `src/main/historyStore.ts:73–85` 在立即交易中先查 live_settings，已有資料就返回。首次匯入依 petId 與 workspace 查 agent，驗證並儲存成功後才刪表內所有列，連未匹配的列也會刪掉。定案要修的是成功匯入後的整表清空。 |
| 共用角色狀態 | `src/shared/character.ts:4–20` 定義角色 document 與參數白名單。`src/main/characters.ts:100` 仍把 state 寫入本機寵物快照；遷移需一併調整舊值匯入與後續讀寫。 |
| 哪些 port 是預設值 | 開發引導寫 5173，`src/main/settingsStore.ts:57,244` 的初值與回退值也是 5173。「正式版預設 5174」見於先前摘要；`docs/SYSTEM-INVENTORY.md:211,231` 將 5174 用作設定範例。打包版桌面視窗直接 loadFile；未找到正式版啟動時自動選 5174 的分支。`electron.vite.config.ts:43` 只在 serve 配置 strictPort: false，即使 port 來自 YAML，Vite 也可順延，未另存實際 port。 |
| PID 與終止舊行程 | 開發入口的 assertStopped 會對存活 PID 或非 ESRCH 探測錯誤拋錯；獨立 shell 啟動器遇到存活 PID 則提示後以 0 退出。Electron 單例鎖失敗也以 0 退出（`src/main/index.ts:29`），ready 後直接寫 PID（第 257–258 行）。`scripts/restart-pet-system.sh:15–36` 的明確重啟會記錄缺檔、無效 PID 和終止訊號；此流程與啟動時依 YAML 開關處理碰撞不同。 |
| 舊版與目錄清理 | v3 原子升級是目前已寫入的相容行為；只接受 v4 是下一階段決議。instances 限於行程資訊時，除 main、launcher、restart 日誌外，也須處理 Cache 和 temp 的配置。 |

### 逐檔變更統計

以下以 Git numstat 列出新增與刪除行數；提交各與其父提交相比。worktree 與 bc4f172 比較，未追蹤檔另按完整檔案行數補計。

#### 1ae0694　功能：新增 OpenAI／Claude API 模式 provider 與設計文件（實驗）

Git `--stat`：`21 files changed, 1083 insertions(+), 21 deletions(-)`。

| 檔案路徑 | 新增（+） | 刪除（−） |
|---|---:|---:|
| `docs/design/design-api-mode.md` | 33 | 0 |
| `package.json` | 1 | 0 |
| `scripts/test-api-providers.mjs` | 257 | 0 |
| `src/main/agent/apiShared.ts` | 430 | 0 |
| `src/main/agent/claudeApiProvider.ts` | 157 | 0 |
| `src/main/agent/openaiApiProvider.ts` | 119 | 0 |
| `src/main/agent/providers.ts` | 6 | 2 |
| `src/main/agent/selftest.ts` | 8 | 4 |
| `src/main/characterStore.test.ts` | 2 | 1 |
| `src/main/ipc/settings.ts` | 2 | 1 |
| `src/main/petIpc.ts` | 2 | 1 |
| `src/main/settingsStore.ts` | 2 | 1 |
| `src/renderer/main.ts` | 3 | 2 |
| `src/renderer/settings.html` | 2 | 0 |
| `src/renderer/settings.ts` | 2 | 1 |
| `src/renderer/speechBubble.ts` | 5 | 7 |
| `src/shared/agentEvents.ts` | 12 | 1 |
| `src/shared/i18n/en.ts` | 10 | 0 |
| `src/shared/i18n/ja.ts` | 10 | 0 |
| `src/shared/i18n/ko.ts` | 10 | 0 |
| `src/shared/i18n/zh-Hant.ts` | 10 | 0 |
| **合計（21 檔）** | **1083** | **21** |

#### bc4f172　文件：API 模式隔離原則與 turns provider 索引（實驗）

Git `--stat`：`2 files changed, 12 insertions(+)`。

| 檔案路徑 | 新增（+） | 刪除（−） |
|---|---:|---:|
| `docs/design/design-api-mode.md` | 11 | 0 |
| `src/main/historyStore.ts` | 1 | 0 |
| **合計（2 檔）** | **12** | **0** |

#### worktree 未提交差異（相對 bc4f172）

Git `--stat`：`37 files changed, 268 insertions(+), 229 deletions(-)`。另有 2 個未追蹤新檔，已併入表末合計。

| 檔案路徑 | 新增（+） | 刪除（−） |
|---|---:|---:|
| `README.en.md` | 8 | 10 |
| `README.ja.md` | 7 | 9 |
| `README.md` | 8 | 10 |
| `docs/design/design-api-mode.md` | 1 | 1 |
| `docs/DEVLOG.md` | 4 | 0 |
| `docs/SYSTEM-INVENTORY.md` | 10 | 11 |
| `package.json` | 1 | 2 |
| `runtime_data/README.md` | 4 | 2 |
| `scripts/cleanup-dev.mjs` | 4 | 52 |
| `scripts/data-dir.mjs` | 1 | 1 |
| `scripts/instance-config.mjs` | 10 | 22 |
| `scripts/restart-dev.mjs` | 1 | 1 |
| `scripts/restart-pet-system.sh` | 3 | 3 |
| `scripts/run-logged.mjs` | 1 | 1 |
| `scripts/start-pet-system.sh` | 4 | 4 |
| `scripts/storage-layout.d.mts` | 4 | 2 |
| `scripts/storage-layout.mjs` | 63 | 25 |
| `scripts/test-api-providers.mjs` | 2 | 1 |
| `scripts/test-cli-environment.mjs` | 3 | 2 |
| `scripts/test-main-modules.mjs` | 22 | 3 |
| `scripts/test-pet-screen-tool.mjs` | 1 | 1 |
| `scripts/test-screen-capture.mjs` | 1 | 1 |
| `scripts/test-screen-preview.mjs` | 1 | 1 |
| `scripts/test-storage.mjs` | 9 | 13 |
| `scripts/verify-storage-startup.mjs` | 12 | 11 |
| `src/main/characterStore.test.ts` | 14 | 4 |
| `src/main/characters.ts` | 6 | 4 |
| `src/main/chatStorage.test.ts` | 4 | 2 |
| `src/main/historyStore.test.ts` | 3 | 2 |
| `src/main/index.ts` | 4 | 0 |
| `src/main/lifecycle.ts` | 1 | 1 |
| `src/main/paths.ts` | 15 | 7 |
| `src/main/runtimeStorage.ts` | 2 | 1 |
| `src/main/settingsStore.ts` | 25 | 16 |
| `wiki/Getting-Started-en.md` | 3 | 1 |
| `wiki/Getting-Started-ja.md` | 3 | 1 |
| `wiki/Getting-Started-zh-Hant.md` | 3 | 1 |
| `scripts/dev.mjs`（未追蹤） | 15 | 0 |
| `scripts/test-app-config.mjs`（未追蹤） | 52 | 0 |
| **合計（39 檔）** | **335** | **229** |
