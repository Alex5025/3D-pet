# 待學習清單（Learning Backlog）

此目錄用於記錄開發過程中遇到、希望後續深入研究與複習的技術主題與筆記。

## 主題清單

- [ ] **SQLite 交易一致性與 Journal 模式**：`DELETE`（Rollback Journal）vs. `WAL`（Write-Ahead Logging）的底層運作，以及 `ATTACH` 跨庫原子提交（Master Journal）的保證與限制。
- [ ] **SQLite WAL 模式（Write-Ahead Logging）**：`-wal` 與 `-shm` 檔案角色、為何能實現讀寫並行、Checkpoint 回寫主檔時機，以及為何不適用於跨庫 `ATTACH` 原子交易。
- [ ] **SQLite 檔案鎖與獨佔鎖（Exclusive Lock）**：共享鎖（Shared）、保留鎖（Reserved）、待決鎖（Pending）與獨佔鎖（Exclusive）的狀態轉換；多行程同時存取時為何會觸發 `SQLITE_BUSY` 逾時而非無限排隊等待，以及 `busy_timeout` 的行為。
- [ ] **跨平台桌面應用程式資料目錄權限**：macOS App Bundle 簽章機制與 `~/Library/Application Support/`、Windows UAC／VirtualStore 與 `%APPDATA%` 的差異。
