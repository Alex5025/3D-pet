---
metadata:
  version: "1.0.0"
  updated_at: "2026-12-14T22:08+00:00"
  source: "Apple App 開發與發佈規範.md"
  source_version: "1.0.0"
---

# 發佈證據

1. 【必要】Debug 與 Release 組態分離。正式成品排除測試端點、開發旗標、機敏除錯資訊及臨時簽章。`MARKETING_VERSION` 對應[語意化版本](../../guide-git/SKILL.md#版本與歷史)，`CURRENT_PROJECT_VERSION` 單調遞增。
2. 【必要】每次交付有 Release 完整建置與 Archive、有效開發者憑證簽章驗證、實機或乾淨環境實測。保留相符 dSYM 供崩潰分析。系統防護及 OSLog 隱私見[Apple 平台保護](../../guide-apple-security/SKILL.md#平台保護)。
3. 【必要】App Store 途徑由 TestFlight 確認安裝、升級及權限彈窗。隱私清單與審查資訊一致才具備送審條件。
4. 【必要】macOS 直接發佈時，依 DMG、PKG 或 ZIP 的交付方式，分清應用程式與封裝檔，註明 Developer ID 簽章、公證與票證裝訂各自的查驗對象。最後的驗收依據是在未曾安裝的乾淨 macOS 上由 Gatekeeper 放行。
