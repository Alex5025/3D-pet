# delivery-004　預設資產的交付範圍

**現行方案 002**　決策日期 2026-08-26　·　[決策索引](../README.md)

**適用範圍**　安裝包、首次初始化、角色模型與動作

## 現行決策

以 extraResources 隨附 AvatarSample_A.vrm，首次缺檔才補入共用模型位置。保留舊模型，動作由使用者的 motions 目錄提供。

## 背景與採用理由

乾淨安裝需要可用角色，個人模型和動作未必允許隨產品散布。

## 替代方案與影響

僅打包程式會缺少首次載入的模型。整庫打包又混入個人資產，因此乾淨安裝可能沒有可選動作。

## 方案沿革

下表保留原決策摘要。現行適用條件見上文。

| 序號 | 版本 | 狀態 | 決策日期 | 當時記錄 |
| --- | --- | --- | --- | --- |
| 1 | 002 | 現行 | 2026-08-26 | 安裝包另附內建範例模型，首次啟動只補缺少的檔案，不覆寫現有模型。既有動作庫不隨安裝包散布。 |
| 2 | 001 | 已取代 | 待確認 | 僅封裝建置輸出與套件描述，沒有獨立提供首次初始化使用的模型資源。 |

## 實作與驗證

核對打包清單和排他複製，未重新審查外部資產授權。

實作見[`package.json`](../../../../package.json)、[`src/main/paths.ts`](../../../../src/main/paths.ts)、[`src/main/motions.ts`](../../../../src/main/motions.ts)。

驗證依據見[`scripts/test-main-modules.mjs`](../../../../scripts/test-main-modules.mjs)。

歷史依據見[50. 安裝版預設模型備援與動作授權稽核 · L949](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L949)、[50. 安裝版預設模型備援與動作授權稽核 · L951](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L951)。
