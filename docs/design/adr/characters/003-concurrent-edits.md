# characters-003　並行編輯與儲存時機

**現行方案 003**　決策日期 2026-11-03　·　[決策索引](../README.md)

**適用範圍**　角色設定頁、個性輸入、外部編輯

## 現行決策

即時保存，逐欄比較喚醒快照、本地值及磁碟值。可合併的異動一起提交，同欄位相異變更中止並保留磁碟內容。

## 背景與採用理由

離開輸入欄位時可能漏存，整檔比對又會把互不相關的兩次編輯當成衝突。

## 替代方案與影響

延遲儲存減少寫入但有遺失窗口。三方合併須保留基準並向使用者呈現無法合併的衝突。

## 方案沿革

下表保留原決策摘要。現行適用條件見上文。

| 序號 | 版本 | 狀態 | 決策日期 | 當時記錄 |
| --- | --- | --- | --- | --- |
| 1 | 003 | 現行 | 2026-11-03 | 即時儲存。比較喚醒快照、本地修改與磁碟內容。不同欄位可以合併，同欄位異動不一致時提示衝突，保留磁碟版本。 |
| 2 | 002 | 已取代 | 2026-10-29 | 以整份共用檔的版本判斷是否衝突，未按欄位合併。 |
| 3 | 001 | 已取代 | 2026-07-29 | 個性輸入等待 500 毫秒後才儲存。 |

## 實作與驗證

已驗證並行編輯和注入寫入失敗。不能據此推定任意數量實例的吞吐量。

實作見[`src/main/characterStore.ts`](../../../../src/main/characterStore.ts)、[`src/main/characters.ts`](../../../../src/main/characters.ts)。

驗證依據見[`scripts/test-characters.mjs`](../../../../scripts/test-characters.mjs)、[`scripts/test-main-modules.mjs`](../../../../scripts/test-main-modules.mjs)。

歷史依據見[33. 個性輸入框失焦漏存——獨立視窗吃不到 change 事件 · L496](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L496)、[33. 個性輸入框失焦漏存——獨立視窗吃不到 change 事件 · L501](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L501)、[61. 共用角色、各世界獨立啟動與多專案 · L1047](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L1047)、[63. 角色設定即時儲存與參數說明 · L1061](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L1061)。
