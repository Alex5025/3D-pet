# render-001　模型與使用者變換

**現行方案 002**　決策日期 待確認　·　[決策索引](../README.md)

**適用範圍**　模型載入、旋轉、縮放

## 現行決策

桌面 viewer 使用官方範例的透視相機與模型尺度，位移旋轉套在外層 root，縮放補償錨點。模型載入依序號忽略過期結果，切換時釋放舊場景。

## 背景與採用理由

像素座標配合放大模型會破壞 MToon 描邊比例，直接旋轉模型還會覆蓋 VRM0 轉正。

## 替代方案與影響

正交相機和大幅放大曾造成臉部糊塊。保留原始座標後需處理投影、遠裁切面和滑鼠座標轉換。此限制針對桌面 viewer，小屋另有相機。

## 方案沿革

下表保留原決策摘要。現行適用條件見上文。

| 序號 | 版本 | 狀態 | 決策日期 | 當時記錄 |
| --- | --- | --- | --- | --- |
| 1 | 002 | 現行 | 待確認 | 載入器保有模型場景的初始變換。平移與旋轉交由外層容器，縮放時補償螢幕錨點。 |
| 2 | 001 | 已取代 | 待確認 | 直接覆寫模型場景的旋轉，連載入器設定的初始朝向也一起改寫。 |

## 實作與驗證

核對 PerspectiveCamera、loadSeq 和外層容器。未執行不同模型的像素比對。

實作見[`src/renderer/viewer.ts`](../../../../src/renderer/viewer.ts)、[`src/renderer/main.ts`](../../../../src/renderer/main.ts)。

驗證依據見[`src/renderer/vrmtest.html`](../../../../src/renderer/vrmtest.html)。

歷史依據見[0. 專案全刪重建 · L8](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L8)、[3. Steam 桌寵功能對齊 · L38](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L38)、[4. 縮放時角色中心漂移 · L44](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L44)、[5. 旋轉功能蓋掉 rotateVRM0 · L58](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L58)、[5. 旋轉功能蓋掉 rotateVRM0 · L60](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L60)、[21. 全專案 Code Review · L214](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L214)、[38. 工作目錄辨識與遠距縮放收尾 · L591](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L591)。
