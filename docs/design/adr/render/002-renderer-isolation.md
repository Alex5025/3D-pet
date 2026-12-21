# render-002　多角色渲染隔離

**現行方案 002**　決策日期 2026-07-29　·　[決策索引](../README.md)

**適用範圍**　模型、喚醒、休息及圖形資源

## 現行決策

每隻啟用角色有獨立 viewer。休眠時停止更新並等待兩次動畫幀回呼後釋放 WebGL 資源，背景停幀以 250 毫秒逾時保底。喚醒重建，小屋場景另計。

## 背景與採用理由

各角色有自己的視角、更新速率和休眠時機，單一畫布會耦合生命週期。

## 替代方案與影響

共用多視區可減少 context，卻增加獨立節流與銷毀的難度。分離後同時清醒的角色越多，GPU 成本越高。

## 方案沿革

下表保留原決策摘要。現行適用條件見上文。

| 序號 | 版本 | 狀態 | 決策日期 | 當時記錄 |
| --- | --- | --- | --- | --- |
| 1 | 002 | 現行 | 2026-07-29 | 每隻啟用的角色保有獨立渲染資源，休息時釋放。喚醒時重建。 |
| 2 | 001 | 已放棄 | 2026-07-29 | 以單一渲染器的多個視區承載所有角色。 |

## 實作與驗證

啟動測試覆蓋小屋進出。沒有重測原生 GPU 長期記憶體或合成器時序。

實作見[`src/renderer/viewer.ts`](../../../../src/renderer/viewer.ts)、[`src/renderer/main.ts`](../../../../src/renderer/main.ts)、[`src/renderer/petHouse.ts`](../../../../src/renderer/petHouse.ts)。

驗證依據見[`src/renderer/perftest.html`](../../../../src/renderer/perftest.html)、[`scripts/verify-storage-startup.mjs`](../../../../scripts/verify-storage-startup.mjs)。

歷史依據見[24. 寵物休眠與資源釋放 · L312](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L312)、[34. 效能優化 · L523](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L523)。
