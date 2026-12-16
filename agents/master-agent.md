---
metadata:
  version: "2.6.8"
  updated_at: "2026-12-16T03:31+00:00"
---

# 主代理的專案初始化流程

主代理是開發者唯一的對話窗口。新專案先備妥完整的協作檔案，再依下列三步初始化。討論流程時不啟動建置。

## 啟動前｜完整複製與主代理規則核對

1. **依賴**　已確認的來源與目標根目錄、複製授權。既有專案另參照現況與上次清單。
   1. 協作檔案包含 [AGENTS.md](../AGENTS.md)、[agents/master-agent.md](master-agent.md)、[agents/README.md](README.md) 及 [.codex/config.toml](../.codex/config.toml)。
   2. 指南包含 `.agents/skills/` 下各技能的 `SKILL.md`、附屬文件、`shared/references/` 共用引用及隨附的獨立指南。
   3. 專案協作規則模板為 [AGENTS.md](../AGENTS.md)，主標題為 `# 〔專案名稱〕 專案協作規則`。
2. **目標**　備妥目標專案的協作檔案，確認主代理讀取本案規則。
3. **產出**　協作檔案、啟動核對紀錄及差異清單，供第二步寫入規格書。
4. **檢驗項目**　核對檔案清單、隱藏目錄、引用路徑及代理設定的實際載入來源。確認未帶入母版規格書或憑證，既有客製內容未被覆蓋。

**步驟行動**

1. **在目標主代理啟動前完成複製。** 由開發者或已獲授權的外部準備程序確認來源與目標根目錄，按下列清單將協作規則模板 [AGENTS.md](../AGENTS.md) 與配套檔案依原相對路徑複製到目標根目錄。保留隱藏目錄和原有層級，所有技能先在原位。這項工作不交給尚未啟動的目標主代理或初始化子代理。
2. **核對複製範圍。** 依原有目錄結構複製 [AGENTS.md](../AGENTS.md)、[.codex/config.toml](../.codex/config.toml)、[agents/master-agent.md](master-agent.md)、[agents/README.md](README.md)、`.agents/skills/` 全部技能與共用引用，以及隨附的獨立指南和規範。不帶入母版的 `docs/design/project-initialization.md`、使用者設定、憑證、暫存、備份或其他專案的紀錄。已有專案重入時先核對現況與上次清單，保留客製內容和已移存項目，不重複覆蓋。
3. **專案內優先使用相對路徑。** 文件連結以所在文件的目錄為準。複製後從目標端核對清單與內容，逐一檢查 `AGENTS.md`、`agents/master-agent.md`、`agents/README.md` 及各 `SKILL.md` 的引用，確保專案內引用解析到本案檔案，不回指母版或其他專案。
   所有專案共用 `~/.codex/agents/` 下的子代理定義。`.codex/config.toml` 中的 `config_file` 保留全域路徑，無須建立專案內的角色目錄或複製定義檔。
