# delivery-002　雙平台交付

**現行方案 001**　決策日期 2026-08-24　·　[決策索引](../README.md)

**適用範圍**　macOS、Windows、外部 Agent 輔助程式

## 現行決策

Windows 建置 x64 NSIS。macOS CI 驗證 arm64 ZIP，簽署發行另建 DMG 和 ZIP。better-sqlite3 保持解包，外部 mjs 複製到 agent-helpers。

## 背景與採用理由

原生 SQLite 模組和外部 CLI 輔助腳本需要可讀取的實體檔，不能全部放進 asar。

## 替代方案與影響

全封裝簡單但會讓原生模組或外部程序失去載入路徑。分平台建置須分別核對架構和輸出清單。

## 方案沿革

下表保留原決策摘要。現行適用條件見上文。

| 序號 | 版本 | 狀態 | 決策日期 | 當時記錄 |
| --- | --- | --- | --- | --- |
| 1 | 001 | 現行 | 2026-08-24 | macOS 產生 Apple Silicon DMG 與 ZIP，Windows 產生 x64 NSIS 安裝程式。需由外部執行的輔助程式放在應用封裝檔之外。 |

## 實作與驗證

已檢查封裝設定並完成本機應用建置。未生成或簽署安裝包。

實作見[`package.json`](../../../../package.json)、[`.github/workflows/build-desktop.yml`](../../../../.github/workflows/build-desktop.yml)、[`src/main/platform.ts`](../../../../src/main/platform.ts)。

驗證依據見[`scripts/verify-storage-startup.mjs`](../../../../scripts/verify-storage-startup.mjs)。

歷史依據見[49. Windows 相容與雙平台安裝包 · L940](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L940)。
