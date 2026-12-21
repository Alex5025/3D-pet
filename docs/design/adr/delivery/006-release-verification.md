# delivery-006　驗證及發行設定

**現行方案 001**　決策日期 待確認　·　[決策索引](../README.md)

**適用範圍**　GitHub Actions 與 macOS 發布

## 現行決策

限制驗證觸發來源，發布時重驗同一組已簽署產物及其摘要。

[桌面驗證](../../../../.github/workflows/build-desktop.yml)由 PR、推送至 `main`、每週排程、手動操作或[發行流程](../../../../.github/workflows/release.yml)觸發。功能分支的 push 不會單獨觸發同一套驗證。

1. 安裝前以 `node scripts/check-dependencies.mjs` 核對鎖檔的 npm 官方來源、版本、SHA-512 與授權欄位。安裝後加上 `--installed` 比對套件名稱、版本與授權宣告。依平台未安裝的選用依賴仍檢查鎖檔。統計結果供審閱，未設定授權白名單。
2. 提交時對暫存檔執行機密與靜態檢查。涉及程式或編譯設定時，再檢查隔離快照的型別與語系。推送相關異動時，另對待推版本執行 CLI 環境快測。測試腳本以結束碼 77 表示跳過，完整 CI 若有跳過仍會失敗。
3. macOS 發行前，在 GitHub Actions 的儲存庫變數 `APPLE_TEAM_ID` 填入預期的十碼 Apple 開發團隊識別碼。以 Actions 機密 `CSC_LINK` 和 `CSC_KEY_PASSWORD` 提供 Developer ID Application 簽署憑證與密碼。不得將憑證或密碼寫入專案。
4. 建置與發布工作分別檢查 ZIP 和 DMG 內應用程式的簽章、團隊與版本。發布工作另核對 Git 提交、標籤與建置工作傳出的 SHA-256 清單摘要，未通過時不發布。

## 背景與採用理由

驗證後重新打包可能使發行內容偏離受測產物，重複觸發建置也會耗用 CI 額度。

## 替代方案與影響

發布時重建較少依賴前階段產物，但無法直接沿用原始驗證結果。目前須保管簽署材料和對應清單。

## 方案沿革

本次首次獨立編號為 001。原分類文件以文字記載，未標明決策日期。

## 實作與驗證

核對工作流程、摘要與發布腳本。本機測試不涵蓋正式簽章、公證及遠端發布。

實作見[`.github/workflows/build-desktop.yml`](../../../../.github/workflows/build-desktop.yml)、[`.github/workflows/release.yml`](../../../../.github/workflows/release.yml)、[`scripts/verify-release.sh`](../../../../scripts/verify-release.sh)、[`scripts/check-dependencies.mjs`](../../../../scripts/check-dependencies.mjs)。

驗證依據見[`scripts/test-quality.mjs`](../../../../scripts/test-quality.mjs)、[`scripts/test.mjs`](../../../../scripts/test.mjs)。

歷史依據見[64. Codex 核准與統一測試入口 · L1069](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L1069)。
原始規範見[交付紀錄](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/design/adr/delivery.md)。
