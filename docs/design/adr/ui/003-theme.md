# ui-003　跨視窗視覺設定

**現行方案 001**　決策日期 2026-08-27　·　[決策索引](../README.md)

**適用範圍**　疊層、設定、中控與對話泡泡

## 現行決策

共用 CSS 變數管理語意色，預設跟隨系統並容許明確主題覆寫。元件各自決定排版與透明度。執行中用資訊藍，完成用成功綠。

## 背景與採用理由

多視窗分別管理顏色容易讓狀態含義不一致，疊層還需要透明背景。

## 替代方案與影響

整份共用版面規則會牽動不同大小的視窗。共用色票保留彈性，但元件必須採用相同語意。

## 方案沿革

下表保留原決策摘要。現行適用條件見上文。

| 序號 | 版本 | 狀態 | 決策日期 | 當時記錄 |
| --- | --- | --- | --- | --- |
| 1 | 001 | 現行 | 2026-08-27 | 共用 CSS 變數集中定義色票，元件各自處理樣式。預設跟隨系統深淺色，疊層背景保持透明。 |

## 實作與驗證

核對深淺主題、泡泡和中控樣式。未量測所有背景的對比度。

實作見[`src/renderer/tokens.css`](../../../../src/renderer/tokens.css)、[`src/renderer/speechBubble.css`](../../../../src/renderer/speechBubble.css)、[`src/renderer/settings.html`](../../../../src/renderer/settings.html)、[`src/renderer/control.html`](../../../../src/renderer/control.html)。

驗證依據見[`src/renderer/bubbletest.html`](../../../../src/renderer/bubbletest.html)。

歷史依據見[51. 介面重設計①:設計語言 token 化,三介面統一色票 · L963](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L963)。