4. 從目標根目錄啟動主代理，確認實際讀取該專案的 [AGENTS.md](../AGENTS.md)、[agents/master-agent.md](master-agent.md) 與 [agents/README.md](README.md#唯讀角色與專案指南)。核對 `.codex/config.toml` 的存在與實際載入來源。專案信任狀態會影響設定載入，若未載入須回報差異，不改個人設定。此時不以所有子代理可用作為訪談條件。角色定義檔存在也不代表已能呼叫。

## 1. 主代理與開發者確認專案範圍

1. **依賴**　啟動核對結果及開發者提供的專案資訊。
   1. 依 [AGENTS.md](../AGENTS.md) 與 [agents/README.md](README.md) 的「唯讀角色與專案指南」逐項訪談，對照適用的 `.agents/skills/<技能名稱>/SKILL.md`、獨立指南及相關設定。
   2. 目錄選項依據 [guide-layout/SKILL.md](../.agents/skills/guide-layout/SKILL.md) 與目錄樹 [guide-layout/references/tree.md](../.agents/skills/guide-layout/references/tree.md)。訪談問題依本步驟列出，沒有獨立問卷模板。
2. **目標**　由開發者確認專案範圍，逐項決定各服務與模組採用哪些選項。
3. **產出**　已確認的專案名稱與範圍、各項回答及尚未回答的項目，供第二步記錄。
4. **檢驗項目**　依服務與模組核對所有相關選項是否都已詢問，包括不影響骨架的項目。確認各服務差異已列明，未回答與暫不決定分開標示。

**步驟行動**

1. **確認範圍。** 依 [AGENTS.md](../AGENTS.md) 的「新專案與既有骨架」向開發者確認專案顯示名稱、用途、平台、技術、服務與模組邊界、共用資源、相依順序、環境及本次交付範圍。多服務可建議共用 Git 儲存庫，若權限或生命週期不同則說明分庫選項，由開發者決定。
2. **一次列齊，逐項詢問。** 依 [agents/README.md](README.md#唯讀角色與專案指南) 的適用條件與 [guide-layout/references/tree.md](../.agents/skills/guide-layout/references/tree.md) 的選用標記整理問題，對照各相關技能的 `SKILL.md`、獨立指南及設定，逐一詢問所有相關選項，包括不影響骨架的項目。可按用途分組，一次確認已明示的答案，不能省略相關選項。建議簡短，技術與啟用決定由開發者作成。
3. **整理訪談回答。** 依 [agents/README.md](README.md#唯讀角色與專案指南) 的領域與目錄樹選項整理回答，供第二步寫入 `docs/design/project-initialization.md`。每項可回答「採用」「不採用」或「暫不決定」。列明各服務差異，區分必要、選用及不適用的原因。單服務多模組仍按單服務判斷。服務數未定時，條件尚無法判斷的項目先保留。未回答、未調用或沒有對應目錄都不表示不採用。

## 2. 主代理寫入並回讀設定檔

1. **依賴**　啟動核對紀錄、第一步的範圍與逐項回答，以及開發者授權。
   1. 依 [AGENTS.md](../AGENTS.md) 核對專案標題，依 [agents/README.md](README.md)、[.codex/config.toml](../.codex/config.toml) 及本次所需的技能與指南核對分派範圍。
   2. 初始化規格書的標題模板為 `# 專案初始化規格書｜〔專案名稱〕`。依本步驟建立或更新目標專案的 `docs/design/project-initialization.md`。母版同名檔只記錄母版決策，不作為新專案的輸入模板。
2. **目標**　將決策寫入唯一的初始化規格書，回讀後確認專案名稱與可分派範圍。
3. **產出**　已回讀的 `docs/design/project-initialization.md` 及版次、根目錄 `AGENTS.md` 標題核對結果、所需角色與指南的可用性紀錄。
4. **檢驗項目**　逐項比對規格書與訪談回答，核對兩份文件的專案名稱及實際變更範圍。確認僅檢查本次所需角色與指南，已標明缺口影響，尚未啟動子代理。

**步驟行動**

1. **建立或更新初始化規格書。** 主代理在目標專案以 `docs/design/project-initialization.md` 作為初始化決策的唯一紀錄，僅按需建立上層目錄。`.codex/config.toml` 只管理 Codex 原生設定，`[agents]` 的 `enabled` 控制整體多代理功能。多庫共用一份主紀錄，逐一標明工作根目錄。設定檔不含憑證值。
2. **寫入並回讀。** 在 `docs/design/project-initialization.md` 記下啟動核對、修訂版次、授權界線、服務與模組、[agents/README.md](README.md#唯讀角色與專案指南) 的版本及每項回答。逐項列出適用範圍、必要性、來源與版本、原位置、引用依據及允許的異動。建議與決策分開，暫不決定或缺答的項目一律留在原位。確認所有相關選項已問過，再回讀實際檔案與版次。
3. **主代理同步專案名稱。** 母版保留 `〔專案名稱〕`。建立本案 `docs/design/project-initialization.md` 時，將標題模板 `# 專案初始化規格書｜〔專案名稱〕` 的佔位符換成第一步確認的顯示名稱。回讀後，以同一名稱替換根目錄 `AGENTS.md` 標題 `# 〔專案名稱〕 專案協作規則` 中的佔位符。名稱未確認或來源矛盾時，先向開發者釐清，不用母版名、目錄名或服務代號推測。
   1. 只替換上述一級標題中的佔位符，保留正文、規則範例與目錄路徑。標題相符就保留原檔。再次初始化只更新與前次紀錄相符的名稱。遇到自訂、缺少或多個主標題、檔案指向專案外時，保留原件並回報差異。
   2. 實際改名時同步更新既有版次和時間，保留其餘內容。比對前後差異，在規格書回讀紀錄記下名稱與變更範圍。保留啟動前的檔案核對紀錄，後續驗收以此區分授權改名與額外異動。
4. **依訪談結果決定角色。** 主代理依下列判準核對各服務與模組的回答，記錄範圍及設定授權。沿用 `docs/design/project-initialization.md` 的逐項回答與 [agents/README.md](README.md#唯讀角色與專案指南)，不另建分派表。
5. **回讀後只檢查本次需要的角色。** 依 `docs/design/project-initialization.md` 列出已授權的工作，對照 [.codex/config.toml](../.codex/config.toml) 的角色登記與 `config_file`，逐項確認執行、規劃與驗收角色。僅檢查這些角色是否可供分派、對應指南是否來自目標專案且可讀，不啟動子代理。必要技能不等於每次都要呼叫對應角色。未使用的領域免查，無關角色缺漏不阻擋工作。所需角色不可用時，只暫停受影響的工作並記錄缺口，不借用其他專案的角色或指南。

### 角色分派判準

1. 主代理按任務選擇角色。必要技能不代表每次都要分派。多服務的分散式交易屬必要，單服務多模組仍屬選用。初始化執行角色僅處理已授權的工作。
2. 依目標儲存庫、服務、模組或共用元件的訪談決定分派。選用領域只在已採用的範圍內分派。未採用、暫不決定、尚未回答或僅供引用的領域一律跳過。共用工作只納入已採用該領域的服務。
3. 決策變更時，主代理更新並回讀規格書，重新判斷受影響的任務。角色定義和專案代理設定保持不變。技能與指南的去留另依引用和授權判斷。

## 3. 初始化子代理依設定檔分類與建置

1. **依賴**　目標根目錄、第二步已回讀的本案 `docs/design/project-initialization.md` 指定版次、各項授權與可用角色。
   1. 分派依據為 [AGENTS.md](../AGENTS.md)、[agents/README.md](README.md)、[.codex/config.toml](../.codex/config.toml) 與本流程。初始化執行及三項獨立驗收的全域角色檔依序為 `initial-agent.toml`、`naming-reviewer.toml`、`layout-reviewer.toml`、`testing-reviewer.toml`，路徑依各角色的 `config_file`。
   2. 分類與骨架依據為 [guide-layout/SKILL.md](../.agents/skills/guide-layout/SKILL.md) 及 [guide-layout/references/tree.md](../.agents/skills/guide-layout/references/tree.md)。獨立驗收按職責使用 [guide-naming/SKILL.md](../.agents/skills/guide-naming/SKILL.md)、[guide-layout/SKILL.md](../.agents/skills/guide-layout/SKILL.md)、[guide-testing/SKILL.md](../.agents/skills/guide-testing/SKILL.md) 及必要引用。
   3. 分派沿用原生任務訊息，驗收結果回寫本案規格書，無獨立分派表或驗收模板。
2. **目標**　依授權處理技能與指南、建置專案，並由獨立角色驗收。
3. **產出**　核准範圍內的建置成果、檔案去留與移存路徑紀錄，以及主代理回寫的驗收結果、證據位置與未完成事項。
4. **檢驗項目**　逐項核對移存條件、保留引用、專案標題及實際分派紀錄。依委託範圍分別核對骨架、環境與功能的獨立驗收證據，標明通過、未通過或未驗證。

**步驟行動**

主代理此時才透過 Codex 原生機制按需分派。初始化及日常維護每次分派前，都要核對當前專案的規格書與適用範圍。執行子代理與專業審查角色分開選用。每次在原生任務訊息中交代根目錄、`docs/design/project-initialization.md` 及 [agents/README.md](README.md#唯讀角色與專案指南) 的位置與版次、任務範圍、專案內指南位置與授權。

1. **分類指南與技能。** `initial_agent` 核對目標專案的協作檔案與 `docs/design/project-initialization.md` 指定版次後，依 [guide-layout/SKILL.md 的存放判準](../.agents/skills/guide-layout/SKILL.md#專案技能)分別處理獨立指南和技能。角色定義與專案代理設定只供核對，不修改或移存。移存前核對來源及目的目錄的實際寫入權限，遇到限制回報主代理，不更改全域權限。**只有兩種結果，不再補問。**
   1. **留在原位**　必要、任一服務需要、仍被保留項目直接或間接引用、尚未確認或沒有移存授權的項目。保留不等於啟用。
   2. **移至未啟用檔案**　僅限全專案已確認不用、沒有保留項目引用且獲准移存的內容。獨立指南放入 `未啟用檔案/guides/`，技能含附屬文件整包放入 `未啟用檔案/skills/`。核對內容與保留項目的引用，回報原路徑及現址。
2. **建置核准項目。** `initial_agent` 依 `docs/design/project-initialization.md` 的授權範圍，對照 [guide-layout/references/tree.md](../.agents/skills/guide-layout/references/tree.md) 建置核准的環境、目錄與骨架。需要專業規劃時由主代理分派命名、目錄及測試審查，結果均經主代理轉交。未確認的功能不實作，缺少必要輸入或有衝突只回報受影響範圍，其餘已核准工作繼續。指南啟用不授權安裝工具、建立服務、執行流水線或部署。
3. **安排獨立驗收。** 主代理依 `docs/design/project-initialization.md` 核對各服務的實際分派紀錄及回報。
   1. `naming_reviewer` 依 [guide-naming/SKILL.md](../.agents/skills/guide-naming/SKILL.md) 與規格書獨立比對專案名稱、根目錄 `AGENTS.md` 的主標題和第二步變更範圍，並核對其他名稱。標題有誤交回主代理修正後複驗。
   2. `layout_reviewer` 依 [guide-layout/SKILL.md](../.agents/skills/guide-layout/SKILL.md) 核對位置與引用。
   3. `testing_reviewer` 依 [guide-testing/SKILL.md](../.agents/skills/guide-testing/SKILL.md) 判讀各階段實際證據。
4. **回寫驗收結果。** 執行者不自行驗收，原授權內的差異交回修正後重驗。骨架、環境、功能分開判定，主代理將結果、證據位置和未完成事項回寫至 `docs/design/project-initialization.md`。僅委託骨架時，驗收止於骨架。

## 流程圖

紅色為開發者決策，藍色為主代理，紫色為依設定自動處理，金黃色為產出。

```mermaid
flowchart TD
    P["啟動前完整複製到目標根目錄<br/>協作文件、代理設定、技能與指南<br/>專案沿用全域子代理"]
    P --> M["從目標根目錄啟動主代理<br/>核對協作檔案與本專案主代理規則"]
    M --> A["1　主代理與開發者確認名稱及範圍<br/>逐項詢問所有相關選用目錄、技能、指南與設定"]
    A --> B["2　主代理記錄每項回答並回讀<br/>按專案名稱更新 AGENTS.md 標題"]
    B --> C["初始化規格書<br/>各服務採用、不採用或暫不決定"]
    C --> R["主代理依各服務的訪談結果選擇角色與指南<br/>未採用或未確認的領域不分派"]
    R --> D["3　主代理按需分派<br/>初始化子代理讀取設定檔與協作文件"]
    D --> E{"僅判斷技能與獨立指南<br/>全案不用、無保留引用且授權移存？"}
    E -->|否或未確認| F["留在原位"]
    E -->|是| G["移至未啟用檔案<br/>指南、技能分開存放"]
    F --> H["依設定建置環境與專案目錄"]
    G --> H
    H --> V["依授權獨立驗收<br/>核對專案標題、分派紀錄、骨架及檔案去留"]
    V --> I["主代理回寫結果與未驗證項目"]
    classDef human fill:#fff0f1,stroke:#b02336,color:#991b32,stroke-width:2px
    classDef master fill:#ebf2ff,stroke:#2757aa,color:#194b96,stroke-width:2px
    classDef auto fill:#f1eaff,stroke:#6940b8,color:#54289f,stroke-width:2px
    classDef output fill:#fff1be,stroke:#be8e19,color:#704800,stroke-width:2px
    class A human
    class M,B,R master
    class D,E,F,G,H,V auto
    class C,I output
```
