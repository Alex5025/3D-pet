# 儲存庫貢獻指南

> 本檔為本專案所有 AI 代理與開發者的**單一事實來源（Single Source of Truth）**。其他工具專屬入口檔（如 `CLAUDE.md`）僅作簡短指標，規範一律以此處為準。

## 專案概要

本專案是以 Electron、TypeScript、Three.js 與 `@pixiv/three-vrm` 製作的跨平台（macOS／Windows）VRM 桌面寵物，包含 3D 疊層渲染、對話與多 Agent Bridge、角色與設定管理（SQLite）、多視窗介面（設定、中控面板、桌寵小屋）與多語系支援。

[文件導覽](docs/README.md)與[決策索引](docs/design/adr/README.md)。完整架構盤點見 [docs/SYSTEM-INVENTORY.md](docs/SYSTEM-INVENTORY.md)；API 模式與資料分層設計見 [docs/design/design-api-mode.md](docs/design/design-api-mode.md)；架構決策只更新 ADR。[開發日誌](docs/DEVLOG.md)已原址封存，僅供歷史追溯。

## 專案目錄結構與檔案放置規範

### 根目錄白名單
根目錄僅保留標準專案入口與設定檔（`README*.md`、`AGENTS.md`、`CLAUDE.md`、`LICENSE`、`package.json`、`tsconfig.json`、`electron.vite.config.ts`、`.gitignore` 等）。**禁止**將待辦清單、AI 交接摘要、個人大型壓縮檔或離線工具散落於根目錄。

### 標準目錄樹與版控邊界

```text
3D-pet/
├── src/                        # [進版控] 應用程式原始碼
│   ├── main/                   # 主程序（視窗、系統匣、IPC、SQLite 儲存、agent/、ipc/）
│   ├── preload/                # contextBridge 安全邊界
│   ├── renderer/               # 共用渲染邏輯（viewer.ts）、各視窗 UI 與 *test.html 測試頁
│   └── shared/                 # 主程序與渲染程序共用型別、常數與多語系（i18n/）
├── scripts/                    # [進版控] 開發啟動、測試、CI 檢查（i18n/secrets）與打包歸檔腳本
├── tools/                      # [進版控] 不參與主程式建置的離線資產處理工具（見 tools/README.md）
│   ├── extract-yourmom/        # Unity 遊戲模型／動作抽取工具（.venv 與產出資產忽略）
│   └── vrm-convert/            # Blender／MMD／VRM 轉檔與後製腳本
├── docs/                       # [進版控] 內部開發文件
│   ├── design/                 # 設計定案與原型稿（新增設計文件統一放此目錄）
│   ├── sessions/               # 跨 AI／跨工作階段交接摘要
│   ├── todos/                  # 持續追蹤中的待辦清單
│   ├── learning/               # 待學習技術主題與研究筆記
│   ├── archive/                # 已結案的舊文件歸檔
│   ├── DEVLOG.md               # 已封存的實作與除錯歷程
│   ├── SYSTEM-INVENTORY.md     # 系統模組盤點
│   └── EXTRACT-GUIDE.md        # Unity 資產抽取教學
├── wiki/                       # [進版控] GitHub Wiki 對外使用說明（多語系）
├── build/                      # [進版控] 打包用應用程式圖示與資源
├── models/                     # [僅範例進版控] 僅追蹤 AvatarSample_A.vrm，其餘模型忽略
├── runtime_data/               # [僅 README 進版控] 開發期本地資料預設入口（內容全忽略）
│   └── README.md               # 本地資料說明
├── archives/                   # [不進版控，僅 .gitkeep 進版控] 個人大型壓縮檔與分卷備份
│   └── assets/
│       └── vrm/                # VRM 角色完整壓縮包（.gitkeep 保留結構）
│           └── parts/          # 分卷備份與還原說明（.gitkeep 保留結構）
├── out/                        # [不進版控] electron-vite 編譯中繼產物，勿手動修改
├── release/                    # [不進版控] electron-builder 發行安裝包（按 <版本>/<平台> 存放）
├── tmp/                        # [不進版控] 連至 /tmp/3D-pet/，AI 中間檔放 cache-for-ai/
├── worktrees/                  # [不進版控] 本機 Git worktree 工作目錄
└── node_modules/               # [不進版控] npm 相依套件，勿手動修改
```

## 開發狀態與安裝狀態：執行期資料隔離規範

本專案同時存在**開發狀態**與**安裝（正式）狀態**，執行期資料嚴格區分為兩層，皆**不進 Git 版控**：

