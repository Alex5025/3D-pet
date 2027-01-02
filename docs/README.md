# 3D 桌寵開發文件

1. [貢獻指南](../AGENTS.md)說明專案結構、驗證方式與提交規範。[代理登記](../agents/README.md#還原本專案登記)說明如何還原本機設定。
2. [架構決策索引](design/adr/README.md)彙整各項現行與歷史決策。系統模組、視窗和 IPC 入口見[系統盤點](SYSTEM-INVENTORY.md)。
3. 資料歸屬與啟動路徑見[儲存規範](design/runtime-storage-spec.md)。[API 模式設計](design/design-api-mode.md)區分已採用與暫緩項目。另見 [Agent Bridge](AGENT-BRIDGE-DESIGN.md) 及[角色設定](CHARACTER-SETTINGS.md)。
4. [模型處理與測試](EXTRACT-GUIDE.md)及[離線工具](../tools/README.md)說明素材準備方式。操作指南見 [Wiki](../wiki/Home.md)。
5. [已原址封存的開發日誌](DEVLOG.md)與[交接摘要](sessions/session-summary-2026-12-06.md)保留歷史背景。其他資料見[學習清單](learning/README.md)、[設計待辦](todos/DESIGN-TODO.md)及[展示待辦](todos/DEMO-TODO.md)。
6. [2027-01-02 日式箱庭高畫質空屋一小時測試與記憶體診斷](sessions/house-assets/performance/20270102-0218-D-high-60/index.html)收錄測試時間、項目、結果、趨勢圖及可離線還原的逐秒紀錄。兩項優化僅在隔離版驗證。

## 開發注意事項

**熱負載目標（非強制）**　桌寵與小屋長時間運行時，盡量讓系統熱狀態維持在正常（`nominal`）或略高（`fair`），避免進入嚴重（`serious`）或危急（`critical`）。此目標供效能調校參考，不列為驗收或發布的硬性門檻。

若觀察到嚴重或危急狀態，建議記錄發生時間、持續時間與測試場景，對照同時段的 CPU、GPU 及其他程式負載。優先排查持續高負載的原因，維持既有畫質與[熱保護機制](design/adr/render/003-power.md)。

[2027-01-02 高畫質空屋一小時測試](sessions/house-assets/performance/20270102-0218-D-high-60/完整測試報告與趨勢圖.html)的 3,593 筆正式取樣中，正常 3,020 筆、略高 573 筆，未觀察到嚴重或危急狀態。
