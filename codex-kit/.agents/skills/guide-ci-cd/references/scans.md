---
metadata:
  version: "1.0.0"
  updated_at: "2026-12-14T22:08+00:00"
  source: "CI-CD 與自動化建置規範.md"
  source_version: "1.1.2"
---

# 掃描標準

1. 【必要】密鑰掃描由 Gitleaks 完整涵蓋變更與提交歷史，任何命中皆阻擋。
2. 【必要】靜態安全分析（SAST）涵蓋[輸入風險](../../guide-security/SKILL.md#輸入與執行邊界)、驗證機制弱化、空白例外處理、強制解包與交易規則，高風險違規阻擋。
3. 【必要】依賴分析（SCA）以鎖定檔檢視已知漏洞、來源真實性與授權合規。容器與基礎設施設定掃描涵蓋映像、Dockerfile、部署權限及暴露面。兩類的 Critical 或 High 漏洞均阻擋。
4. 【選用】工具可依技術棧選用 OSV-Scanner、Trivy 等。
5. 【必要】主幹與已建置映像的排程重掃頻率見[檢查與預演](../../shared/references/project-settings.md#檢查與預演)。
6. 【必要】涉及誤報或掃描例外時，適用[例外判定](../../guide-lint/SKILL.md#例外判定)。
