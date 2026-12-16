---
metadata:
  version: "1.0.0"
  updated_at: "2026-12-14T22:08+00:00"
  source: "交易控制規範.md"
  source_version: "1.4.4"
---

# 兩階段提交

【必要】同一資料中心、符合[規模與時間限制](../../shared/references/project-settings.md#跨資源協調)，且全部支援預備交易時才適用。由成熟交易管理器協調，決策日誌持久保存並有備份。SQLite、Redis 及多數 HTTP API 無法參與，其後續處理可由提交後的 Outbox 銜接。

【必要】PostgreSQL 的 `max_prepared_transactions` 需大於零，識別碼採 `全域交易編號:參與者` 且小於 200 位元組。`pg_prepared_xacts` 可識別滯留的預備交易，交由恢復作業依決定處理。
