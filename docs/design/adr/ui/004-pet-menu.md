# ui-004　桌寵選單責任

**現行方案 002**　決策日期 2026-08-27　·　[決策索引](../README.md)

**適用範圍**　角色右鍵選單、系統匣與設定入口

## 現行決策

角色右鍵選單由渲染程序繪製。第一層保留常用操作，其他功能收進更多，設定直接開啟對應頁。系統匣沿用原生選單。

## 背景與採用理由

角色選單需要跟隨介面主題，同時必須保留桌面以外的系統匣入口。

## 替代方案與影響

原生選單限制視覺調整，直接照搬完整結構又太長。自繪需自行維護返回、焦點和關閉互動。

## 方案沿革

下表保留原決策摘要。現行適用條件見上文。

| 序號 | 版本 | 狀態 | 決策日期 | 當時記錄 |
| --- | --- | --- | --- | --- |
| 1 | 002 | 現行 | 2026-08-27 | 角色選單自行繪製，以兩層區分常用與其他操作，設定項直接開啟設定視窗。 |
| 2 | 001 | 已取代 | 2026-08-27 | 自繪選單直接沿用原生選單的完整結構。 |

## 實作與驗證

核對選單組成和 IPC，未執行實體滑鼠操作。

實作見[`src/renderer/petMenu.ts`](../../../../src/renderer/petMenu.ts)、[`src/main/tray.ts`](../../../../src/main/tray.ts)、[`src/main/ipc/menu.ts`](../../../../src/main/ipc/menu.ts)。

驗證依據見[`src/renderer/menutest.html`](../../../../src/renderer/menutest.html)。

歷史依據見[3. Steam 桌寵功能對齊 · L38](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L38)、[55. 介面重設計⑤:寵物右鍵選單自繪 · L989](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L989)、[57. 介面重設計⑦:右鍵選單精簡兩層 · L1007](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L1007)。
