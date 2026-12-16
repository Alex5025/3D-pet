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
| **新增／刪除寵物，或設定存檔且角色資料有異動**（`characters.hasChanges === true`） | **必須使用** | 透過 `saveLiveSettings()` 將 `characters.sqlite` 與 `history.sqlite`（`live_settings`）包在同一筆跨庫交易中原子提交，防止當機造成單邊殘留。 |
| **平常對話寫入（`saveTurn`）、開新對話、清理紀錄** | **不得使用** | 只單獨寫入 `history.sqlite`，角色參數直接由記憶體 `Map` 快取讀取。 |
| **僅修改專案層設定（工作區、Agent 綁定、介面設定）** | **不得使用** | 未更動角色本體（`hasChanges === false`），直接單寫 `history.sqlite`，不觸發 `ATTACH`。 |

- **Journal 模式紅線**：因為跨庫 `ATTACH` 交易僅在 `journal_mode = DELETE` + `synchronous = FULL` 下保證跨檔原子恢復，**兩份資料庫皆不可隨意改為 `WAL` 模式**。

### Schema 版本升級與相容性紅線
由於正式版程式碼會檢查 `PRAGMA user_version`，遇到不支援的版本會直接拒絕開啟，因此開發時必須遵守以下規則：
1. **禁止實驗分支直連正式共用庫升級 Schema**：凡涉及修改 `characters.sqlite` 表結構、欄位格式或提高 `user_version` 的開發工作，必須先複製一份資料庫到獨立開發目錄測試，不可直接升級正式共用庫。
2. **升級前強制自動備份**：正式發布包含資料庫結構升級的版本時，遷移流程必須在變更前自動備份原檔（比照既有 `.pre-sqlite.bak` 模式），確保出錯時可完整還原。
3. **明確版本檢查**：維持 `user_version` 檢查與防呆，嚴禁舊版或不相容版本在未識別結構的情況下強行覆寫共用庫。

---

## 3. 開發版與正式版並存與 `history.sqlite` 切換策略（已定案）

系統支援**開發版與正式版同時啟動**，三類資料採明確分級：

| 資料分類 | 共用／隔離規則 | 說明 |
|---|---|---|
| **角色資料庫（`characters.sqlite`）** | **一律共用** | 兩邊讀寫同一份，啟動時載入記憶體 `Map` 快取；Schema 升級時仍須遵守第 2 節紅線。 |
| **歷史與即時設定庫（`history.sqlite`）** | **可選共用／隔離** | 開發版預設使用專案層獨立的 `history.sqlite`；需要真實歷史資料測試時，可透過 `app.yaml` 開關指向正式版 `history.sqlite`（接受測試資料寫入；依賴 `busy_timeout = 5000` 排隊寫入，Schema 升級分支仍禁止直連正式庫）。 |
| **實例運行環境（`port`、`pid`、`logs`、`Cache`、`temp` 等）** | **一律分開** | 正式版與開發版（及不同 worktree）絕不共用，確保雙開時不搶 port、不互砍 PID、不鎖死 Chromium `userData`。 |

---

## 4. Runtime Root 完整目錄與參考資料分層（已定案）

所有執行期參考資料與運行環境統一歸納於系統資料目錄下，清楚區分 **`shared/`（共用）**、**`runtime-data/`（正式版實例）** 與 **`development-data/`（開發版實例）**，不額外多包 `isolated/` 層級：

```text
~/Library/Application Support/VRM Pet/   # （Windows 為 %APPDATA%\VRM Pet\）
├── shared/                              # 【共用層】所有版本固定共用（路徑由程式固定推導，不需寫進 app.yaml）
│   ├── characters.sqlite                # 角色本體（名稱、個性、光影、物理、vrmPath）
│   ├── models/                          # VRM 角色模型原檔
│   └── motions/                         # VRMA 動作原檔
│
├── runtime-data/                        # 【正式版實例】安裝版專屬
│   ├── app.yaml                         # 正式版啟動設定（port）
│   ├── history.sqlite                   # 正式版對話紀錄與即時設定
│   └── instances/                       # 正式版運行環境（永遠隔離：pid / logs / Cache / temp）
│
└── development-data/                    # 【開發版實例】開發與測試使用（各 worktree 可各自獨立）
    ├── app.yaml                         # 開發版啟動設定（獨立 port、選填 historyPath 切換開關）
    ├── history.sqlite                   # 開發版獨立對話歷史（預設使用這份）
    └── instances/                       # 開發版運行環境（永遠隔離：pid / logs / Cache / temp）
```

### `app.yaml` 欄位設計與標準範例
- `charactersPath` 指向所有版本共用的 `shared/characters.sqlite`（固定寫入設定檔，維持單一共享來源）。
- `devMode` 控制啟動模式；僅當 `devMode: true` 時讀取 `historyPath`，用來決定開發版要使用隔離的 `development-data/history.sqlite`，或切換直連正式版 `runtime-data/history.sqlite`。
- `port` 與 `dataDir`（對應 `instances/` 內的 `pid`、`logs`、`Cache`、`temp`）每個實例皆各自獨立。

```yaml
schemaVersion: 4
port: 5173
charactersPath: /Users/<user>/Library/Application Support/VRM Pet/shared/characters.sqlite
dataDir: /Users/<user>/Library/Application Support/VRM Pet/development-data
devMode: true
historyPath: /Users/<user>/Library/Application Support/VRM Pet/development-data/history.sqlite
```

- 註：現行舊版程式碼預設將 `characters.sqlite` 置於 `runtime-data/characters.sqlite` 且尚未加入 `devMode`／`historyPath`；後續重構時再依此規範遷移實作。

---

## 5. 後續待定案項目（最後一項）

- [ ] **第 5 項**：啟動設定優先權單一來源定義（`app.yaml` vs. `--app-config` vs. 環境變數 `VRM_PET_DATA_DIR`）
