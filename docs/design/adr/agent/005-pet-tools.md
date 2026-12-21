# agent-005　角色工具的執行邊界

**現行方案 001**　決策日期 2026-07-28　·　[決策索引](../README.md)

**適用範圍**　動作、表情、文字及截圖

## 現行決策

支援 MCP 的 CLI 經標準輸入輸出輔助程序轉接本機工具中樞。由主程序依憑證和當下清單執行。API 透過橋接程式使用工具，agy 不掛載此 MCP。

## 背景與採用理由

動作與截圖依賴桌面實例，外部代理不應自行選擇其他角色或猜測動作檔名。

## 替代方案與影響

每家各自操作視窗會分散授權。集中執行須管理連線、撤銷憑證及維護兩套工具描述的一致性。

## 方案沿革

下表保留原決策摘要。現行適用條件見上文。

| 序號 | 版本 | 狀態 | 決策日期 | 當時記錄 |
| --- | --- | --- | --- | --- |
| 1 | 001 | 現行 | 2026-07-28 | 供應商經標準輸入輸出介面接入 MCP，工具透過本機通訊交給主程序集中執行。可用動作由實際資產清單提供。 |

## 實作與驗證

截圖測試覆蓋有效回合和取消。不能據此推定每個動作資產都可播放。

實作見[`src/main/agent/petToolsHub.ts`](../../../../src/main/agent/petToolsHub.ts)、[`src/main/agent/petToolsServer.mjs`](../../../../src/main/agent/petToolsServer.mjs)、[`src/main/agent/apiShared.ts`](../../../../src/main/agent/apiShared.ts)。

驗證依據見[`scripts/test-pet-screen-tool.mjs`](../../../../scripts/test-pet-screen-tool.mjs)。

歷史依據見[28. v3:MCP 寵物工具——agent 操縱桌寵 · L422](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L422)、[2026-11-16：桌寵螢幕截圖 · L1105](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L1105)。
