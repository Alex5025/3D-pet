# access-002　AI 截圖的權限與留存

**現行方案 002**　決策日期 待確認　·　[決策索引](../README.md)

**適用範圍**　Codex、Claude、角色與專案切換

## 現行決策

擷取前後核對有效回合。工具取得圖片，泡泡同步最新圖。切換專案時清除畫面，切回可由同一實例記憶體回填。下一輪或新對話清除，不寫 SQLite、不混入草稿。

## 背景與採用理由

代理讀取畫面後，使用者要知道傳送的內容，又不能讓下一句再次附帶同一張圖。

## 替代方案與影響

只回傳給工具無法讓使用者核對。保留最新預覽占用記憶體，重啟後看不到舊圖。

## 方案沿革

下表保留原決策摘要。現行適用條件見上文。

| 序號 | 版本 | 狀態 | 決策日期 | 當時記錄 |
| --- | --- | --- | --- | --- |
| 1 | 002 | 現行 | 待確認 | 工具直接取得影像，泡泡同步顯示同一張圖。只在記憶體保留至下一輪、新對話或切換專案，不寫入 SQLite，也不混入待送附件。 |
| 2 | 001 | 已取代 | 待確認 | 工具只回傳圖片給執行中對話，沒有同步到泡泡預覽。擷取前後均確認同一輪有效。 |

## 實作與驗證

已測專案隔離、失敗、取消、完成及預覽回填。測試未取得日常桌面內容。

實作見[`src/main/chat.ts`](../../../../src/main/chat.ts)、[`src/main/screenCapture.ts`](../../../../src/main/screenCapture.ts)、[`src/renderer/speechBubble.ts`](../../../../src/renderer/speechBubble.ts)。

驗證依據見[`scripts/test-pet-screen-tool.mjs`](../../../../scripts/test-pet-screen-tool.mjs)、[`scripts/test-screen-preview.mjs`](../../../../scripts/test-screen-preview.mjs)。

歷史依據見[2026-11-16：桌寵螢幕截圖 · L1105](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L1105)、[2026-11-16：桌寵螢幕截圖 · L1116](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L1116)。
