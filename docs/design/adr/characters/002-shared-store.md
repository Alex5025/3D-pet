# characters-002　跨工作樹的角色來源

**現行方案 002**　決策日期 2026-11-11　·　[決策索引](../README.md)

**適用範圍**　個性、VRM 引用、外觀與動作

## 現行決策

啟動設定指定共用 characters.sqlite。喚醒時重新讀取角色，日常讀取沿用記憶體快照。專案綁定只寫本機。

## 背景與採用理由

多個工作樹需要相同外觀與個性，工作目錄和對話則各自獨立。

## 替代方案與影響

各工作樹複製角色會分歧。共用庫避免重複維護，但其他已喚醒的實例不會立即刷新，升級也要顧及舊版。

## 方案沿革

下表保留原決策摘要。現行適用條件見上文。

| 序號 | 版本 | 狀態 | 決策日期 | 當時記錄 |
| --- | --- | --- | --- | --- |
| 1 | 002 | 現行 | 2026-11-11 | 共用 characters.sqlite 保存角色基礎資料，啟動設定只指定其位置。已喚醒的其他實例在下次喚醒才重新載入。 |
| 2 | 001 | 已取代 | 2026-10-29 | 以共用 characters.yaml 保存角色基礎資料，由各工作樹的本地設定引用。 |

## 實作與驗證

跨實例讀寫與鎖定以測試庫驗證，未升級使用者共用庫。

實作見[`src/main/characterStore.ts`](../../../../src/main/characterStore.ts)、[`src/main/characters.ts`](../../../../src/main/characters.ts)、[`src/main/paths.ts`](../../../../src/main/paths.ts)。

驗證依據見[`scripts/test-characters.mjs`](../../../../scripts/test-characters.mjs)、[`scripts/test-storage.mjs`](../../../../scripts/test-storage.mjs)。

歷史依據見[61. 共用角色、各世界獨立啟動與多專案 · L1043](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L1043)、[61. 共用角色、各世界獨立啟動與多專案 · L1047](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L1047)、[2026-11-11：依生效時機拆分啟動與即時設定 · L1091](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L1091)。
