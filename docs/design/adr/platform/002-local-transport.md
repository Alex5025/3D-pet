# platform-002　跨平台本機通訊

**現行方案 001**　決策日期 2026-08-24　·　[決策索引](../README.md)

**適用範圍**　主程序、外部輔助程序和 MCP

## 現行決策

平台層決定 Unix socket 或 Windows 具名管道。開發時定位原始腳本，打包後從 resources 的 agent-helpers 載入。

## 背景與採用理由

外部工具需要實體腳本與本機通道，Windows 無法直接沿用 Unix socket 路徑。

## 替代方案與影響

硬編單一路徑無法跨平台。分開定位須同步維護封裝清單及主程序解析規則。

## 方案沿革

下表保留原決策摘要。現行適用條件見上文。

| 序號 | 版本 | 狀態 | 決策日期 | 當時記錄 |
| --- | --- | --- | --- | --- |
| 1 | 001 | 現行 | 2026-08-24 | 平台模組統一解析輔助程式位置及通訊端點。Unix 用本機 socket，Windows 用具名管道。 |

## 實作與驗證

工具測試在本機執行，Windows 具名管道僅核對程式。

實作見[`src/main/platform.ts`](../../../../src/main/platform.ts)、[`src/main/agent/petToolsHub.ts`](../../../../src/main/agent/petToolsHub.ts)、[`src/main/agent/petToolsServer.mjs`](../../../../src/main/agent/petToolsServer.mjs)。

驗證依據見[`scripts/test-pet-screen-tool.mjs`](../../../../scripts/test-pet-screen-tool.mjs)。

歷史依據見[49. Windows 相容與雙平台安裝包 · L937](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L937)。
