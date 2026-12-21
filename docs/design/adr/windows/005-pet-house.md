# windows-005　桌寵小屋與休眠名單

**現行方案 001**　決策日期 2026-12-21　·　[決策索引](../README.md)

**適用範圍**　macOS 與 Windows 的休眠角色

## 現行決策

在主螢幕工作區右下角建立透明、滑鼠穿透且不搶焦點的小屋。macOS 使用 desktop 類型，Windows 使用普通非置頂視窗。名單只送休眠角色，模型請求限小屋主框架。喚醒後移出名單。

## 背景與採用理由

舊版僅在 macOS 建立小屋，Windows 的休眠名單沒有接收視窗。休眠角色也不該占用原桌面互動視窗。

## 替代方案與影響

共用兩平台的桌面視窗類型無法提供一致行為。Windows 可能被其他視窗覆蓋。小屋另載入模型，因此休眠不等於零 GPU 用量。

## 方案沿革

本次首次獨立編號為 001。編號起點不代表功能首次上線。

## 實作與驗證

本機已驗證 Electron 休眠、模型取得及喚醒，多寵與螢幕變化靠模擬。Windows 原生穿透和焦點仍待實測。

實作見[`src/main/petHouse.ts`](../../../../src/main/petHouse.ts)、[`src/renderer/petHouse.ts`](../../../../src/renderer/petHouse.ts)、[`src/main/characterStore.ts`](../../../../src/main/characterStore.ts)。

驗證依據見[`scripts/test-main-modules.mjs`](../../../../scripts/test-main-modules.mjs)、[`scripts/verify-storage-startup.mjs`](../../../../scripts/verify-storage-startup.mjs)。

Windows 支援見[合併紀錄](https://github.com/Alex5025/3D-pet/pull/5)。
