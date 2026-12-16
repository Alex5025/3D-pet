---
metadata:
  version: "1.7.2"
  updated_at: "2026-12-15T23:42+00:00"
---

# 專案初始化與指南審查

開發者只和主代理溝通。主代理記錄已確認的決策，交由相關角色規劃、執行和獨立驗收。各領域的判準由當前專案的 Skills 維護。

## 三種職責

新專案啟動前，完整複製協作檔案，從目標專案根目錄啟動並核對主代理規則。詳見[三步驟初始化流程](master-agent.md)。

1. 主代理確認專案名稱與範圍，逐項詢問所有相關選項，寫入初始化規格書並回讀，再同步根目錄 `AGENTS.md` 的主標題。第二步結束時只核對本次需要的角色和對應指南，第三步才呼叫。只有主代理更新規格書、分派與整合回報。
2. 16 個專業子代理依同版規格書及適用指南做唯讀規劃與獨立審查。
3. 初始化執行子代理（`initial_agent`）核對本專案的協作檔案，依已確認的範圍分類及建置，不重新訪談。未確認的項目留在原位。

## 唯讀角色與專案指南

訪談時按整個系統的服務數判定必要技能。`*` 表示選用，相關選項需逐項詢問。單服務即使包含多個模組仍按單服務判定。服務數未確認時，分散式交易保留原位，不推定啟用或停用。

| 序號 | 領域 | 子代理名稱 | 專案 Skill | 初始化適用條件 |
| --- | --- | --- | --- | --- |
| 1 | 程式命名 | `naming_reviewer` | `guide-naming` | 必要 |
| 2 | 程式開發目錄 | `layout_reviewer` | `guide-layout` | 必要 |
| 3 | 測試與品質驗證 | `testing_reviewer` | `guide-testing` | 必要 |
| 4 | 本地交易與併發控制 | `local_transactions_reviewer` | `guide-local-transactions` | 必要 |
| 5 | 分散式交易與跨資源一致性 | `distributed_transactions_reviewer` | `guide-distributed-transactions` | 多服務必要，單服務選用 `*` |
| 6 | 錯誤處理與可觀測性 | `observability_reviewer` | `guide-observability` | 必要 |
| 7 | 通用軟體開發安全 | `security_reviewer` | `guide-security` | 必要 |
| 8 | Git 協作 | `git_reviewer` | `guide-git` | 必要 |
| 9 | Lint 與 Git Hooks | `lint_reviewer` | `guide-lint` | 必要 |
| 10 | CI/CD 與自動化建置 | `ci_cd_reviewer` | `guide-ci-cd` | 必要 |
| 11 | API 與資料契約 | `api_reviewer` | `guide-api` | 必要 |
| 12 | 資料庫遷移與資料移轉 | `migrations_reviewer` | `guide-migrations` | 選用 `*`，涉及資料庫結構變更或資料移轉 |
| 13 | 無正式環境的發佈預演 | `release_rehearsal_reviewer` | `guide-release-rehearsal` | 選用 `*`，無正式環境且需要發佈預演 |
| 14 | Apple App 開發與發佈 | `apple_app_reviewer` | `guide-apple-app` | 選用 `*`，開發或交付 Apple 應用程式 |
| 15 | Apple 裝置安全 | `apple_security_reviewer` | `guide-apple-security` | 選用 `*`，涉及 Apple 平台防護或裝置權限 |
| 16 | Docker 與 Compose | `docker_reviewer` | `guide-docker` | 選用 `*`，使用 Docker 或 Compose |

必要技能固定保留並啟用，實際審查按任務分派。僅供引用的項目留在原位。獨立指南與技能分別確認適用性，已核准移存的項目集中於專案根目錄的 `未啟用檔案/`，位置及還原依[目錄指南](../.agents/skills/guide-layout/SKILL.md#專案技能)判斷。

## 專案辨識

1. 同一份角色定義可供不同專案分別呼叫。每次以當前任務的工作目錄確認專案。多個資料夾或同名指南並存時，主代理宜指定目標專案及適用的指南路徑。
2. 角色使用當前專案已啟用的 `.agents/skills/<技能名稱>/SKILL.md`，按需查閱同一份指南包的引用。專案技能包須保留所需的相對路徑，包括共用的 `shared/references/`。
3. 已停用的指南不參與本次判讀。缺檔、路徑衝突或專案不明時，子代理回報缺口，不借用其他專案或全域同名版本。調用指南本身不授予修改或發佈權限。

## 存放與載入

從已備妥協作檔案的目標根目錄啟動，核對[專案協作規則](../AGENTS.md)及本表。先確認檔案與規則，角色可用性按本次設定檔另行核對。單獨從 `agents/` 文件目錄啟動不視為已核對目標專案。

1. 所有專案共用 `~/.codex/agents/` 內的 16 個審查角色與 1 個初始化執行角色。各專案依本表對照角色名稱，使用自己的代理設定、技能與規格書。
2. [主代理流程](master-agent.md)保留在 `agents/`，供主對話按需讀取。[專案代理設定](../.codex/config.toml)管理多代理總開關和角色登記。主代理依本專案的規格書和[角色分派判準](master-agent.md#角色分派判準)選擇本次需要的角色。角色定義留在原位。主代理依開發者的明確要求或適用的專案指引、技能分派工作，透過 Codex 原生機制收取回報。
3. 角色與專案指南分開載入。角色的唯讀分工由角色說明約束，實際可用的工具及權限仍由執行環境決定。詳見 [Codex 子代理說明](https://learn.chatgpt.com/docs/agent-configuration/subagents)。
