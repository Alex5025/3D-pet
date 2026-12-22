# 離線資產處理工具

此目錄存放不參與 Electron 主程式建置與執行的離線模型／動作處理工具。所有工具腳本納入 Git 版控；產出的版權模型、動作檔與 Python 虛擬環境由 `.gitignore` 忽略。

## `pet-house/` — 日式雙層箱庭

可直接用 Blender 5.3 開啟[箱庭設計原檔](../docs/design/pet-house-diorama.blend)。macOS 若已安裝 Blender，可在專案根目錄執行 `open -a Blender docs/design/pet-house-diorama.blend`。

若要從[定案平面圖](../docs/design/pet-house-floorplan.json)重新產生可編輯的 Blender 場景、GLB 和五張 Cycles 預覽圖（全景、溫泉、樓梯、一樓、二樓），在專案根目錄執行下列指令。macOS 若未將 Blender 加入 PATH，請將 `blender` 換成 `/Applications/Blender.app/Contents/MacOS/Blender`。

```sh
blender -b --factory-startup --python-exit-code 1 -P tools/pet-house/build.py -- --output models/pet-house
```

- 再次執行會覆寫同名成品。手動修改模型後請另存新檔，或指定其他輸出目錄。加上 `--draft --width 1280 --samples 6` 可只算預覽圖。
- 一個單位為一公尺，平面圖的 `(x, z)` 對應 Blender 的 `(X, -Y)`，匯出 GLB 後為 Three.js 的 `(X, Z)`。一樓室內地板高 0.60 m，二樓高 3.60 m。
- 溫泉池的 `polygon` 使用平面圖的絕對座標，`x, z, w, d` 表示池岸的外接矩形。西側溫泉向南延伸至 13.8 m，分隔白牆與中央花園南緣維持在 11.5 m。
- 池畔走道與溫泉區共用 `1f_onsen_yard` 的地面和材質。`1f_onsen_walk` 是保留走道位置與尺寸的空物件。
- 在 Blender 的大綱管理器中可切換屋頂、二樓、庭園和一樓。道具名稱沿用規格 ID。互動點與巡迴路徑存為空物件，預設隱藏，垂直位置供對位參考，未套用角色姿勢。
- GLB 保留基本材質、發光色與物件自訂屬性。程序紋理、攝影棚背景、燈光和相機僅保存在 Blender 原檔。`models/pet-house/` 下的本機輸出由 Git 忽略。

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
