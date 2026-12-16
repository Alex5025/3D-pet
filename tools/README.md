# 離線資產處理工具

此目錄存放不參與 Electron 主程式建置與執行的離線模型／動作處理工具。所有工具腳本納入 Git 版控；產出的版權模型、動作檔與 Python 虛擬環境由 `.gitignore` 忽略。

## `vrm-convert/` — Blender 與 VRM 模型轉檔／後製腳本

| 檔案 | 用途 |
|---|---|
| `blender-pmx-import.py` | 透過 Blender `mmd_tools` 匯入 MMD `.pmx` 模型（含網格、骨架與表情 morph）。 |
| `blender-pmx-to-vrm.py` | 將匯入後的 PMX 骨架對映至 VRM humanoid 並匯出為 VRM 0.x。 |
| `blender-arp-to-vrm.py` | 將 Auto-Rig Pro（ARP）骨架的 Blender 場景清理並匯出為 VRM 1.0。 |
| `vrm0-fix-mmd-materials.mjs` | 修復 `mmd_tools` 匯出 VRM 0.x 時貼圖誤接在 `emissiveTexture` 的問題，改接 `baseColorTexture` 並套用 MToon 材質。 |
| `vrm-enrich.mjs` | 為 MMD 轉製的 VRM 0.x 補齊表情映射與 Spring Bone 物理設定。 |
| `vrm1-add-springs.mjs` | 依骨骼名稱模式為 VRM 1.0 自動補上 `VRMC_springBone` 物理鏈與頭／腿部碰撞體。 |

## `extract-yourmom/` — Unity 遊戲資產抽取工具

完整流程與環境安裝說明見 [EXTRACT-GUIDE.md](../docs/EXTRACT-GUIDE.md)。

| 檔案 | 用途 |
|---|---|
| `peek.py` | 檢視 Unity 資產包內的物件類型與名稱清單。 |
| `listclips.py` | 列出 Unity 資產包中的所有 `AnimationClip`，標記是否為 humanoid 與長度。 |
| `build_vrm.py` | 從 UnityFS AssetBundle 重建 VRM 1.0 模型（處理座標系與蒙皮網格）。 |
| `build_vrma.py` | 將 Unity humanoid muscle 動畫轉成 VRMA（`VRMC_vrm_animation` 1.0）動作檔。 |
| `cdp-shot.mjs` | 透過 Chrome CDP 控制 `vrmtest.html` 自動切換模型並截圖驗證。 |
