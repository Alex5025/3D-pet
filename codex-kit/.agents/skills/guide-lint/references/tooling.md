---
metadata:
  version: "1.0.0"
  updated_at: "2026-12-14T22:08+00:00"
  source: "Lint 與 Git Hooks 自動化檢查規範.md"
  source_version: "1.1.0"
---

# 工具與自訂規則

1. 【建議】現有工具鏈優先。Swift 可用 SwiftLint、swift-format 檢查不安全解包、強制轉型與除錯輸出。JavaScript／TypeScript 可用 Biome 或 ESLint 搭配 Prettier 及型別檢查，涵蓋未處理的 Promise、不安全 DOM 與動態執行。
2. 【建議】Python 可用 Ruff 與 mypy 或 Pyright 檢查語法、資源釋放及型別。Docker 與 YAML 可用 Hadolint、Trivy、yamllint。工具建議依技術棧選用。
3. 【選用】一般跨語言安全掃描可用 Semgrep。
4. 【必要】Python、Java、TypeScript 與 SQL 的交易檢查若內建能力不足，由受版控的 Semgrep 規則補足。每條規則均有應觸發與不應觸發的測試，依工具慣例保存。
5. 【必要】交易專項在暫存變更與 CI 都屬阻擋項。判準按[本地交易](../../guide-local-transactions/references/checks.md)、[快取失效](../../guide-distributed-transactions/references/events.md#資源間的快取)、[遷移鎖風險](../../guide-migrations/references/database.md)查閱。
