# windows-001　游標與透明區域互動

**現行方案 005**　決策日期 待確認　·　[決策索引](../README.md)

**適用範圍**　視線跟隨、角色點擊、桌面穿透、拖曳

## 現行決策

主程序依功率狀態輪詢游標。先檢查角色骨骼範圍，再以畫布像素透明度判斷命中，互動或輸入時才接收事件。

## 背景與採用理由

macOS 透明穿透視窗收不到被動移動事件，整面接收又會擋住桌面操作。

## 替代方案與影響

逐頂點射線測試太昂貴，單純包圍盒會吃掉手臂空隙。讀取像素需要 GPU 同步，因此先篩選並避免不必要的重讀。

## 方案沿革

下表保留原決策摘要。現行適用條件見上文。

| 序號 | 版本 | 狀態 | 決策日期 | 當時記錄 |
| --- | --- | --- | --- | --- |
| 1 | 005 | 現行 | 待確認 | 主程序輪詢游標。渲染端先用骨骼位置建出粗略範圍，再依游標像素的透明度判斷命中。 |
| 2 | 004 | 已取代 | 待確認 | 使用網格包圍盒預篩後讀取像素，尚未改用骨骼估算邊界。 |
| 3 | 003 | 已取代 | 待確認 | 單靠包圍盒決定是否接收點擊。 |
| 4 | 002 | 已取代 | 待確認 | 對整個蒙皮網格逐頂點執行射線命中測試。 |
| 5 | 001 | 已放棄 | 待確認 | 只依靠透明視窗轉送的滑鼠移動事件追蹤游標。 |

## 實作與驗證

已測輪詢生命週期，未以實體滑鼠逐像素驗證。

實作見[`src/main/power.ts`](../../../../src/main/power.ts)、[`src/main/windows.ts`](../../../../src/main/windows.ts)、[`src/renderer/main.ts`](../../../../src/renderer/main.ts)、[`src/renderer/viewer.ts`](../../../../src/renderer/viewer.ts)。

驗證依據見[`scripts/test-main-modules.mjs`](../../../../scripts/test-main-modules.mjs)、[`src/renderer/vrmtest.html`](../../../../src/renderer/vrmtest.html)。

歷史依據見[2. macOS click-through 視窗收不到 mousemove · L32](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L32)、[3. Steam 桌寵功能對齊 · L38](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L38)、[10. 「滑鼠點不到東西」 · L115](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L115)、[10. 「滑鼠點不到東西」 · L116](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L116)、[14. 臂展範圍的透明區點不穿 · L157](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L157)、[15. 換模型後點不到 · L167](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L167)。
