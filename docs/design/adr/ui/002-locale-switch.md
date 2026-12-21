# ui-002　切換語言時保留對話

**現行方案 001**　決策日期 2026-08-06　·　[決策索引](../README.md)

**適用範圍**　串流回覆、泡泡、設定與中控

## 現行決策

語系變更時保留泡泡實例，呼叫 applyLocale 重新套用靜態文字。既有對話原文保留，動態訊息依後續事件更新。設定與中控使用自己的重繪流程。

## 背景與採用理由

串流中的回覆、草稿與臨時提示都附著在現有泡泡。重建節點會中斷閱讀。

## 替代方案與影響

全視窗重載簡單但會重置暫態資料。就地替換必須逐一維護可更新的標籤。

## 方案沿革

下表保留原決策摘要。現行適用條件見上文。

| 序號 | 版本 | 狀態 | 決策日期 | 當時記錄 |
| --- | --- | --- | --- | --- |
| 1 | 001 | 現行 | 2026-08-06 | 泡泡只更新既有介面文字並保留串流回覆，暫態訊息等待下一事件；設定與中控可整體重繪。 |

## 實作與驗證

已查核語系事件及靜態標籤清單，未實際在串流途中輪換四語。

實作見[`src/renderer/main.ts`](../../../../src/renderer/main.ts)、[`src/renderer/speechBubble.ts`](../../../../src/renderer/speechBubble.ts)、[`src/renderer/i18nDom.ts`](../../../../src/renderer/i18nDom.ts)、[`src/renderer/settings.ts`](../../../../src/renderer/settings.ts)、[`src/renderer/control.ts`](../../../../src/renderer/control.ts)。

驗證依據見[`src/renderer/bubbletest.html`](../../../../src/renderer/bubbletest.html)。

歷史依據見[45. i18n 四語支援:繁中/英/日/韓 · L710](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L710)。
