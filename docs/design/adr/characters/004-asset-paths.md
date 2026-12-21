# characters-004　共用模型與動作位置

**現行方案 002**　決策日期 2026-11-01　·　[決策索引](../README.md)

**適用範圍**　角色建立、替換、修復與內建模型

## 現行決策

預設角色庫使用產品目錄，自訂角色庫則以資料庫所在目錄為資產根目錄，分設 models 與 motions。初始化以排他複製補齊範例，保留既有角色的模型路徑。

## 背景與採用理由

切換工作樹後仍需找到相同模型與動作，且使用者可能已替換內建範例。

## 替代方案與影響

把所有檔案混放在 assets 不易區分用途。分目錄後仍要處理舊路徑和失聯的外部檔案。

## 方案沿革

下表保留原決策摘要。現行適用條件見上文。

| 序號 | 版本 | 狀態 | 決策日期 | 當時記錄 |
| --- | --- | --- | --- | --- |
| 1 | 002 | 現行 | 2026-11-01 | 模型由共用 models 目錄管理，動作取自共用 motions 目錄。保留既有模型路徑；初始化只建立缺少的資產。 |
| 2 | 001 | 已取代 | 2026-10-29 | 共用預設模型放在共用設定旁的 assets 目錄。 |

## 實作與驗證

核對 ensureDefaultVrm 與動作監聽測試。未搬移使用者資產。

實作見[`src/main/paths.ts`](../../../../src/main/paths.ts)、[`src/main/motions.ts`](../../../../src/main/motions.ts)、[`src/main/characters.ts`](../../../../src/main/characters.ts)。

驗證依據見[`scripts/test-main-modules.mjs`](../../../../scripts/test-main-modules.mjs)、[`scripts/test-characters.mjs`](../../../../scripts/test-characters.mjs)。

歷史依據見[20. 資產集中管理 · L208](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L208)、[61. 共用角色、各世界獨立啟動與多專案 · L1047](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L1047)、[62. 統一模型目錄與 Windows 安裝資料分離 · L1054](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L1054)。
