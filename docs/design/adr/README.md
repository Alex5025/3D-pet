---
metadata:
  version: "2.0.0"
  updated_at: "2026-12-21T05:22+00:00"
---

# 3D 桌寵架構決策

從下表依功能找決策。每份文件先說明現行做法與適用範圍，再列選擇理由、代價、沿革、程式與測試依據。共 9 類、52 個主題。

| 序號 | 分類 | 主題數 | 決策 |
| --- | --- | --- | --- |
| 1 | 設定與持久化 | 4 | [設定依生效時間分流](storage/001-settings.md)、[跨資料庫提交](storage/002-cross-database-transaction.md)、[對話保存與回填](storage/003-conversation-history.md)、[持久資料與執行期檔案分離](storage/004-runtime-layout.md) |
| 2 | 角色與共用資產 | 5 | [角色身分](characters/001-identity.md)、[跨工作樹的角色來源](characters/002-shared-store.md)、[並行編輯與儲存時機](characters/003-concurrent-edits.md)、[共用模型與動作位置](characters/004-asset-paths.md)、[預設工作目錄與既有路徑](characters/005-default-workspace.md) |
| 3 | 對話與任務派發 | 6 | [供應商接入方式](agent/001-providers.md)、[任務歸屬與佇列](agent/002-task-ownership.md)、[中控與對話的分工](agent/003-control-panel.md)、[既有對話更新角色指示](agent/004-resume-context.md)、[角色工具的執行邊界](agent/005-pet-tools.md)、[API 對話的工具與續聊邊界](agent/006-api-session.md) |
| 4 | 存取權限與畫面資料 | 7 | [手動圖片與截圖送出](access/001-manual-images.md)、[AI 截圖的權限與留存](access/002-agent-capture.md)、[工具審批責任](access/003-approvals.md)、[Codex 確認請求的處理](access/004-codex-elicitation.md)、[專案沙盒設定的寫入範圍](access/005-sandbox-settings.md)、[外部回覆與連結](access/006-external-content.md)、[API 金鑰與子程序權限](access/007-credentials.md) |
| 5 | 主程序與平台整合 | 4 | [主程序模組邊界](platform/001-services.md)、[跨平台本機通訊](platform/002-local-transport.md)、[重啟與單一實例](platform/003-instance-lifecycle.md)、[取消任務與子程序回收](platform/004-process-cleanup.md) |
| 6 | 視窗與輸入 | 5 | [游標與透明區域互動](windows/001-pointer-hit.md)、[拖放接收與參考資料](windows/002-file-drop.md)、[疊層視窗層級](windows/003-overlay-level.md)、[主顯示器與座標](windows/004-display-coordinates.md)、[桌寵小屋與休眠名單](windows/005-pet-house.md) |
| 7 | 角色渲染與資源 | 7 | [模型與使用者變換](render/001-transforms.md)、[多角色渲染隔離](render/002-renderer-isolation.md)、[功率與更新頻率](render/003-power.md)、[貼圖記憶體](render/004-texture-budget.md)、[動作播放與預設姿勢](render/005-motion.md)、[光源類型與色溫](render/006-lighting.md)、[角色快照的光照與渲染隔離](render/007-snapshots.md) |
| 8 | 介面與語系 | 6 | [語系與字典完整性](ui/001-locales.md)、[切換語言時保留對話](ui/002-locale-switch.md)、[跨視窗視覺設定](ui/003-theme.md)、[桌寵選單責任](ui/004-pet-menu.md)、[設定面板與即時調整](ui/005-settings-preview.md)、[對話狀態、已讀與泡泡尺寸](ui/006-bubble-state.md) |
| 9 | 建置與交付 | 8 | [提交與推送檢查](delivery/001-git-checks.md)、[雙平台交付](delivery/002-desktop-packaging.md)、[安裝與使用者資料隔離](delivery/003-installer-data.md)、[預設資產的交付範圍](delivery/004-bundled-assets.md)、[本機發行包保留方式](delivery/005-local-retention.md)、[驗證及發行設定](delivery/006-release-verification.md)、[渲染與啟動驗證分工](delivery/007-verification.md)、[離線模型及動作轉換](delivery/008-offline-assets.md) |

## 如何判讀

1. **現行**表示採用中的方案。歷史摘要反映當時的文字，實作細節以同頁現行決策與核對範圍為準。**已取代**表示曾採用，**已放棄**表示評估後未採用。證據不足時標為待確認，不以提交時間推測決策日期。
2. 本次以 `f9fcdaf` 為基準。42 個原有主題保留 76 筆既有版本及兩項原未編號的交付規範。另補錄 10 個主題，包含日誌中的設計及後續實作。替代方案欄也說明依現況可推得的取捨，只有有紀錄的方案才列為歷史決策。
3. [開發日誌](../../DEVLOG.md)於 2026-12-21 原址封存，保留內部相對連結，停止追加。原始節號有重複，歷史連結以標題和固定提交的行號定位。日誌開頭的日期範圍未涵蓋後續增補，以各段記錄為準。
4. 相關測試入口供重現。只有明載實測結果的範圍才視為已驗證，程式核對不代表實機測試。操作與資料規範另見[專案指南](../../../AGENTS.md)及[儲存規範](../runtime-storage-spec.md)。

## 維護方式

1. 先找同一決策的主文件。跨領域只維護一份，其他分類可連到它。新增主題時在分類內取下一個三位數檔號，使用小寫英文及短橫線，同步更新索引、總數和分類數。
2. 檔號固定。方案版本在主題內從 001 遞增，不重用。方案變更時保留原文及原日期，更新狀態並記錄新版本的理由、影響和驗證限制。純文字修訂不增加方案版本。
3. 新的架構決策直接更新 ADR。一般除錯、一次性量測及發布流水帳留在對應的測試報告、議題或提交紀錄。若程式與決策不一致，列明差異和待確認事項。
