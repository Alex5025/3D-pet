# render-007　角色快照的光照與渲染隔離

**現行方案 001**　決策日期 待確認　·　[決策索引](../README.md)

**適用範圍**　設定面板正面與側面預覽

## 現行決策

以獨立相機和暫時渲染目標拍攝，暫設白色環境光並關閉兩種主光。讀回像素後恢復目標並釋放暫存資源，還原原本光色與強度。

## 背景與採用理由

設定面板使用正面和側面快照。使用者的極暗光照會讓縮圖無法辨識，拍照也不應污染桌面場景。

## 替代方案與影響

直接擷取桌面畫布會帶入使用者視角和色溫。標準拍攝方便定位，但縮圖不能作為實際光照預覽。

## 方案沿革

本次首次獨立編號為 001。編號起點不代表功能首次上線。

## 實作與驗證

靜態核對 snapshot 正常路徑。未注入渲染中斷或 GPU 失效。

實作見[`src/renderer/viewer.ts`](../../../../src/renderer/viewer.ts)、[`src/main/appearanceIpc.ts`](../../../../src/main/appearanceIpc.ts)。

驗證依據見[`src/renderer/vrmtest.html`](../../../../src/renderer/vrmtest.html)。

歷史依據見[9. 快照污染著色狀態 · L99](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L99)、[17. 快照與視線的兩個修正 · L185](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L185)。
