# agent-004　既有對話更新角色指示

**現行方案 002**　決策日期 2026-07-29　·　[決策索引](../README.md)

**適用範圍**　Codex 恢復對話、個性及語言變更

## 現行決策

新 thread 在建立時提供指示，既有 thread 在下一輪前以 syncContext 比對個性和參考檔並注入差異。權限變更另走服務重啟與恢復。

## 背景與採用理由

修改個性後，既有 Codex 對話可能繼續沿用建立時的指示。

## 替代方案與影響

單靠 resume 的 developerInstructions 曾未能覆蓋舊值。額外注入會增加上下文，失敗時仍可能沿用舊指示。

## 方案沿革

下表保留原決策摘要。現行適用條件見上文。

| 序號 | 版本 | 狀態 | 決策日期 | 當時記錄 |
| --- | --- | --- | --- | --- |
| 1 | 002 | 現行 | 2026-07-29 | 新對話於建立時設定指示，恢復的對話在下一輪前比對並注入更新內容。 |
| 2 | 001 | 已放棄 | 2026-07-29 | 僅靠恢復對話時提供的新指示覆蓋既有角色個性。 |

## 實作與驗證

核對載入及同步呼叫順序。核准測試未驗證真實模型是否遵循新個性。

實作見[`src/main/agent/codexProvider.ts`](../../../../src/main/agent/codexProvider.ts)、[`src/main/agent/bridge.ts`](../../../../src/main/agent/bridge.ts)。

驗證依據見[`scripts/test-codex-approvals.mjs`](../../../../scripts/test-codex-approvals.mjs)。

歷史依據見[32. codex 個性 · L486](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L486)、[32. codex 個性 · L488](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L488)。
