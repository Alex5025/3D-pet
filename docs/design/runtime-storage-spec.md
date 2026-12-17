# 執行期資料與跨平台儲存規範

> 本文件供開發者查閱，記錄 VRM Pet 在 **macOS／Windows** 以及 **安裝版／開發版** 下的資料路徑規範、作業系統限制與架構決策。

---

## 1. 安裝版資料路徑與作業系統權限限制（已定案）

### 嚴格禁止寫入應用程式安裝目錄
安裝後的執行期資料（SQLite 資料庫、設定檔、日誌、快取）**禁止**寫入應用程式安裝目錄：

| 平台 | 禁止寫入位置 | 原因與風險 |
|---|---|---|
| **macOS** | `/Applications/VRM Pet.app/...` | 寫入 App Bundle 會破壞程式碼簽章（Code Signature），且每次拖曳新 `.dmg` 覆蓋更新時，所有使用者資料會被直接清空。 |
| **Windows** | `C:\Program Files\...`、`C:\Program Files (x86)\...` | 預設需要系統管理員（UAC）權限；一般使用者執行會報 `EACCES` 寫入失敗，或被 Windows VirtualStore 隱性重定向至非預期目錄。 |

### 正確的安裝版資料路徑
一律透過 Electron 的 `app.getPath('appData')`（以及啟動腳本的 `process.platform` 判斷）取得作業系統標準使用者資料目錄：

| 平台 | 安裝版資料根目錄 | 執行期資料目錄（`runtime-data`） |
|---|---|---|
| **macOS** | `~/Library/Application Support/VRM Pet/` | `~/Library/Application Support/VRM Pet/runtime-data/` |
| **Windows** | `%APPDATA%\VRM Pet\`（`C:\Users\<使用者>\AppData\Roaming\VRM Pet\`） | `%APPDATA%\VRM Pet\runtime-data\` |

- 對應程式碼：[src/main/paths.ts](../../src/main/paths.ts)（`app.getPath('appData')`）、[scripts/storage-layout.mjs](../../scripts/storage-layout.mjs)（`productionDataDir`）。
- macOS 與 Windows 各自打包發行，路徑由執行當下的作業系統 API 解析，不會發生跨平台路徑混寫。

---

## 2. 共用 `characters.sqlite` 的並發與 Schema 升級相容性（已定案）

### 使用假設與底層保護
- **使用模式**：開發版與正式版原則上**不同時啟動**，因此一般不會發生雙實例並發衝突或畫面即時同步問題。
- **既有底層防護**（[src/main/characterStore.ts](../../src/main/characterStore.ts)、[src/main/historyStore.ts](../../src/main/historyStore.ts)）：
  - 主程序為單線程 JS，單一實例內無多執行緒競爭；角色資料於啟動／喚醒時載入記憶體 `Map` 快取，平常對話僅讀取快取並只寫入 `history.sqlite`（`turns`），不觸碰 `characters.sqlite`。
  - 若偶爾意外同時開啟兩個實例，底層已有 `PRAGMA busy_timeout = 5000`、`.immediate()` 交易與欄位級三方合併（`mergeChanges`）防止檔案鎖死或靜默互蓋。

### `ATTACH` 跨庫交易使用界線與 Journal 模式規範
為了兼顧資料一致性與效能，明確區分何時使用 `ATTACH`：

| 情境 | 是否使用 `ATTACH` | 說明 |
|---|---|---|
| **新增角色並建立綁定，或設定存檔且角色資料有異動**（`characters.hasChanges === true`） | **必須使用** | 透過 `saveLiveSettings()` 將 `characters.sqlite` 與 `history.sqlite`（`live_settings`）包在同一筆跨庫交易中原子提交，防止當機造成單邊殘留。 |
| **平常對話寫入（`saveTurn`）、開新對話、清理紀錄** | **不得使用** | 只單獨寫入 `history.sqlite`，角色參數直接由記憶體 `Map` 快取讀取。 |
| **僅修改專案層設定（工作區、移除本實例寵物、Agent 綁定、介面設定）** | **不得使用** | 未更動角色本體（`hasChanges === false`），直接單寫 `history.sqlite`，不觸發 `ATTACH`。 |

- **Journal 模式紅線**：因為跨庫 `ATTACH` 交易僅在 `journal_mode = DELETE` + `synchronous = FULL` 下保證跨檔原子恢復，**兩份資料庫皆不可隨意改為 `WAL` 模式**。

### Schema 版本升級與相容性紅線
由於正式版程式碼會檢查 `PRAGMA user_version`，遇到不支援的版本會直接拒絕開啟，因此開發時必須遵守以下規則：
1. **禁止實驗分支直連正式共用庫升級 Schema**：凡涉及修改 `characters.sqlite` 表結構、欄位格式或提高 `user_version` 的開發工作，必須先複製一份資料庫到獨立開發目錄測試，不可直接升級正式共用庫。
2. **升級前強制自動備份**：正式發布包含資料庫結構升級的版本時，遷移流程必須在變更前自動備份原檔（比照既有 `.pre-sqlite.bak` 模式），確保出錯時可完整還原。
3. **明確版本檢查**：維持 `user_version` 檢查與防呆，嚴禁舊版或不相容版本在未識別結構的情況下強行覆寫共用庫。

---

## 3. 開發版與正式版隔離

共用角色資料庫由 `charactersPath` 指定。對話、工作區綁定、即時設定、執行期檔案與連接埠由各實例獨立管理。開發版禁止將設定、資料目錄或歷史庫指向正式版產品資料目錄。不同 worktree 各用一份設定與資料目錄。

移除寵物只解除本實例的綁定，保留共用角色、模型和工作區。對話從原始時間起保留 30 天，重新加入不自動回填，不另建 `.trash`。

若對話終態寫入失敗，先以檔案權限 `0600` 在實例的 `history.sqlite.pending/` 暫存待寫內容。重啟時先回填再標記中斷，逾期仍按原始時間清理。檔案含對話原文，未另外加密。備份或搬移時與主庫一起處理。

## 4. 啟動設定與資料位置

1. 開發版預設使用 `<worktree>/runtime_data/app.yaml`。如有 `VRM_PET_DATA_DIR`，以該根目錄下的 `runtime_data/app.yaml` 為準。安裝版預設使用第 1 節的 `runtime-data/app.yaml`。
2. `npm run dev -- --app-config=/absolute/app.yaml` 優先指定現有設定檔，必須提供絕對路徑。開發腳本以 `VRM_PET_APP_CONFIG` 傳遞設定位置，優先於預設根目錄。
3. 第三版 `app.yaml` 保存 `schemaVersion: 3`、`port`、`charactersPath` 與選填的絕對路徑 `dataDir`。未指定 `dataDir` 時，`history.sqlite` 位於設定檔旁。指定後，歷史庫和實例目錄改在 `dataDir` 下，啟動設定檔位置不變。
4. 預設實例檔案在根目錄的 `3D-pet/instances/`。指定設定檔或 `dataDir` 時，改用歷史庫旁的 `instances/` 保存日誌、PID、快取及暫存檔。實際解析流程見 [storage-layout.mjs](../../scripts/storage-layout.mjs)。
