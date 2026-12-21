# 3D-pet — 住在桌面上的 AI 工程團隊

**繁體中文** | [English](README.en.md) | [日本語](README.ja.md)

macOS 桌面透明疊層上的 VRM 3D 桌寵(Electron + three.js + [@pixiv/three-vrm](https://github.com/pixiv/three-vrm))——但牠們不只是裝飾。**每隻寵物都綁著一個真正的 coding agent**(OpenAI Codex、Claude Code 或 Google Antigravity)與一個工作目錄:對泡泡說一句話,寵物就去改 code、跑測試、寫文件,危險操作先回頭問你,做完還配表情動作向你回報。

養一隻是桌寵,養一群就是工程團隊。

## 為什麼特別

- **桌寵會做事**——不是聊天玩具。每寵各自的 agent、模型、推理力度、角色個性與工作目錄;拖檔案給牠當參考資料、貼圖片給牠看,牠在你的 repo 裡實際動手。
- **不燒 API 費**——一律走本機 CLI 的訂閱登入(Codex CLI / Claude Code / Antigravity CLI),沒有 API key,沒有帳單驚喜。
- **多寵協作**——對話有佇列(輸入永不鎖、排隊接續),任務可投給指定寵物或丟進公用任務池由有空的寵物認領;
- **中控面板**一頁總覽全部寵物的狀態、代答審批、集中指派。
- **權限收得住**——四種運行模式(唯讀/計畫/可寫需審批/全自動),審批拒絕時還能附上修改方向讓 AI 同輪修正;Codex 沙盒策略由主程序直接管理,不經 AI、不跑任意腳本。
- **桌寵該有的完成度**——像素級點擊穿透(透明處滑鼠直接穿過去)、視線跟隨、拖曳/旋轉/縮放、待機動作隨機播放;**物理晃動逐部位可調**:頭髮、衣襬、胸部、尾巴各自的搖曳強度分開調校,狐狸尾巴的蓬鬆搖擺是可以自己調出來的。閒置自動節流、電池/過熱降頻、鎖屏全停,常駐也不吃電。
- **四語介面**——繁中/英/日/韓,預設跟隨系統,AI 的回覆語言也跟著切。

## 功能總覽

**桌寵本體**
- 任意替換 VRM 模型(Tray 選單/拖放到接收窗),多寵同時運行、各自獨立設定
- 視線跟隨游標、拖曳移動、右鍵旋轉、滾輪縮放;透明區域點擊穿透(像素級命中)
- 光影(平行光/點光源/陰影/色溫 1800~12000K)、**逐部位物理晃動強度**(頭髮/衣服/胸部/尾巴,spring bone 物理各自獨立調)、服裝顯示開關(可脫???)
- VRMA 動作播放、開機預設姿勢、待機動作(勾一組,20~60 秒隨機播放)
- 功率檔位:閒置節流 + `powerMonitor` 聯動(電池/過熱降頻、鎖屏/睡眠全停、ProMotion 螢幕鎖回 60Hz 設計值)
- 休息會取消該寵物的工作、清空牠的佇列並釋放 WebGL、快取及 Agent 連線。已儲存的對話與 Session ID 會保留，喚醒後可接續。

**AI 助手(對話泡泡)**
- 每寵綁定 **Codex**(`codex app-server`,JSON-RPC 長駐)、**Claude Code**(CLI spawn)或 **Antigravity**(`agy` CLI spawn,Gemini 3.x/Claude/GPT-OSS 模型;運行模式支援唯讀/計畫/全自動,無審批模式);模型動態清單、推理力度 low~ultra、角色個性注入 system prompt
- **對話佇列**:執行中輸入框不鎖,訊息排隊自動接續;每則可撤回;輸入框 ↑/↓ 叫回送出過的訊息(50 筆,IME 選字不干擾)
- 回覆 Markdown 渲染(GFM、DOMPurify 消毒)、模型/力度徽章、外側狀態膠囊(執行中/等審批/完成,已讀才消失)
- **圖片訊息**:PNG/JPEG/WebP 直接貼進輸入框(最多 4 張、單張 8 MiB),AI 可讀
- **螢幕截圖**:泡泡的「📷 截圖」擷取游標所在的螢幕，先顯示圖片預覽，按 Enter 才隨訊息傳給目前的 AI。macOS 須在「系統設定 → 隱私權與安全性 → 螢幕與系統音訊錄製」允許 VRM Pet（開發版為 Electron），並重新啟動桌寵；也可按 Control＋Shift＋Command＋4 擷取選取範圍到剪貼簿，再以 Command＋V 貼入泡泡。截圖是單次操作，不會持續擷取。
- **AI 主動看螢幕（Codex／Claude）**:需要理解畫面或確認工作結果時，AI 可自行呼叫 `pet_capture_screen`，直接收到圖片並回答，不必手動按截圖或貼圖。泡泡會同步顯示「AI 最新截圖」預覽，回覆完成後保留，切換專案再切回也可查看；新一輪或新對話會清空。預覽只存於本次執行的記憶體，不加入待送附件。只允許啟用角色的執行中對話擷取，停止工作後不繼續回傳新截圖。沿用上述 macOS 權限，既有 Codex 對話恢復後也能使用。
- **拖放參考檔案**:檔案/資料夾拖向寵物,放進亮起的接收窗——絕對路徑注入對話,AI 知道去哪查
- **泡泡好用細節**:圖釘常駐展開、左右邊緣拖曳調寬(雙擊還原自動)、寬度隨內容伸縮、多寵擁擠時自動縮上限;徽章列 📁 chip 就地換工作目錄;交辦列把你說的話釘在回覆上方(多寵同跑認得出哪句交給誰,重啟顯示「上次你說」)
- session 持久化(重啟接續上次對話)、可中斷、crash 自動重連、「＋ 新對話」一鍵清空
- **寵物工具(MCP)**:agent 自主呼叫 `pet_play_motion` / `pet_show_expression` / `pet_speak` / `pet_capture_screen`，配合工作使用動作、表情、進度回報與螢幕視覺

**多寵協作(中控面板)**
- 逐寵狀態列表(休息/閒置/工作中/等審批),依最後活動排序
- 集中指派:投給指定寵物,或發到**公用任務池**(可限定工作區)由有空的寵物認領;任務帳本追蹤 queued→running→done 全生命週期
- 審批代答:泡泡與中控同步收合,不用追著寵物跑
- 沙盒設定分頁:逐寵調整 Codex 核准策略/沙盒模式/網路存取——由 Electron main 直寫工作目錄的 `.codex/config.toml`,不經 AI
- 介面語言下拉(繁中/英/日/韓)

**安全設計**
- 四種運行模式:唯讀/計畫/可寫工作目錄(泡泡跳審批)/全自動;拒絕可附回饋,AI 同輪修正做法
- `workspace-write` 通常仍保護 `.git`;commit/push 需明確同意或在可信專案短暫開完整存取(有二次確認)
- 新寵物自動建立專屬工作目錄(`~/Documents/PetWorkspaces/<寵物名>_<時間戳>/`),不污染別的專案

Codex 的全自動模式保留 `workspace-write` 沙盒，只自動接受目前對話中、不需填寫資料的 MCP 確認。需要填寫資料的表單或網址確認仍交由介面處理；不會自動取得沙盒外權限。唯讀與計畫模式使用唯讀沙盒；需核准模式使用 `untrusted` 政策。

## 需求

- macOS(Apple Silicon 實測)或 Windows 11 x64
- Node.js 22.24.0（CI） / 24.15+（24.x） / 26+
- 要用 AI 功能:[Codex CLI](https://github.com/openai/codex)、[Claude Code](https://claude.com/claude-code) 與/或 [Antigravity](https://antigravity.google)(`agy` CLI)已安裝並登入(訂閱帳號),三家擇一即可

## 快速開始

[最新發行版](https://github.com/Alex5025/3D-pet/releases/latest) · [Wiki](wiki/Getting-Started-zh-Hant.md)

```bash
npm ci
npm run dev     # macOS 與 Windows 共用的開發啟動方式
```

> macOS 另可用 `npm run start` 脫離終端機啟動；這是開發便利腳本，不是安裝版的執行依賴。

- 角色出現在桌面;滑鼠壓到角色變可互動,移開自動穿透。
- **翻閱對話** 在泡泡輸入框按 `Shift + ↑` 查看上一輪問答，`Shift + ↓` 查看下一輪，`Esc` 回到最新一輪。草稿與附件會保留，只能翻閱目前角色與工作區在本次對話中最近 30 天的文字紀錄。
- **對話**:滑到角色上 → 泡泡輸入 → Enter 送出(Shift+Enter 換行);執行中繼續打字會自動排隊。
- **右鍵角色(或 Tray 圖示)**:切換/新增寵物、選 VRM 檔、角色動作、設定、**中控面板**、沙盒設定、重置位置、休息/喚醒、重啟寵物或整個系統。
- **設定面板**分頁:光影/角色(名稱、個性、晃動、服裝)/動作(預設姿勢、待機動作)/工作(agent、模型、力度、權限、工作目錄)。

模型與動作預設使用共用產品資料目錄的 `models/`、`motions/`；專案內僅保留打包及首次初始化用的預設模型。開發工作樹各自保存啟動與對話狀態，角色基礎參數共用。

### 角色設定的儲存與載入

完整欄位用途、合法範圍與編輯方式見 [角色設定檔參數說明](docs/CHARACTER-SETTINGS.md)。

設定檔由應用程式管理，介面不提供儲存檔案位置的調整欄位；一般使用者直接在設定頁修改角色參數即可。

| 平台 | 共用角色設定預設位置 |
| --- | --- |
| macOS | `~/Library/Application Support/VRM Pet/runtime-data/characters.sqlite` |
| Windows | `%APPDATA%\VRM Pet\runtime-data\characters.sqlite` |

- `characters.sqlite` 集中保存各角色的名稱、VRM 路徑、個性、光影、服裝、擺動與動作設定。不同角色以獨立 ID 識別，即使使用相同 VRM，參數也不合併。
- 同一角色在不同開發工作樹共用基礎參數；AI 模型與 Agent session 屬於本地專案執行設定，不影響角色身分。
- 正常啟動讀取本地 `app.yaml` 與 `history.sqlite`；喚醒角色時才讀取共用角色參數，首次初始化及遷移例外。其他已喚醒實例不即時套用變更，需下次喚醒才重新載入。
- `app.yaml`（schemaVersion 3）只保存 port 與共用角色資料庫路徑，修改後重啟生效。即時設定（角色啟用／選取、專案、Agent／Session、位置、語言、預設工作根目錄）保存在同目錄 `history.sqlite`。
- 介面設定異動立即儲存。寫入時讀取檔案並合併不同欄位的異動，以保留外部編輯；這不會即時套用其他實例的角色參數。同一欄位有不同修改時，保留檔案並提示衝突。
- 儲存失敗仍會在設定頁顯示錯誤與重試操作。詳細目錄與遷移方式見 [系統架構與資料清單](docs/SYSTEM-INVENTORY.md)。


> `.codex/config.toml` 僅供本機使用，不進版控。新副本參考[代理登記還原步驟](agents/README.md#還原本專案登記)。

## 主程序模組

`src/main/index.ts` 負責啟動順序與依賴組裝。角色與設定由 `characters.ts` 管理，視窗與系統匣分別由 `windows.ts`、`tray.ts` 管理；對話、中控、動作、省電及拖放各自擁有狀態與清理流程。IPC 按功能放在 `src/main/ipc/`，沿用既有通道與授權規則。

新增功能時，優先修改對應服務與 IPC 模組；只有依賴連接或啟動順序變更才修改入口。完整分工見 [主程序模組與生命週期](docs/SYSTEM-INVENTORY.md#主程序模組與生命週期)。

## 開發驗證

```bash
npm run typecheck       # TypeScript 型別檢查
npm run check:i18n      # 多語系鍵一致性
npm test                # 依檔名順序執行 scripts/test-*.mjs，失敗即停止
npm run test:characters # 共用角色、遷移、儲存合併與多專案隔離
npm run test:codex      # 假 app-server 驗證 Codex 核准流程
node scripts/test-main-modules.mjs # IPC 契約、視窗授權、角色儲存與資源清理
npm run build           # 建置 Electron 主程序、預載與介面
```

主程序模組測試直接執行正式服務，模擬 Electron 邊界並比對重構前的 IPC 清單；涵蓋重新註冊、視窗重開、省電監聽、動作 watcher，以及角色休息／喚醒與立即儲存。

自動測試使用隔離資料及假代理，不呼叫真實 AI、不消耗訂閱額度。新增可自動執行的測試時，使用 `scripts/test-*.mjs` 命名即可納入 `npm test`。測試暫存資料位於系統暫存目錄下的 `3D-pet/`。

提交前驗證暫存快照。推送前檢查目標分支、實際提交與中間版本的機密，並依變更執行靜態、型別與語系檢查。完整驗證依序執行 `npm run check:quality`、`npm run check:history`、`npm run build` 與 `npm run test:ci`。CI 另有依賴稽核與雙平台打包。

## 啟動參數(環境變數)

啟動時可用環境變數調整行為,例如 `VRM_PET_DATA_DIR=/tmp/3D-pet/test-instance npm run dev`:

| 變數 | 值 | 作用 |
|---|---|---|
| `VRM_PET_DATA_DIR` | 路徑 | 覆寫本地資料根目錄；設定與 SQLite 在 `runtime_data/`，日誌等在 `3D-pet/instances/`。不隔離共用角色與資產，測試另設 `VRM_PET_SHARED_CHARACTERS` |
| `VRM_PET_AGENT_SELFTEST` | `1` \| `claude` \| `codex` \| `agy` | Headless 回歸自驗(不開視窗,跑完即退出)。`1`=MockProvider 全鏈自驗,不耗額度;`claude`/`codex`/`agy`=對真 CLI 跑 e2e,**會耗訂閱額度**,顯式觸發才跑 |
| `VRM_PET_AGENT_MOCK` | `1` | 所有寵物改用假 agent(照腳本吐事件),正常開視窗走完整 UI 鏈路,驗 UI 不耗額度 |
| `VRM_PET_PERF_LOG` | `1` | 每 5 秒印 renderer 的 render/rAF 比例(疊層視窗開不了 DevTools,這是唯一的效能觀測通道) |

> `VRM_PET_PERM_SOCKET` / `VRM_PET_PERM_TOKEN` / `VRM_PET_TOOLS_SOCKET` / `VRM_PET_TOOLS_TOKEN` / `VRM_PET_PET_ID` / `VRM_PET_TURN_KEY` 是主程序自動設給 agent 子行程的內部通道(審批與 MCP 寵物工具),**不要手動設定**。

## 開發與驗證

```bash
npm run typecheck && npm run build
npm run pack       # 建立目前平台的未封裝測試 app
npm run dist:win   # Windows x64 NSIS 安裝器（在 Windows runner 執行）
npm run dist:mac   # macOS DMG + ZIP（在 macOS runner 執行）

VRM_PET_DATA_DIR=$(mktemp -d) VRM_PET_AGENT_SELFTEST=1 npm run dev       # MockProvider 全鏈自驗
VRM_PET_DATA_DIR=$(mktemp -d) VRM_PET_AGENT_SELFTEST=claude npm run dev  # 真 claude e2e(耗訂閱額度)
VRM_PET_DATA_DIR=$(mktemp -d) VRM_PET_AGENT_SELFTEST=codex npm run dev   # 真 codex e2e(耗訂閱額度)
VRM_PET_DATA_DIR=$(mktemp -d) VRM_PET_AGENT_SELFTEST=agy npm run dev     # 真 agy(Antigravity)e2e(耗額度)
VRM_PET_AGENT_MOCK=1 npm run dev                                          # 假 agent 走 UI,不耗額度
VRM_PET_PERF_LOG=1 npm run dev                                            # 效能量測(疊層無 DevTools 的通道)
npm run check:secrets                                                     # 掃描已暫存檔案中的疑似憑證
npm run check:secrets:all                                                 # 掃描所有 Git 追蹤檔案
```

安裝包放在 `release/<版本>/<平台>/`。本機只保留最近一次驗證通過的發行版。打包腳本只會自動清除同平台舊版的解壓目錄。確認新版安裝包與校驗資訊完整後，再手動清理舊版安裝包。

桌面驗證會在 PR 更新和推送至 `main` 時執行。單獨推送功能分支不會再跑一份。另保留每週排程、手動執行與發行流程呼叫。

打包圖示來源為 `build/icon.png`；Electron Builder 會為各平台產生對應格式。公開發行仍需另外設定 Windows Authenticode 與 macOS Developer ID／notarization 憑證。

`npm ci` 會透過 `prepare` 將 Git hooks 路徑設為 `.githooks`。檢查範圍見[提交與推送檢查](docs/design/adr/delivery/001-git-checks.md)。

瀏覽器驗證頁(dev server 起來後):`/vrmtest.html` 驗渲染(`window.__viewer`)、`/bubbletest.html` 驗泡泡(`window.__bubble`)。

## 目錄結構

```text
3D-pet/
├── src/            # 應用程式原始碼（main / preload / renderer / shared）
├── scripts/        # 開發啟動、測試、CI 檢查與打包腳本
├── tools/          # 離線資產處理工具（Unity 抽取與 Blender／VRM 轉檔，見 tools/README.md）
├── docs/           # 內部開發文件（design / sessions / todos / archive / DEVLOG 等）
├── wiki/           # GitHub Wiki 對外說明
├── build/          # 打包圖示與資源
├── models/         # 預設範例模型（AvatarSample_A.vrm，其餘本機模型忽略）
├── runtime_data/   # 開發期本地資料預設入口（僅追蹤 README.md，設定與資料庫不進版控）
├── archives/       # 個人大型壓縮備份（不進版控，以 .gitkeep 保留結構）
├── out/            # 編譯中繼產物（electron-vite build，不進版控）
└── release/        # 發行安裝包（electron-builder，不進版控）
```

完整目錄放置規則與開發／安裝版資料隔離規範見 [AGENTS.md](AGENTS.md)。

## 文件

- [AGENTS.md](AGENTS.md) — 開發規範單一事實來源（目錄結構、執行期資料隔離、平台實證知識、測試與提交規範）
- [CLAUDE.md](CLAUDE.md) — Claude Code 入口指標（同步遵循 `AGENTS.md`）
- [tools/README.md](tools/README.md) — 離線模型與動作處理工具說明
- [docs/DEVLOG.md](docs/DEVLOG.md) — 已封存的開發日誌：每個議題的症狀 → 根因 → 處理（含大量 macOS 疊層視窗的平台實證知識）
- [docs/AGENT-BRIDGE-DESIGN.md](docs/AGENT-BRIDGE-DESIGN.md) — agent 串接架構（AgentProvider 抽象、審批、佇列、MCP 寵物工具）
- [文件導覽](docs/README.md)與[架構決策索引](docs/design/adr/README.md)
- [docs/design/design-api-mode.md](docs/design/design-api-mode.md) — API 模式與角色層／專案層隔離設計
- [docs/design/runtime-storage-spec.md](docs/design/runtime-storage-spec.md) — 執行期資料與跨平台儲存規範（macOS／Windows 路徑與隔離決策）
- [docs/SYSTEM-INVENTORY.md](docs/SYSTEM-INVENTORY.md) — 系統盤點：能力清單與資料流（IPC／事件地圖，改了介面請順手更新）
- [docs/EXTRACT-GUIDE.md](docs/EXTRACT-GUIDE.md) — Unity 遊戲 → VRM／VRMA 抽取教學（僅限個人使用）

## 授權

程式碼採 [MIT + NO CLAUDE License (MITNC-1.0)](LICENSE)。VRM 範例模型(`AvatarSample_A`)為 VRoid 官方範例,依其原始授權使用;自行放入的模型與動作檔依各自作者授權。

### 本地設定與歷史儲存

- 開發版預設讀取 `<worktree>/runtime_data/app.yaml`（v3）。可用 `npm run dev -- --app-config=/absolute/app.yaml` 指定既有設定。選填的 `dataDir` 必須為絕對路徑，預設在設定檔同目錄保存 `history.sqlite`。詳見[儲存規範](docs/design/runtime-storage-spec.md)。
- 移除寵物只解除本實例綁定。共用角色與工作區保留，原對話仍按 30 天清理，不建立 `.trash`。
- 預設日誌、PID、快取及臨時附件：`<worktree>/3D-pet/instances/`，均不進 Git。只有 Unix socket 路徑超過平台長度限制時，通訊暫存退回 `/tmp/3D-pet/instances/`。
- 對話保存最近 30 天，每秒保存串流、結束立即保存；開新對話保留舊歷史，但泡泡只回填目前對話最後一輪。不保存附件二進位或完整工具輸出。
- 啟動設定以 `app.yaml` 為準，即時設定以 SQLite 為準，不雙向同步。SQLite 保存目前即時設定及前兩次不同版本；共用角色備份與遷移備份不裁剪。
- 即時變更提交成功後才套用；本地及共用設定以同一 SQLite 交易提交，失敗回滾。開新對話的 Session 清除與對話索引更新也一起提交。
- 首次升級保留舊 YAML 及 `.pre-sqlite.bak`，將即時設定與角色匯入資料庫，再發布精簡啟動 YAML；中斷後可重試，不以舊檔覆蓋已匯入資料。備份請停止實例，保存本地資料目錄、共用 `characters.sqlite` 及模型／動作原檔。
- 日誌按 UTC 日分檔，啟動及每日清除超過 30 天的日期檔；同日檔以整日保留。只清理本專案已知日誌檔名。
- 首次啟動自動從舊 `/tmp` 工作樹實例複製設定及匯入期限內的對話；舊實例須先結束。已有新設定不覆蓋，來源檔與舊備份保留；舊 JSON 只有最後一輪，無法恢復更早內容。
- `VRM_PET_DATA_DIR` 覆寫根目錄，之下建立 `runtime_data/` 與 `3D-pet/instances/`；共用角色與資產不受影響。測試另設 `VRM_PET_SHARED_CHARACTERS`。
- 安裝版未指定覆寫時，設定仍在系統產品資料目錄的 `runtime-data/`，共用角色、模型與動作位置不變。
- 可用 `node scripts/data-dir.mjs config`、`database`、`logs` 或 `pid` 查詢精確路徑。
- `npm ci` 及 `postinstall` 會為 Electron 重建 SQLite 原生模組；升級 Electron 時，須同步 `.npmrc` 的 `target`。儲存整合測試在 Electron 中執行，避免與系統 Node ABI 混用。
