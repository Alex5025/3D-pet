# access-006　外部回覆與連結

**現行方案 001**　決策日期 2026-07-28　·　[決策索引](../README.md)

**適用範圍**　對話內容、超連結與疊層視窗

## 現行決策

目前與歷史回覆先解析 Markdown，再用 DOMPurify 清理。由主程序檢查 HTTP 或 HTTPS 前綴後交外部瀏覽器。

## 背景與採用理由

模型回覆可能帶有 HTML 或自訂協定，直接交由疊層開啟會改變應用頁面。

## 替代方案與影響

純文字無法呈現格式。允許格式需要清理 HTML，協定檢查也不能保證目標網站可信。

## 方案沿革

下表保留原決策摘要。現行適用條件見上文。

| 序號 | 版本 | 狀態 | 決策日期 | 當時記錄 |
| --- | --- | --- | --- | --- |
| 1 | 001 | 現行 | 2026-07-28 | Markdown 轉為 HTML 後經 DOMPurify 清理。網頁連結由主程序驗證並交外部瀏覽器開啟，疊層不直接導航。 |

## 實作與驗證

已核對清理與開啟分支，啟動測試涵蓋頁面 CSP，未驗證所有外部站點。

實作見[`src/renderer/speechBubble.ts`](../../../../src/renderer/speechBubble.ts)、[`src/main/ipc/chat.ts`](../../../../src/main/ipc/chat.ts)、[`src/main/windows.ts`](../../../../src/main/windows.ts)。

驗證依據見[`scripts/verify-storage-startup.mjs`](../../../../scripts/verify-storage-startup.mjs)。

歷史依據見[30. 泡泡 Markdown 渲染與模型徽章 · L462](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L462)。
