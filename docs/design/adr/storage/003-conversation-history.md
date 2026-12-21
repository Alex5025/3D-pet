# storage-003　對話保存與回填

**現行方案 003**　決策日期 2026-11-04　·　[決策索引](../README.md)

**適用範圍**　串流、重啟、開新對話與角色切換

## 現行決策

依角色、工作目錄和對話識別碼保存最近 30 天回合。串流每秒儲存，結束立即寫入。預設回填最新一輪，Shift 加上下鍵依偏移量翻閱當前對話。開新對話切換索引，移除綁定保留歷史至到期。

## 背景與採用理由

使用者重開泡泡或重啟後需要接續閱讀，同一角色在不同專案的內容不可混用。

## 替代方案與影響

逐角色 JSON 只能表示最後一輪。資料庫支援多輪，代價是須清理過期回合並處理失敗重試。保留文字不保證供應商可續聊。

## 方案沿革

下表保留原決策摘要。現行適用條件見上文。

| 序號 | 版本 | 狀態 | 決策日期 | 當時記錄 |
| --- | --- | --- | --- | --- |
| 1 | 003 | 現行 | 2026-11-04 | 近 30 天對話保存在 SQLite。串流每秒落盤，結束立即存檔；開新對話保留歷史，泡泡只取當前對話最後一輪。 |
| 2 | 002 | 已取代 | 2026-10-29 | 逐字稿依角色與專案分開，切換時只回填目前專案。後續延續隔離規則，改用資料庫儲存。 |
| 3 | 001 | 已取代 | 2026-08-09 | 每隻寵物以一份 JSON 逐字稿保留上次對話，建立新對話時清除。 |

## 實作與驗證

隔離啟動已驗證先前回合、未綁定專案及新對話的邊界。沒有以實體鍵盤測試。

實作見[`src/main/chat.ts`](../../../../src/main/chat.ts)、[`src/main/historyStore.ts`](../../../../src/main/historyStore.ts)、[`src/renderer/speechBubble.ts`](../../../../src/renderer/speechBubble.ts)。

驗證依據見[`scripts/test-storage.mjs`](../../../../scripts/test-storage.mjs)、[`scripts/verify-storage-startup.mjs`](../../../../scripts/verify-storage-startup.mjs)。

歷史依據見[49. 上次對話回填 · L776](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L776)、[46. 泡泡就地換工作目錄、輸入歷史與交辦列 · L888](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L888)、[61. 共用角色、各世界獨立啟動與多專案 · L1045](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L1045)、[2026-11-04：工作樹資料持久化與 SQLite 歷史 · L1084](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L1084)。
