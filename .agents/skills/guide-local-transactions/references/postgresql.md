---
metadata:
  version: "1.0.0"
  updated_at: "2026-12-14T22:08+00:00"
  source: "交易控制規範.md"
  source_version: "1.4.4"
---

# PostgreSQL

1. 【必要】一般寫入採 `READ COMMITTED` 配合更新保護，多查詢一致快照採唯讀 `REPEATABLE READ`，跨列不變條件採 `SERIALIZABLE` 並支援重試。
2. 【必要】語句、鎖等待、閒置交易的時限及批次例外見[資料庫逾時](../../shared/references/project-settings.md#資料庫逾時)。
3. 【必要】SQLSTATE `40001`、`40P01` 分別為序列化失敗、死結，`55P03` 視取鎖情況判斷是否重試，`23505` 為唯一約束衝突。PgBouncer 交易模式排除連線級設定、工作階段 advisory lock 與長駐通知監聽。
