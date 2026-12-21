# agent-002　任務歸屬與佇列

**現行方案 003**　決策日期 2026-10-29　·　[決策索引](../README.md)

**適用範圍**　對話泡泡、中控、公用任務池、角色與專案切換

## 現行決策

指定角色的任務入列時保存工作區，逐寵串行。公用任務在領取時決定執行者，遵守工作區限制。橋接層以角色和專案區隔工作階段。

## 背景與採用理由

排隊時使用者可以切換專案。若派發才讀目前選項，會把訊息送往錯誤目錄。

## 替代方案與影響

鎖住輸入會阻止追加任務。允許排隊後必須過濾其他專案和過期事件，長任務也會拖延同一角色的後續工作。

## 方案沿革

下表保留原決策摘要。現行適用條件見上文。

| 序號 | 版本 | 狀態 | 決策日期 | 當時記錄 |
| --- | --- | --- | --- | --- |
| 1 | 003 | 現行 | 2026-10-29 | 入列時綁定專案，逐寵依序派發。角色與專案共同區分工作階段；切換專案時按工作目錄及序號過濾事件。 |
| 2 | 002 | 已取代 | 2026-08-04 | 逐寵排隊，執行中可繼續輸入，尚未按專案區分工作階段。 |
| 3 | 001 | 已取代 | 2026-07-27 | 單一角色一次僅執行一輪，未建立後續訊息佇列。 |

## 實作與驗證

多專案測試核對串行與審批隔離。沒有測量大量排隊的公平性。

實作見[`src/main/chatQueue.ts`](../../../../src/main/chatQueue.ts)、[`src/main/chat.ts`](../../../../src/main/chat.ts)、[`src/main/agent/bridge.ts`](../../../../src/main/agent/bridge.ts)。

驗證依據見[`scripts/test-characters.mjs`](../../../../scripts/test-characters.mjs)。

歷史依據見[23. 多寵物、工作設定與對話入口 · L278](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L278)、[25. 對話泡泡串接 Codex / Claude · L339](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L339)、[41. 對話佇列:輸入不鎖、排隊接續 · L641](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L641)、[61. 共用角色、各世界獨立啟動與多專案 · L1045](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L1045)。
