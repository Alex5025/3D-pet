---
metadata:
  version: "1.0.0"
  updated_at: "2026-12-14T22:08+00:00"
  source: "交易控制規範.md"
  source_version: "1.4.4"
---

# SQLite

1. 【必要】資料庫放本機檔案系統。各連線啟用外鍵。忙碌等待值見[資料庫逾時](../../shared/references/project-settings.md#資料庫逾時)。一般情況採 WAL 與 NORMAL 同步，最高耐久需求採 FULL。寫入交易使用 IMMEDIATE 模式，避免延遲升級讀鎖造成無法靠等待解決的 `SQLITE_BUSY`。同程序單一連線或佇列序列化寫入，批內多筆共用交易。
2. 【建議】需要共同提交的資料優先使用同一檔案。
3. 【必要】附加多檔且要求當機後原子一致時，所有檔案採 DELETE 日誌與 FULL 同步，專案規則明列不可改用 WAL。
