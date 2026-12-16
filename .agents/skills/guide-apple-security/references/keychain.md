---
metadata:
  version: "1.0.0"
  updated_at: "2026-12-14T22:08+00:00"
  source: "Apple 裝置開發安全規範.md"
  source_version: "1.0.2"
---

# 金鑰與生物辨識

1. 【必要】裝置權杖與金鑰使用 Keychain 的最嚴必要存取等級，無跨裝置需求時採 `kSecAttrAccessibleWhenUnlockedThisDeviceOnly`。一般 Plist 或 UserDefaults 不適合存放。高敏感度私鑰在 Secure Enclave 產生且不可匯出。
2. 【必要】Face ID、Touch ID 以 LocalAuthentication 結合 SecAccessControl 保護實際金鑰，可依需求綁定 `.biometryCurrentSet`。明確區分允許裝置擁有者驗證或僅限生物辨識。只使用系統驗證結果，禁止保存原始特徵或靠記憶體布林值取代解鎖。
3. 【選用】高風險後端端點可評估 App Attest 或 DeviceCheck 以辨識正版 App 請求。
4. 【建議】密碼學優先採 CryptoKit 和 Security framework。
