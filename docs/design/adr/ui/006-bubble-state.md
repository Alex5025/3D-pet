# ui-006　對話狀態、已讀與泡泡尺寸

**現行方案 001**　決策日期 2026-08-06　·　[決策索引](../README.md)

**適用範圍**　角色泡泡與任務提示

## 現行決策

獨立狀態膠囊管理工作、審批和結果。新狀態取消已讀，停留半秒或按下泡泡標記已讀。寬度調整使用視窗層移動與放開事件，保留草稿和回覆。

## 背景與採用理由

收合訊息後仍需辨識工作進度，閱讀長文也需要調整寬度而不遺失輸入。

## 替代方案與影響

讓狀態跟著內容消失容易漏看結果。獨立維護增加計時器與清理責任，按下調整把手也會算已讀。

## 方案沿革

本次首次獨立編號為 001。編號起點不代表功能首次上線。

## 實作與驗證

核對事件和樣式，未實測不同螢幕尺度下的拖曳。

實作見[`src/renderer/speechBubble.ts`](../../../../src/renderer/speechBubble.ts)、[`src/renderer/speechBubble.css`](../../../../src/renderer/speechBubble.css)。

驗證依據見[`src/renderer/bubbletest.html`](../../../../src/renderer/bubbletest.html)。

歷史依據見[36. 對話泡泡圖片附件、按壓鎖定與外側狀態提示 · L570](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L570)、[39. 審批拒絕回饋、泡泡收合與寵物系統重啟 · L599](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L599)、[44. 狀態膠囊已讀前不隨泡泡收合消失 · L689](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L689)、[52. 泡泡寬度可調與點擊已讀 · L814](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L814)、[46. 泡泡就地換工作目錄、輸入歷史與交辦列 · L888](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L888)、[54. 介面重設計④:泡泡發現性與分節排版 · L981](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L981)。
