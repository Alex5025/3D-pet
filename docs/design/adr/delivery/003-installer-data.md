# delivery-003　安裝與使用者資料隔離

**現行方案 001**　決策日期 2026-11-01　·　[決策索引](../README.md)

**適用範圍**　Windows 安裝、解除安裝與共用角色資產

## 現行決策

Windows NSIS 採個別使用者安裝，允許選擇安裝目錄，解除安裝保留應用資料。執行期資料另由產品資料目錄定位。

## 背景與採用理由

安裝目錄會隨更新或移除改變，不能作為使用者唯一的角色儲存位置。

## 替代方案與影響

與安裝檔同目錄保存會受更新影響。保留資料意味解除安裝後若要清空，需另行處理使用者資料。

## 方案沿革

下表保留原決策摘要。現行適用條件見上文。

| 序號 | 版本 | 狀態 | 決策日期 | 當時記錄 |
| --- | --- | --- | --- | --- |
| 1 | 001 | 現行 | 2026-11-01 | Windows 採個別使用者安裝。可選安裝位置，解除安裝保留使用者資料。 |

## 實作與驗證

核對 NSIS 設定與隔離路徑測試，未在 Windows 執行移除操作。

實作見[`package.json`](../../../../package.json)、[`src/main/paths.ts`](../../../../src/main/paths.ts)、[`scripts/storage-layout.mjs`](../../../../scripts/storage-layout.mjs)。

驗證依據見[`scripts/test-app-config.mjs`](../../../../scripts/test-app-config.mjs)。

歷史依據見[62. 統一模型目錄與 Windows 安裝資料分離 · L1054](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L1054)。
