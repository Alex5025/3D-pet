# delivery-007　渲染與啟動驗證分工

**現行方案 001**　決策日期 待確認　·　[決策索引](../README.md)

**適用範圍**　瀏覽器驗證頁和 Electron 測試

## 現行決策

模型驗證頁共用桌面 viewer，效能頁控制角色數量，結合程序指標觀察資源。啟動測試使用隔離目錄與模擬供應商，檢查遷移、讀寫及退出。

## 背景與採用理由

瀏覽器渲染正確不能證明 Electron 的 IPC 和儲存可用，單靠渲染器計數也無法代表程序記憶體。

## 替代方案與影響

直接修改日常設定做手動驗證會污染資料。分層測試需維護多個入口，模擬服務不代表真實模型反應。

## 方案沿革

本次首次獨立編號為 001。編號起點不代表功能首次上線。

## 實作與驗證

本輪完成型別、建置和隔離啟動，未執行效能頁或原生 GPU 長測。

實作見[`src/renderer/vrmtest.html`](../../../../src/renderer/vrmtest.html)、[`src/renderer/perf.ts`](../../../../src/renderer/perf.ts)、[`scripts/test.mjs`](../../../../scripts/test.mjs)。

驗證依據見[`scripts/verify-storage-startup.mjs`](../../../../scripts/verify-storage-startup.mjs)。

歷史依據見[13. 驗證方法論 · L143](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L143)、[34. 效能優化 · L519](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L519)。
