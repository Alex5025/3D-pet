# agent-003　中控與對話的分工

**現行方案 001**　決策日期 2026-08-06　·　[決策索引](../README.md)

**適用範圍**　中控指派、角色認領、審批代答

## 現行決策

中控指派角色或送入公用池，以快照顯示狀態。泡泡和中控向同一橋接層回覆，依角色、工作區及請求識別碼選擇等待中的請求，答覆時清除待辦。

## 背景與採用理由

中控與泡泡都能回覆同一個核准請求，若各自管理狀態就可能重複送出。

## 替代方案與影響

兩套獨立任務池會讓進度分歧。共用狀態仍有畫面更新延遲，不能只看按鈕是否可按。

## 方案沿革

下表保留原決策摘要。現行適用條件見上文。

| 序號 | 版本 | 狀態 | 決策日期 | 當時記錄 |
| --- | --- | --- | --- | --- |
| 1 | 001 | 現行 | 2026-08-06 | 中控透過專用通道指派角色或送入公用任務池，透過狀態快照顯示進度。泡泡與中控共用同一筆審批結果。 |

## 實作與驗證

核對中控 IPC 與審批測試，未模擬兩視窗同時點擊。

實作見[`src/main/control.ts`](../../../../src/main/control.ts)、[`src/main/ipc/control.ts`](../../../../src/main/ipc/control.ts)、[`src/main/chatQueue.ts`](../../../../src/main/chatQueue.ts)、[`src/main/agent/bridge.ts`](../../../../src/main/agent/bridge.ts)。

驗證依據見[`scripts/test-main-modules.mjs`](../../../../scripts/test-main-modules.mjs)、[`scripts/test-characters.mjs`](../../../../scripts/test-characters.mjs)。

歷史依據見[43. 中控面板 v1:多寵總覽、指派任務、審批代答 · L678](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L678)、[50. 中控面板:就地改名與全域分頁 · L782](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L782)、[52. 介面重設計②:中控面板卡片化 · L967](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L967)。
