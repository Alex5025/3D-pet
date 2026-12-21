# characters-005　預設工作目錄與既有路徑

**現行方案 001**　決策日期 2026-08-06　·　[決策索引](../README.md)

**適用範圍**　新角色及尚未綁定工作目錄的角色

## 現行決策

只替缺少工作目錄的角色建立專屬目錄。名稱移除非法字元後加本地時間，同秒重名加序號。既有路徑即使離線也保留。建立失敗時保持未設定。

## 背景與採用理由

新角色若共用未指定的工作位置，任務可能寫進別人的專案。

## 替代方案與影響

自動改指可用路徑會把離線專案換掉。保留綁定意味磁碟恢復或手動改選前無法正常工作。

## 方案沿革

本次首次獨立編號為 001。編號起點不代表功能首次上線。

## 實作與驗證

固定目錄測試涵蓋既有綁定。未實測拔除外接磁碟。

實作見[`src/main/workspaceDefaults.ts`](../../../../src/main/workspaceDefaults.ts)、[`src/main/characters.ts`](../../../../src/main/characters.ts)、[`src/shared/petGroups.ts`](../../../../src/shared/petGroups.ts)。

驗證依據見[`scripts/test-characters.mjs`](../../../../scripts/test-characters.mjs)。

歷史依據見[38. 工作目錄辨識與遠距縮放收尾 · L591](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L591)、[42. 新增寵物自動建立預設工作目錄 · L658](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L658)。
