# access-005　專案沙盒設定的寫入範圍

**現行方案 001**　決策日期 2026-08-03　·　[決策索引](../README.md)

**適用範圍**　設定視窗、中控與工作目錄

## 現行決策

只改專案 .codex/config.toml 的 approval_policy、sandbox_mode 和 workspace-write 網路欄位。驗證列舉值，拒絕設定目錄或檔案為符號連結的情況。

## 背景與採用理由

使用者的工作區可能已有模型及工具設定。

## 替代方案與影響

重寫整份 TOML 會遺失自訂內容。局部編輯需辨認根欄位及表格語法，不能當成完整 TOML 編輯器。

## 方案沿革

下表保留原決策摘要。現行適用條件見上文。

| 序號 | 版本 | 狀態 | 決策日期 | 當時記錄 |
| --- | --- | --- | --- | --- |
| 1 | 001 | 現行 | 2026-08-03 | 主程序只更新核准、沙盒及其網路存取欄位，保留既有模型、工具和其他自訂設定。 |

## 實作與驗證

靜態核對讀寫邊界，未修改使用者的設定或執行真實 CLI。

實作見[`src/main/sandboxConfig.ts`](../../../../src/main/sandboxConfig.ts)、[`src/shared/sandboxSettings.ts`](../../../../src/shared/sandboxSettings.ts)。

驗證依據見[`src/main/agent/selftest.ts`](../../../../src/main/agent/selftest.ts)。

歷史依據見[37. 獨立「沙盒設定」視窗——由桌寵直接管理專案 Codex 設定 · L586](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L586)。