1. **共用層（開發版與安裝版共用）**
   - `characters.sqlite`：角色身分、個性、光影、物理特效參數與模型路徑（`vrmPath`、`modelHash`）。
   - 兩邊讀寫同一份，確保角色外觀與參數一致；**禁止**將工作區綁定或開發期專案狀態寫入 `characters.sqlite`。
   - **Schema 升級相容性紅線**：現行程式透過 `PRAGMA user_version` 檢查版本（不支援的版本會拒絕開啟）。開發分支若要修改 `characters.sqlite` 表結構或升級 `user_version`，**禁止直接連線並升級正式共用庫**；必須先備份舊檔或複製至獨立測試庫驗證，並實作向後相容／遷移與自動備份機制，避免讓正式版無法開啟。
   - 預設操作習慣為開發版與正式版不同時啟動；底層仍保留 `busy_timeout = 5000` 與三方合併機制作為雙實例意外同時寫入的安全網。
   - **SQLite `ATTACH` 與 Journal 模式規則**：
     - **需使用 `ATTACH` 的情境**：僅當單次操作必須**同時異動 `characters.sqlite`（角色本體）與 `history.sqlite`（`live_settings`）**且要求原子一致時（例如新增角色並建立綁定，或設定存檔且 `characters.hasChanges === true`），才由 `saveLiveSettings()` 透過 `ATTACH` 打包成單一跨庫交易提交。
     - **不可使用 `ATTACH` 的情境**：平常對話寫入（`saveTurn`）、清理紀錄、移除本實例的寵物綁定、或只改專案層設定（未更動角色本體）時，一律只單獨操作 `history.sqlite`；只讀角色參數時從記憶體 `Map` 快取讀取。
     - **禁止改為 WAL**：因上述 `ATTACH` 跨庫交易依賴 SQLite 的 `journal_mode = DELETE` + `synchronous = FULL` 保證原子恢復，不可隨意將 `journal_mode` 改為 `WAL`。
