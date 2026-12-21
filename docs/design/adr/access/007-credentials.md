# access-007　API 金鑰與子程序權限

**現行方案 001**　決策日期 2026-12-17　·　[決策索引](../README.md)

**適用範圍**　API 供應商、桌面主程序與 CLI 子程序

## 現行決策

主程序從環境讀取 API 金鑰，不寫入角色或專案設定。CLI 使用篩選後的環境與受限的執行檔解析，依賴自己的登入狀態。

## 背景與採用理由

桌面主程序同時啟動本機 CLI 和呼叫 API。整份繼承環境可能將供應商憑證帶入無關程序。

## 替代方案與影響

共用所有變數方便啟動，卻擴大憑證傳遞範圍。篩選後自訂安裝位置可能需要調整。

## 方案沿革

下表保留原決策摘要。現行適用條件見上文。

| 序號 | 版本 | 狀態 | 決策日期 | 當時記錄 |
| --- | --- | --- | --- | --- |
| 1 | 001 | 現行 | 2026-12-17 | 主程序從環境讀取供應商金鑰，避免將金鑰寫入工作區、角色資料庫、即時設定或傳給渲染程序。CLI 另建環境副本，只傳遞必要變數，限定執行檔位置，降低金鑰外洩與誤用其他工作區工具的風險。CLI 需使用自身登入狀態。 |

## 實作與驗證

已測 Finder、終端路徑及模擬 API。未使用正式金鑰。

實作見[`src/main/cliEnvironment.ts`](../../../../src/main/cliEnvironment.ts)、[`src/main/agent/openaiApiProvider.ts`](../../../../src/main/agent/openaiApiProvider.ts)、[`src/main/agent/claudeApiProvider.ts`](../../../../src/main/agent/claudeApiProvider.ts)。

驗證依據見[`scripts/test-cli-environment.mjs`](../../../../scripts/test-cli-environment.mjs)、[`scripts/test-api-providers.mjs`](../../../../scripts/test-api-providers.mjs)。

歷史依據見[2026-12-17 API 金鑰與子程序隔離 · L1122](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L1122)。
