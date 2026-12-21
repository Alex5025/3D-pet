# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with this repository.

## 唯一主規則來源

本專案所有目錄結構、執行期資料隔離（`runtime_data` / `characters.sqlite` / `history.sqlite`）、平台實證知識、建置與測試指令、以及程式風格規範，統一維護於根目錄的 **[AGENTS.md](AGENTS.md)**。

開始任何修改前，請先完整閱讀 `AGENTS.md`，並嚴格遵守其中的：
- 根目錄白名單與目錄放置規則（`src/`、`scripts/`、`tools/`、`docs/`、`archives/`、`runtime_data/`）
- 開發版與安裝版資料隔離原則
- `pixiv/three-vrm` 官方範例對照與「平台實證知識（勿改回去）」
- 變更對應的測試與檢查指令（`typecheck`、`build`、`check:i18n`、`check:secrets`、`test:*`）

## 額外設計文件入口

- 系統模組盤點：[docs/SYSTEM-INVENTORY.md](docs/SYSTEM-INVENTORY.md)
- API 模式與資料分層設計：[docs/design/design-api-mode.md](docs/design/design-api-mode.md)
- 離線資產工具說明：[tools/README.md](tools/README.md)
- [架構決策索引](docs/design/adr/README.md)與[已封存的開發日誌](docs/DEVLOG.md)
