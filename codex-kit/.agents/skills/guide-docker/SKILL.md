---
metadata:
  version: "1.2.0"
  updated_at: "2026-12-14T22:25+00:00"
  source: "docker/Dockerfile 與 Docker Compose 設計規範.md"
  source_version: "0.4.3"
name: guide-docker
description: 查閱 Dockerfile 與 Compose 設計。涵蓋基底選擇、映像成品、環境設定優先序、容器隔離、網路和掛載。
---

# Dockerfile 與 Docker Compose 設計指南

**適用**　新增或調整的容器設定與成品內容。

**不涵蓋**　跨環境晉升、資料備份及應用程式日誌保留期。

**調用範圍**　只說明設計判準，沒有改寫設定、建置映像、啟停容器或部署的授權。

規則衝突或依據不足時，見[通用優先順序與判定狀態](../shared/references/interpretation.md)。

## 映像選擇

1. 【必要】以專案相容的 Linux 發行版、語言版本與依賴紀錄為準。建置與執行階段的基礎映像遵循[重現建置與權限](../guide-ci-cd/references/build.md)中的固定版本原則，僅有浮動標籤時必須附摘要。範本版本不代表當前選擇。
2. 【建議】優先完整版本加摘要，可由 Renovate 或 Dependabot 管理更新。
3. 【必要】選用或更新時，比對 Docker Scout 與 Docker DX 的結果，兼顧官方與強化映像。候選須符合[容器漏洞門檻](../guide-ci-cd/references/scans.md)，合格者以漏洞較少者優先。無合格版本時應標示阻擋原因，不能自行放行。
4. 【必要】使用映像內建的非 root 帳號與預設系統設定，主機掛載目錄須允許該帳號所需的讀寫。自行新增帳號、修改系統設定或升級系統套件均無法取代合適的基底選擇。

## 成品與執行期

1. 【必要】建置階段完成打包，最終映像只保留執行檔案與依賴，預設啟動行為由映像定義。建置內容的排除項目集中在 `.dockerignore`。
2. 【建議】Node.js 專案以套件鎖定檔和入口為基準，精簡映像可能沒有 npm 或 shell。Java 以建置後的 JAR 及相容 JRE 為交付單位。Python 需對應入口、虛擬環境與鎖定依賴。Vue 由 Node.js 建置靜態檔，後端網址可在頁面載入時讀取。
3. 【必要】開發期可個別重建變更服務。建置輸入變更需要新映像及重新驗證，僅金鑰變更可沿用映像重建容器。建置完成不會改變正在運行的容器。定版後以登錄庫摘要識別交付成品，跨環境原則見[晉升與回滾](../guide-ci-cd/SKILL.md#晉升與回滾)。

## 按需查閱

只查與當前問題有關的段落，取得判準後即可停止。

1. 釐清 Compose 展開、容器注入和同名變數覆蓋，見[環境設定](references/environment.md)。
2. 判斷隔離、埠、掛載、健康狀態或資源限制，見[並行、網路與儲存](references/runtime.md)。
3. 查環境檔位置與交付範圍，見[目錄與交付](../guide-layout/references/tree.md)。
4. 查容器與網路名稱格式，見[服務與訊息](../guide-naming/references/services.md)。
