# characters-001　角色身分

**現行方案 002**　決策日期 待確認　·　[決策索引](../README.md)

**適用範圍**　新增角色、同模型多角色、舊資料遷移、專案分配

## 現行決策

以穩定 ID 識別角色，模型雜湊用來比對檔案。同 ID 的版本差異需處理，角色外觀和個性獨立於專案所選 AI 模型。

## 背景與採用理由

同一個模型可以扮演不同角色，換裝或換檔也不應改變角色身分。

## 替代方案與影響

依雜湊合併會吞掉同模型的不同角色。改用 ID 後匯入仍需處理同一角色的版本衝突。

## 方案沿革

下表保留原決策摘要。現行適用條件見上文。

| 序號 | 版本 | 狀態 | 決策日期 | 當時記錄 |
| --- | --- | --- | --- | --- |
| 1 | 002 | 現行 | 待確認 | 穩定角色 ID 決定身分。兩個角色即使共用 VRM 也保留個別參數；只有同 ID 的版本差異須選擇。AI 模型屬於專案設定。 |
| 2 | 001 | 已取代 | 2026-10-29 | 以 VRM 雜湊判斷角色是否相同並合併。 |

## 實作與驗證

已檢查角色遷移與版本選擇。日誌有後續修正，未提供其確切日期。

實作見[`src/main/characterStore.ts`](../../../../src/main/characterStore.ts)、[`src/main/characters.ts`](../../../../src/main/characters.ts)、[`src/shared/character.ts`](../../../../src/shared/character.ts)。

驗證依據見[`scripts/test-characters.mjs`](../../../../scripts/test-characters.mjs)。

歷史依據見[61. 共用角色、各世界獨立啟動與多專案 · L1041](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L1041)。
