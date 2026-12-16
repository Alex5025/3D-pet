---
metadata:
  version: "1.2.0"
  updated_at: "2026-12-14T22:25+00:00"
  source: "Apple 裝置開發安全規範.md"
  source_version: "1.0.2"
name: guide-apple-security
description: 查閱 macOS、iOS 與 iPadOS 的沙盒、TCC、Entitlements、Keychain、系統入口及硬體權限。涵蓋螢幕擷取與感測器隱私。
---

# Apple 裝置開發安全指南

**適用**　新增或調整的 Apple 平台防護、系統授權與硬體取用。

**不涵蓋**　通用安全規則、Swift 架構與成品公證驗收。

**調用範圍**　只評估權限需求與防護，未授權索取權限、讀取裝置或擷取畫面。

規則衝突或依據不足時，見[通用優先順序與判定狀態](../shared/references/interpretation.md)。

【必要】評估依據為目標平台、發佈途徑、Apple 官方適用規格。以下只補充新增或修改部分的 Apple 專屬要求。資料收集、外傳同意與拒絕後降級見[通用資料保護](../guide-security/SKILL.md#資料與機密)。

## 平台保護

1. 【必要】macOS 預設啟用 App Sandbox，正式版本具備 Hardened Runtime。除錯不構成停用保護的理由。Entitlements 限必要能力，臨時例外需具體理由，不任意放寬函式庫驗證或允許未簽章可執行記憶體。
2. 【必要】發佈前的權限審查涵蓋測試期殘留項目。AI 建議的 Entitlements、Info.plist、ATS 或簽章設定異動需人工覆核。
3. 【必要】App Transport Security 維持預設保護，無全域任意載入。相容性例外僅限單一網域並保留原因。URLSession 委派不可放行無效憑證。OSLog 機敏欄位保持預設遮罩或明列 `.private`。
4. 【必要】iOS、iPadOS 機敏檔案指定 `FileProtectionType`，依需求選用 `.complete` 或 `.completeUnlessOpen`。不應備份的快取標記 `isExcludedFromBackup`，進入背景前遮罩敏感畫面。App Group 僅共用必要且受保護的資料。

## 隱私與系統入口

1. 【必要】系統隱私授權（TCC）隨使用者觸發功能按需請求，避免啟動時集中索取。Info.plist 的 `NS…UsageDescription` 說明真正用途及涉及的 AI 處理。`PrivacyInfo.xcprivacy` 如實宣告 Required Reason API、資料收集與追蹤，並涵蓋第三方 SDK 及 Swift 套件的隱私清單。
2. 【必要】macOS 檔案跨次存取採 Security-Scoped Bookmarks。完整磁碟、輔助使用與 Apple Events 僅限確有需要。DriverKit、系統擴充與高權限常駐服務限核心需求。
3. 【必要】外部二進位檔需驗證程式碼簽章。高風險模組可隔離至 XPC，呼叫者身分由 Audit Token 與 Code Signing Requirement 共同驗證，單一 PID 不足以證明身分。
4. 【必要】URL Scheme、Universal Links、Spotlight、Widget 與 App Intents 皆屬需驗證的入口。會產生副作用的 App Intents 需要使用者明確確認。
5. 【建議】macOS 檔案選取優先採 NSOpenPanel 或 NSSavePanel。

## 按需查閱

只查與當前問題有關的段落，取得判準後即可停止。

1. 查裝置金鑰、Secure Enclave 或 Face ID，見[金鑰與生物辨識](references/keychain.md)。
2. 查螢幕擷取、相機、麥克風、定位、周邊裝置或硬體推論，見[硬體與工作階段](references/hardware.md)。
