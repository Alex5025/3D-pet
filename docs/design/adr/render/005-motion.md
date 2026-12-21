# render-005　動作播放與預設姿勢

**現行方案 001**　決策日期 待確認　·　[決策索引](../README.md)

**適用範圍**　模型載入、拖放、動作選單

## 現行決策

載入 VRMA 後以 Mixer 播放。單次動作停在末幀，換模型清掉舊 Mixer，再依設定套用預設姿勢。待機動作可降低更新頻率。

## 背景與採用理由

單次動作結束若立即回到 T 姿勢，會造成跳動。換模型後也不能沿用舊骨架綁定。

## 替代方案與影響

循環播放不適合一次性動作。保留末幀需要明確的切換和停止流程，否則舊綁定會殘留。

## 方案沿革

下表保留原決策摘要。現行適用條件見上文。

| 序號 | 版本 | 狀態 | 決策日期 | 當時記錄 |
| --- | --- | --- | --- | --- |
| 1 | 001 | 現行 | 待確認 | 透過 VRMA 載入與播放動作。單次播放結束保留末幀，切換模型時清理舊播放器，載入後套用預設姿勢。 |

## 實作與驗證

已測動作目錄監聽。末幀與姿勢僅讀程式，未逐檔目視。

實作見[`src/renderer/viewer.ts`](../../../../src/renderer/viewer.ts)、[`src/main/motions.ts`](../../../../src/main/motions.ts)。

驗證依據見[`scripts/test-main-modules.mjs`](../../../../scripts/test-main-modules.mjs)、[`src/renderer/vrmtest.html`](../../../../src/renderer/vrmtest.html)。

歷史依據見[19. VRMA 動作播放與預設姿勢 · L202](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L202)、[40. 效能二輪:待機動作成本與 ProMotion 盲點 · L609](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L609)。