2. **隔離層（開發版與安裝版嚴格分開，各 worktree 獨立）**
   - 包含 `app.yaml`（啟動設定，含 `port`、`charactersPath`、`dataDir`）、`history.sqlite`（對話紀錄與專案層即時設定）以及 `instances/`（`logs`、`pid`、`Cache`、`temp`）。
   - **安裝版路徑**：macOS 為 `~/Library/Application Support/VRM Pet/runtime-data/`；Windows 為 `%APPDATA%\VRM Pet\runtime-data\`。
   - **開發版路徑**：預設讀取工作樹內的 `runtime_data/app.yaml`（v3），或透過 `app.yaml` 的 `dataDir`（以及 `--app-config`）指向獨立於 Repo 之外的開發資料目錄；開發版**禁止**指向正式版資料目錄。
   - 專案內只追蹤 `runtime_data/README.md`，所有 `.yaml`、`.sqlite`、`-journal`、`.bak` 與暫存檔一律由 `.gitignore` 忽略。

## 最高原則與平台實證知識（勿改回去）

### 渲染原則
- `src/renderer/viewer.ts` 的載入器、相機／燈光、渲染迴圈、動畫與 `deepDispose` **必須對照 `pixiv/three-vrm` 官方範例**（`examples/basic.html` 與 `examples/dnd.html`），不自創架構。
- 桌面疊層（`main.ts`）與瀏覽器測試頁（`vrmtest.html`）共用同一份 `viewer.ts`，修改渲染邏輯只改 `viewer.ts`。

### 平台實證知識（踩坑結論，重構時不可改回）
- **macOS click-through 命中偵測**：click-through 視窗收不到被動 `mousemove`，必須由主程序每 30ms 輪詢 `screen.getCursorScreenPoint()` 推給 renderer 做 raycast。
- **背景 App 開啟對話框**：dock 隱藏時開啟系統 dialog 會被壓在視窗底下，開啟前必須先呼叫 `app.focus({ steal: true })`。
- **疊層視窗除錯**：疊層視窗無法開啟 DevTools，renderer 的 console 需經 `console-message` 轉發至終端機。
- **VRM 載入路徑**：VRM 檔經 IPC 傳遞 buffer（主程序讀取後傳送），renderer 走官方 `loader.parse`，不依賴檔案路徑。
- **背景啟動與 SIGHUP**：在 IDE／終端機跑 `npm run dev` 會隨終端機關閉收到 SIGHUP 而結束（不會觸發 `before-quit`）；日常獨立啟動應使用 `npm run start`。
- **疊層視窗拖曳**：疊層視窗呼叫 `setPointerCapture` 會靜默失敗，所有拖曳互動（寵物拖曳、氣泡寬度調整）的 `pointermove` / `pointerup` 必須掛在 `window` 上。
- **多寵記憶體量測**：使用 `perftest.html?pets=N`（掛 `window.__perftest`）搭配主程序 `app.getAppMetrics()` 讀取真實 GPU／Renderer 記憶體，不可只看 `renderer.info`。
- **打包資源注意**：`better-sqlite3` 需維持 `asarUnpack`，`src/main/agent/*.mjs` 需透過 `extraResources` 輸出至 `agent-helpers`；新增或移動 helper 腳本時須同步檢查 `package.json` 的 `build` 設定。

## 子代理專案檢查

1. 所有代理均可同時開工。主代理依可用名額並行分派，名額不足時有空位即補派。只有依賴其他結果的項目才需等待。發現不合規、測試斷言失敗或證據不足時，記錄結果並繼續檢查其餘項目及角色。
2. 只有子代理或檢查工具發生執行錯誤，導致檢查無法繼續時才暫停。回報錯誤、已完成範圍及待檢項目，排除後從中斷處續查。
3. 全部檢查完成後，主代理將彙整報告寫入專案的 `tmp/`，檔名包含日期與時間，避免覆寫歷次報告。報告區分通過、不合規、未驗證及不適用項目，每項缺失列出位置、影響與改善建議。確認檔案可讀後，在對話中提供摘要與報告路徑。

## 建置、測試與開發指令

首次安裝或需要乾淨環境時執行 `npm ci`（`prepare` 會設定 `.githooks`）。

```bash
npm run start                 # 脫離終端機啟動（日常使用，關終端機不影響桌寵）
npm run dev                   # 先解析本次實例設定，再清理殘留開發行程
npm run dev -- --app-config=/absolute/app.yaml  # 指定現有設定的絕對路徑
npm run typecheck             # TypeScript 嚴格型別檢查（tsc --noEmit）
npm run build                 # 建置主程序、預載程序與渲染程序至 out/
npm run dist:mac / dist:win   # 透過 electron-builder 打包發行至 release/

npm run check:quality         # 機密、格式、靜態規則、型別與語系
npm run check:history         # Git 歷史機密檢查
npm run test:ci               # 建置後執行主測試與隔離啟動檢查
npm run check:i18n            # 檢查四語系翻譯鍵是否一致
npm run check:secrets         # 檢查暫存區是否誤含機密資料
npm run test                  # 執行主測試套件
npm run test:storage          # 驗證 SQLite 儲存層
npm run test:storage-startup  # 建置並驗證啟動與資料目錄隔離
npm run test:characters       # 驗證角色儲存
npm run test:codex            # 驗證 Codex 審批流程
npm run test:api              # 驗證 OpenAI／Claude API provider
```

### 變更驗證對應
- **所有改動提交前**：至少執行 `npm run typecheck`、`npm run build` 與 `npm run check:secrets`。
- **修改 UI 文案或語系檔**：必跑 `npm run check:i18n`。
- **修改儲存層／路徑／啟動設定**：必跑 `npm run test:storage` 與 `npm run test:storage-startup`。
- **修改 Agent provider**：必跑對應的 `npm run test:api` 或 `npm run test:codex`。
- **修改渲染或互動介面**：啟動 dev server 並開啟對應驗證頁確認（`vrmtest.html` 掛 `window.__viewer`、`bubbletest.html` 掛 `window.__bubble`、`menutest.html`、`perftest.html`）。

## 程式風格與提交規範

- **程式碼風格**：沿用現有 TypeScript 風格（2 空格縮排、單引號、分號、多行結構尾逗號）。變數與函式用 `camelCase`，介面與型別用 `PascalCase`。維持嚴格型別與 `preload` 安全邊界，避免 `any`。
- **語言**　回覆、註解、文件與提交摘要使用繁體中文，提交前綴可用中文或英文。
- **提交格式**　每次只處理單一目的，摘要寫明結果。前綴與摘要間使用全形或半形冒號，可接空格。去除尾端空白後，摘要限 1 至 50 個 Unicode 碼點，結尾不得使用 `。` 或 `.`。
- **共用前綴**　功能／feat、修正／fix、重構／refactor、效能／perf、介面／ui、文件／docs、測試／test、維護／chore、發行／release、還原／revert、更新／update。英文限小寫。自動合併及還原訊息按 [摘要檢查腳本](scripts/check-title.mjs) 判定，`fixup!`、`squash!`、`amend!` 後仍須有合規標題。
- **敏感資料與資產安全**：禁止提交 API Key、本機專屬路徑、`config.json`、`runtime_data/` 內容、以及大型模型或壓縮檔（個人備份壓縮檔放 `archives/`，由 `.gitignore` 保護）。

## 規範導入紀錄

- 導入日期：2026-12-09
- Git 規範起始提交：`890dc57`
- 既往不咎：起始提交之前的提交、標籤、分支與已追蹤檔案，以及既有的目錄與 Docker 設定維持現狀，之後的新變更依規範。
- 本機掛鉤禁止直接推送 main。請以單一目的的分支發起 PR，合併摘要說明結果。
