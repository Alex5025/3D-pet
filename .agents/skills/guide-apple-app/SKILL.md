---
metadata:
  version: "1.2.0"
  updated_at: "2026-12-14T22:25+00:00"
  source: "Apple App 開發與發佈規範.md"
  source_version: "1.0.0"
name: guide-apple-app
description: 查閱 Swift／SwiftUI 分層、併發、記憶體、Release 封存、TestFlight 與 macOS 直接發佈證據。
---

# Apple App 開發與發佈指南

**適用**　macOS、iOS、iPadOS 的新增或修改功能與交付驗收。

**不涵蓋**　平台授權申請及跨平台的通用測試規則。

**調用範圍**　只提供設計及發佈判準，不建置、簽署、送審或上架。

規則衝突或依據不足時，見[通用優先順序與判定狀態](../shared/references/interpretation.md)。

## 介面與狀態

1. 【必要】View、畫面狀態與協調、領域邏輯、資料存取分層。SwiftUI 畫面以聲明方式表達狀態，網路、資料庫與檔案 I/O 由相應邊界負責。
2. 【必要】`@State`、`@Observable` 等狀態擁有者與唯讀傳遞分開，同一狀態有單一來源。時鐘、網路、Keychain、檔案與感測器透過協定或明確介面注入。
3. 【必要】跨平台共用核心邏輯，視窗、選單列及觸控等差異集中在平台適配層。僅採公開 API，避免反射或動態符號依賴私有框架。
4. 【必要】正式程式碼以可選綁定及錯誤傳遞處理失敗，強制解包、強制嘗試或強制轉型限編譯期或架構確實保證的少數情境。

## 併發與資源

1. 【必要】UI 狀態由 `@MainActor` 隔離，共用可變狀態由 actor 管理，跨隔離資料符合 Sendable。不得無依據以 `@unchecked Sendable` 或不安全隔離例外壓掉警告。大型 I/O、同步網路、密集查詢及推論不可阻塞主執行緒。
2. 【必要】畫面消失時任務可取消，耗時工作定期確認取消並釋放資源，避免失去管理的 detached 任務。
3. 【必要】逃逸閉包、委派與跨物件回呼以弱參考避免循環，開發期由 Instruments 的 Leaks、Allocations 確認。圖像與媒體按顯示尺寸降採樣並限制快取，減少輪詢及背景喚醒。
4. 【必要】領域邏輯與狀態轉換可用 Swift Testing 或 XCTest，關鍵啟動與操作的 UI 測試應能在離線模擬器穩定通過。通用驗證標準見[測試可靠性](../guide-testing/references/reliability.md)。
5. 【建議】結構化併發優先，採 async／await、TaskGroup 或 SwiftUI `.task` 對應工作生命週期。

## 按需查閱

只查與當前問題有關的段落，取得判準後即可停止。

1. 查版本、封存、簽章、公證、TestFlight 或 Gatekeeper 證據，見[發佈證據](references/release.md)。
