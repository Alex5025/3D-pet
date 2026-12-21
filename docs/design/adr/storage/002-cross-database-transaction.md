# storage-002　跨資料庫提交

**現行方案 002**　決策日期 2026-11-11　·　[決策索引](../README.md)

**適用範圍**　設定頁、共用角色、開新對話、記憶體狀態

## 現行決策

一般回合、清理及單純解除綁定只寫 `history.sqlite`。儲存即時設定時，僅在 `characters.hasChanges` 成立才以 ATTACH 加入 `characters.sqlite`。兩庫使用 DELETE journal 和 FULL 同步，在同一筆立即交易內寫入。開新對話時，工作階段與對話索引一起提交。

提交後才套用角色變更與通知。寫入失敗則回滾並還原已提交的記憶體狀態。若提交成功後 DETACH 失敗，關閉該連線，下次重開，不能重送已提交的操作。

## 背景與採用理由

角色名稱同時出現在共用角色與本機清單。若只寫入其中一邊，重新啟動後兩處可能顯示不同名稱。交易必須涵蓋同一次操作的全部變更。

## 替代方案與影響

舊版靠待完成紀錄協調 YAML 與資料庫，增加重啟對帳工作。共用交易必須等候另一庫的寫鎖，因此不讓每次聊天都附庫。改用 WAL 會失去這裡依賴的跨庫原子恢復條件。

## 方案沿革

下表保留原決策摘要。現行適用條件見上文。

| 序號 | 版本 | 狀態 | 決策日期 | 當時記錄 |
| --- | --- | --- | --- | --- |
| 1 | 002 | 現行 | 2026-11-11 | 將本地與共用資料庫納入同一 SQLite 交易。提交後才廣播並套用副作用，失敗時復原記憶體。重開對話時同步更新工作階段和索引。 |
| 2 | 001 | 已取代 | 2026-11-04 | 使用待完成紀錄搭配 YAML 原子替換，重啟時對齊設定版本。 |

## 實作與驗證

本機測試注入即時設定及對話索引寫入失敗，核對角色、工作階段和記憶體回滾，另覆蓋解除附庫失敗。未模擬硬體斷電。

實作見[`src/main/historyStore.ts`](../../../../src/main/historyStore.ts)、[`src/main/characters.ts`](../../../../src/main/characters.ts)、[`src/main/settingsStore.ts`](../../../../src/main/settingsStore.ts)、[`src/main/characterStore.ts`](../../../../src/main/characterStore.ts)。

驗證依據見[`scripts/test-storage.mjs`](../../../../scripts/test-storage.mjs)、[`scripts/test-main-modules.mjs`](../../../../scripts/test-main-modules.mjs)。

歷史依據見[2026-11-04：工作樹資料持久化與 SQLite 歷史 · L1084](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L1084)、[2026-11-11：依生效時機拆分啟動與即時設定 · L1093](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L1093)。
