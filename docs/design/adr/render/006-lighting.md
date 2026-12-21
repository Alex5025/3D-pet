# render-006　光源類型與色溫

**現行方案 001**　決策日期 待確認　·　[決策索引](../README.md)

**適用範圍**　桌面角色的主光與環境光

## 現行決策

主光在平行光與點光源之間切換，停用另一盞，共用強度與位置設定。色溫轉成顏色，同步套用環境光和兩種主光。

## 背景與採用理由

使用者有時希望改變照射角度，有時希望拉近燈具以增加亮度。平行光的距離不會產生同樣效果。

## 替代方案與影響

只改平行光位置不能表現距離衰減。點光源提供遠近感，表現仍取決於材質和模型尺度。

## 方案沿革

本次首次獨立編號為 001。編號起點不代表功能首次上線。

## 實作與驗證

核對 setLighting 及色溫換算。未以不同 MToon 材質進行視覺比較。

實作見[`src/renderer/viewer.ts`](../../../../src/renderer/viewer.ts)、[`src/renderer/settings.ts`](../../../../src/renderer/settings.ts)。

驗證依據見[`src/renderer/vrmtest.html`](../../../../src/renderer/vrmtest.html)。

歷史依據見[6. 燈光的演進 · L64](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L64)、[7. 「方向光的方向沒有作用」——VRoid 材質解剖 · L74](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L74)、[18. 光源類型:平行光 vs 點光源 · L192](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L192)、[26. 點光源調整的往返:一次需求語意對齊失敗的完整記錄 · L365](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L365)、[48. 光源色溫 · L760](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L760)。
