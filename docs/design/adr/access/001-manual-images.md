# access-001　手動圖片與截圖送出

**現行方案 001**　決策日期 2026-11-16　·　[決策索引](../README.md)

**適用範圍**　貼圖、手動截圖、輸入框待送附件

## 現行決策

手動擷取限疊層主框架及啟用角色，阻止並行操作。只擷取游標所在螢幕一次。截圖與貼圖都進入待送預覽，送出才隨訊息傳遞。最多四張，每張上限 8 MiB。權限或影像檢查失敗時不加入。

## 背景與採用理由

使用者可能只想截一個螢幕，或在送出前更換附件。

## 替代方案與影響

自動傳送省一步但喪失檢查機會。預覽暫用記憶體，超限需減少附件。

## 方案沿革

下表保留原決策摘要。現行適用條件見上文。

| 序號 | 版本 | 狀態 | 決策日期 | 當時記錄 |
| --- | --- | --- | --- | --- |
| 1 | 001 | 現行 | 2026-11-16 | 單次擷取游標所在螢幕。手動截圖和貼圖都先預覽，使用者送出才傳給目前對話。最多四張，每張上限 8 MiB。 |

## 實作與驗證

已測螢幕選擇、空影像、上限及預覽。未操作真實系統授權。

實作見[`src/main/screenCapture.ts`](../../../../src/main/screenCapture.ts)、[`src/renderer/speechBubble.ts`](../../../../src/renderer/speechBubble.ts)、[`src/main/ipc/chat.ts`](../../../../src/main/ipc/chat.ts)。

驗證依據見[`scripts/test-screen-capture.mjs`](../../../../scripts/test-screen-capture.mjs)、[`scripts/test-screen-preview.mjs`](../../../../scripts/test-screen-preview.mjs)。

歷史依據見[36. 對話泡泡圖片附件、按壓鎖定與外側狀態提示 · L570](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L570)、[2026-11-16：桌寵螢幕截圖 · L1099](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L1099)。
