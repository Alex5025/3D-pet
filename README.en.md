# 3D-pet — An AI Engineering Team That Lives on Your Desktop

[繁體中文](README.md) | **English** | [日本語](README.ja.md)

VRM 3D desktop pets on a transparent macOS overlay (Electron + three.js + [@pixiv/three-vrm](https://github.com/pixiv/three-vrm)) — but they're not just decoration. **Each pet is bound to a real coding agent** (OpenAI Codex, Claude Code, or Google Antigravity) and a working directory: say the word in its speech bubble and your pet goes off to edit code, run tests, and write docs — asking for your approval before anything risky, then reporting back with expressions and motions.

One pet is a desktop companion. A few of them are an engineering team.

## Why It's Special

- **Pets that actually work** — not a chat toy. Each pet has its own agent, model, reasoning effort, persona, and working directory. Drag files over as reference material, paste screenshots for it to read — it does real work in your repo.
- **No API bills** — everything runs through locally installed CLIs with subscription login (Codex CLI / Claude Code / Antigravity CLI). No API keys, no surprise invoices.
- **Multi-pet collaboration** — chat has a queue (the input box never locks; messages line up and run in order). Assign tasks to a specific pet or drop them into a **shared task pool** for any idle pet to claim. The **Control Panel** shows every pet's status on one page, lets you answer approvals, and dispatches work centrally.
- **Permissions that hold** — three levels (read-only / workspace-write with approval / full-auto). When you reject an approval you can attach feedback, and the AI adjusts course within the same turn. Codex sandbox policy is managed directly by the main process — never by the AI, never via arbitrary scripts.
- **Desktop-pet polish** — pixel-level click-through (your mouse passes straight through transparent areas), gaze tracking, drag/rotate/zoom, random idle motions; **per-part physics tuning**: hair, clothes, chest, and tail sway are each adjustable — that fluffy fox-tail bounce is something you dial in yourself. Idle throttling, battery/thermal downshifting, and full stop on screen lock keep it light as a background app.
- **Four UI languages** — Traditional Chinese / English / Japanese / Korean, following the system by default; the AI replies in the UI language too.

## Feature Overview

**The pet itself**
- Swap in any VRM model (tray menu / drag & drop onto the receiver window); multiple pets run simultaneously, each with independent settings
- Gaze follows the cursor; drag to move, right-drag to rotate, scroll to zoom; pixel-level click-through on transparent areas
- Lighting (directional/point light, shadows, color temperature 1800–12000 K), **per-part physics sway** (hair / clothes / chest / tail — independent spring-bone tuning), outfit visibility toggles
- VRMA motion playback, startup pose, idle motions (pick a set; plays randomly every 20–60 s)
- Power tiers: idle throttling + `powerMonitor` integration (battery/thermal downshift, full stop on lock/sleep, ProMotion displays clamped to the 60 Hz design rate)
- Resting cancels the pet’s current task, clears its queue and releases WebGL resources, caches and live agent connections. Saved conversations and session IDs remain available when the pet wakes.

**AI assistant (speech bubble)**
- Each pet binds to **Codex** (`codex app-server`, persistent JSON-RPC), **Claude Code** (CLI spawn), or **Antigravity** (`agy` CLI spawn; Gemini 3.x / Claude / GPT-OSS models; read-only / plan / full-auto modes, no ask-approval mode); dynamic model list, reasoning effort low–ultra, persona injected into the system prompt
- **Chat queue**: the input box never locks while a turn is running; messages queue up and continue automatically, each removable; ↑/↓ in the input box recalls sent messages (50 entries, IME-safe)
- Markdown-rendered replies (GFM, DOMPurify-sanitized), model/effort badge, an outside status capsule (working / awaiting approval / done — stays until read)
- **Image messages**: paste PNG/JPEG/WebP straight into the input (up to 4, 8 MiB each) for the AI to read
- **Drag-in reference files**: drag files/folders toward a pet and drop them on the receiver window that lights up — absolute paths are listed in the bubble and injected into the conversation
- **Bubble niceties**: pin to keep it open, drag the side edges to set width (double-click to reset), width adapts to content, and the cap tightens automatically when many pets are awake; a 📁 chip on the badge row switches the workspace in place; an assignment bar pins your request above the reply (tell pets apart when several run at once; shows "last time you said" after a restart)
- Persistent sessions (resume after app restart), interruptible turns, auto-reconnect after crashes, "+ New chat" to clear context
- **Pet tools (MCP)**: the agent can call `pet_play_motion` / `pet_show_expression` / `pet_speak` on its own — performing while it works

**Multi-pet collaboration (Control Panel)**
- Per-pet status list (resting / idle / working / awaiting approval), sorted by last activity
- Central dispatch: assign to a specific pet, or publish to the **shared task pool** (optionally restricted to a workspace) for idle pets to claim; a task ledger tracks the full queued→running→done lifecycle
- Approval proxy: answer approvals from the panel; the bubble and panel stay in sync
- Sandbox tab: per-pet Codex approval policy / sandbox mode / network access — written directly to the workspace's `.codex/config.toml` by the Electron main process, never by the AI
- UI language selector (zh-Hant / en / ja / ko)

**Safety by design**
- Three permission levels: read-only / workspace-write (approvals pop in the bubble) / full-auto; rejections can carry feedback for a same-turn course correction
- `workspace-write` still protects `.git` in most cases; commit/push requires explicit consent, or temporarily enabling full access (with double confirmation) in a trusted project
- New pets get their own working directory automatically (`~/Documents/PetWorkspaces/<pet-name>_<timestamp>/`) so they never contaminate other projects

## Requirements

- macOS (tested on Apple Silicon) or Windows 11 x64
- Node.js 22.24.0（CI） / 24.15+（24.x） / 26+
- For AI features: [Codex CLI](https://github.com/openai/codex), [Claude Code](https://claude.com/claude-code), and/or [Antigravity](https://antigravity.google) (`agy` CLI) installed and logged in (subscription account) — any one of the three is enough

## Quick Start

[Latest release](https://github.com/Alex5025/3D-pet/releases/latest) · [Wiki](wiki/Getting-Started-en.md)

```bash
npm ci
npm run dev     # shared development command for macOS and Windows
```

> On macOS, `npm run start` remains available as a detached development launcher. Packaged apps do not depend on zsh or Node.js.

- Your character appears on the desktop; the window becomes interactive when the mouse is over the pet and click-through everywhere else.
- **Chat**: hover over the pet → type in the bubble → Enter to send (Shift+Enter for newline); keep typing while a turn runs and messages queue up.
- **Right-click the pet (or the tray icon)**: switch/add pets, choose a VRM file, motions, settings, **Control Panel**, sandbox settings, reset position, rest/wake, restart a pet or the whole system.
- **Settings panel** tabs: Lighting / Character (name, persona, sway, outfit) / Motion (default pose, idle motions) / Work (agent, model, effort, permissions, workspace).

模型與動作存放在共用產品資料目錄；工作樹設定與歷史位於 `runtime_data/`，詳細規則見「本地設定與歷史儲存」。

> `.codex/config.toml` 僅供本機使用，不進版控。參考[代理登記還原步驟](agents/README.md#還原本專案登記)。

## Launch Parameters (Environment Variables)

Behavior can be tuned at launch via environment variables, e.g. `VRM_PET_DATA_DIR=/tmp/3D-pet/test-instance npm run dev`:

| Variable | Value | Effect |
|---|---|---|
| `VRM_PET_DATA_DIR` | 路徑 | 覆寫本地資料根目錄；設定與 SQLite 在 `runtime_data/`，日誌等在 `3D-pet/instances/`。不隔離共用角色與資產，測試另設 `VRM_PET_SHARED_CHARACTERS` |
| `VRM_PET_AGENT_SELFTEST` | `1` \| `claude` \| `codex` \| `agy` | Headless regression self-test (no window, exits when done). `1` = MockProvider full-chain test, no quota; `claude`/`codex`/`agy` = e2e against the real CLI, **consumes subscription quota**, runs only when explicitly requested |
| `VRM_PET_AGENT_MOCK` | `1` | All pets use a fake agent (scripted events) while the full UI runs normally — verify the UI without spending quota |
| `VRM_PET_PERF_LOG` | `1` | Print the renderer's render/rAF ratio every 5 s (the overlay window can't open DevTools — this is the only perf channel) |

> `VRM_PET_PERM_SOCKET` / `VRM_PET_PERM_TOKEN` / `VRM_PET_TOOLS_SOCKET` / `VRM_PET_TOOLS_TOKEN` / `VRM_PET_PET_ID` / `VRM_PET_TURN_KEY` are internal channels the main process sets for agent child processes (approvals and MCP pet tools) — **do not set them manually**.

## Development & Verification

```bash
npm run typecheck && npm run build
npm run pack       # unpacked app for the current platform
npm run dist:win   # Windows x64 NSIS installer (run on Windows)
npm run dist:mac   # macOS DMG + ZIP (run on macOS)

VRM_PET_DATA_DIR=$(mktemp -d) VRM_PET_AGENT_SELFTEST=1 npm run dev       # full-chain self-test with MockProvider
VRM_PET_DATA_DIR=$(mktemp -d) VRM_PET_AGENT_SELFTEST=claude npm run dev  # real claude e2e (uses subscription quota)
VRM_PET_DATA_DIR=$(mktemp -d) VRM_PET_AGENT_SELFTEST=codex npm run dev   # real codex e2e (uses subscription quota)
VRM_PET_DATA_DIR=$(mktemp -d) VRM_PET_AGENT_SELFTEST=agy npm run dev     # real agy (Antigravity) e2e (uses quota)
VRM_PET_AGENT_MOCK=1 npm run dev                                          # fake agent through the UI, no quota
VRM_PET_PERF_LOG=1 npm run dev                                            # perf metrics (the only channel — overlay has no DevTools)
```

Installers go in `release/<version>/<platform>/`. Keep the latest verified release locally. Packaging automatically removes only older unpacked builds for the same platform. Verify the new installers and checksums before manually removing older packages.

Desktop checks run on pull requests and pushes to `main`. Pushing a feature branch does not start a second run. Weekly, manual and release runs remain available.

The packaging icon source is `build/icon.png`; Electron Builder derives the platform-specific formats. Public releases still require Windows Authenticode and macOS Developer ID/notarization credentials.

Browser verification pages (with the dev server running): `/vrmtest.html` for rendering (`window.__viewer`), `/bubbletest.html` for the bubble (`window.__bubble`).

## Documentation

- [Architecture decisions](docs/design/adr/README.md) and [archived development log](docs/DEVLOG.md) — symptom → root cause → resolution for every issue (a trove of hard-won macOS overlay-window platform knowledge)
- [docs/AGENT-BRIDGE-DESIGN.md](docs/AGENT-BRIDGE-DESIGN.md) — agent bridge architecture (AgentProvider abstraction, approvals, queue, MCP pet tools)
- [docs/SYSTEM-INVENTORY.md](docs/SYSTEM-INVENTORY.md) — system inventory: capability list and data flow (IPC/event map; update it when you change interfaces)
- [docs/EXTRACT-GUIDE.md](docs/EXTRACT-GUIDE.md) — Unity game → VRM/VRMA extraction guide (model/motion/pose conversion pipeline, personal use only; guide text in Traditional Chinese)
- [CLAUDE.md](CLAUDE.md) — development rules (rendering follows the official three-vrm examples line by line; no homegrown architecture)

## License

Code is under the [MIT + NO CLAUDE License (MITNC-1.0)](LICENSE). The sample VRM model (`AvatarSample_A`) is the official VRoid sample, used under its original license; models and motion files you add yourself follow their respective authors' licenses.

### 本地設定與歷史儲存

- 開發版預設讀取 `<worktree>/runtime_data/app.yaml`（v3）。可用 `npm run dev -- --app-config=/absolute/app.yaml` 指定既有設定。選填的 `dataDir` 必須為絕對路徑，預設在設定檔同目錄保存 `history.sqlite`。詳見[儲存規範](docs/design/runtime-storage-spec.md)。
- 移除寵物只解除本實例綁定。共用角色與工作區保留，原對話仍按 30 天清理，不建立 `.trash`。
- 預設日誌、PID、快取及臨時附件：`<worktree>/3D-pet/instances/`，均不進 Git。只有 Unix socket 路徑超過平台長度限制時，通訊暫存退回 `/tmp/3D-pet/instances/`。
- 對話保存最近 30 天，每秒保存串流、結束立即保存；開新對話保留舊歷史，但泡泡只回填目前對話最後一輪。不保存附件二進位或完整工具輸出。
- `app.yaml` 仍是設定唯一依據；SQLite 只保留前兩次不同版本，不包含目前版本。原有共用角色備份與遷移備份不裁剪。
- 日誌按 UTC 日分檔，啟動及每日清除超過 30 天的日期檔；同日檔以整日保留。只清理本專案已知日誌檔名。
- 首次啟動自動從舊 `/tmp` 工作樹實例複製設定及匯入期限內的對話；舊實例須先結束。已有新設定不覆蓋，來源檔與舊備份保留；舊 JSON 只有最後一輪，無法恢復更早內容。
- `VRM_PET_DATA_DIR` 覆寫根目錄，之下建立 `runtime_data/` 與 `3D-pet/instances/`；共用角色與資產不受影響。測試另設 `VRM_PET_SHARED_CHARACTERS`。
- 安裝版未指定覆寫時，設定仍在系統產品資料目錄的 `runtime-data/`，共用角色、模型與動作位置不變。
- 可用 `node scripts/data-dir.mjs config`、`database`、`logs` 或 `pid` 查詢精確路徑。
- `npm ci` 及 `postinstall` 會為 Electron 重建 SQLite 原生模組；升級 Electron 時，須同步 `.npmrc` 的 `target`。儲存整合測試在 Electron 中執行，避免與系統 Node ABI 混用。
