# ui-005　設定面板與即時調整

**現行方案 001**　決策日期 待確認　·　[決策索引](../README.md)

**適用範圍**　設定視窗及桌面外觀

## 現行決策

設定視窗按功能分頁，光影、位置、晃動等變更經 IPC 套用到指定桌寵。各區提供還原入口，面板中的正側面圖片用於定位。

## 背景與採用理由

調整角色外觀時需要看到效果，又要能單獨撤回某區參數。

## 替代方案與影響

另開第二套完整即時渲染會增加資源需求。現行快照不能顯示滑桿即時光照，仍需觀察桌面角色。

## 方案沿革

本次首次獨立編號為 001。編號起點不代表功能首次上線。

## 實作與驗證

已核對分區還原和外觀事件。未量測滑桿延遲，面板內即時光影預覽仍待開發。

實作見[`src/renderer/settings.ts`](../../../../src/renderer/settings.ts)、[`src/main/appearanceIpc.ts`](../../../../src/main/appearanceIpc.ts)、[`src/renderer/settings.html`](../../../../src/renderer/settings.html)。

驗證依據見[`src/renderer/vrmtest.html`](../../../../src/renderer/vrmtest.html)。

歷史依據見[8. 設定面板 · L90](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L90)、[16. 設定面板分頁化與角色控制 · L174](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L174)、[29. 設定面板擴充與首輪實機驗收修復 · L440](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L440)、[53. 介面重設計③:設定面板 · L975](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L975)、[56. 介面重設計⑥:設定面板卡片化 · L997](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L997)。
