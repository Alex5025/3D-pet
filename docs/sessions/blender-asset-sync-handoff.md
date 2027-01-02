# 3D-pet 日式箱庭｜Blender 素材庫與房屋同步交接

交接日期為 2026-12-29。環境為 macOS、Blender 5.3.1。使用者希望能單獨開啟並編輯低面數素材，讓房屋自動讀取變更，並保留擺位與互動。

2026-12-30 完成六批拆件，兩份房屋和素材庫已同步。當時共 989 筆，[現行清冊](house-assets/asset-assignment.csv) 與[驗證紀錄](house-assets/agent-log.md) 持續更新。文末保留交接當時的測試數字。

## 1. 接手先確認工作樹

<n-text hr bold>請在現有的 blender-adjustments 工作樹接手。</n-text> 交接時分支為 `codex/blender-adjustments`，HEAD 為 `00da43a`。當時場景、平面圖與腳本尚未提交。先讀 [AGENTS.md](../../AGENTS.md)，保留現場檔案。

```sh
cd ~/PycharmProjects/3D-pet/worktrees/blender-adjustments
git status --short --branch
git rev-parse --short HEAD
ls -l docs/design/pet-house-diorama.blend models/pet-house/asset-library/{index.html,manifest.json}
```

目前版本已將房屋主檔、GLB、平面圖、建模工具、必要來源與完整素材庫納入 Git。取出此版本後，可從 `models/pet-house/asset-library/index.html` 瀏覽圖鑑，並依下節設定本機素材庫與同步外掛。歷次檢查的暫存圖和影片留在原機。Git 不保留檔案修改時間，若單件與組合對同一成員有尚未同步的編輯，請先在原機確認合併結果。

## 2. 依任務選擇檔案

以下路徑均相對於上述工作樹。

| 序號 | 任務 | 開啟位置 |
|---|---|---|
| 1 | 查看或調整整棟房屋、擺位與朝向 | [房屋設計主檔](../design/pet-house-diorama.blend) |
| 2 | 依中文名稱、分類或 ID 找素材 | [本機素材圖鑑](../../models/pet-house/asset-library/index.html) |
| 3 | 調整一個物件的外觀 | `models/pet-house/asset-library/單件/` |
| 4 | 查看多個零件如何配合 | `models/pet-house/asset-library/組合/` |
| 5 | 修改可重建的配置、結構或互動 | [平面圖](../design/pet-house-floorplan.json)、[建屋程式](../../tools/pet-house/build.py) 及同目錄的 `koi.py`、`milk_fridge.py`、`washer.py`、`parasol.py` |
| 6 | 維護同步、建庫與圖鑑 | [同步外掛](../../tools/pet-house/pet_house_asset_sync.py)、[建庫程式](../../tools/pet-house/build_asset_library.py)、[圖鑑模板](../../tools/pet-house/asset_gallery.html) |
| 7 | 查看建屋輸出 | `models/pet-house/pet-house.blend`、`models/pet-house/pet-house.glb` |

## 3. 修改素材並驗收

1. 從圖鑑按「複製檔案路徑」，在 Blender 開啟原本的 `.blend`。若要同時看房屋和素材，可用兩個 Blender 程序。編輯拖入其他場景的副本不會寫回素材庫。
2. 例如只改第一瓶果汁，開啟 [1f_juice_1.blend](../../models/pet-house/asset-library/單件/冰箱與飲料/1f_juice_1.blend)。[冰箱組合](../../models/pet-house/asset-library/組合/互動道具/1f_buffer_fridge_set.blend)與房屋裡的十五瓶各有獨立網格。跨物件的驅動器在組合或房屋中測試。
3. 保留原檔路徑與物件名稱。修改網格、UV、材質或縮放後，先套用需要的修改器，將外部貼圖打包，再按 `⌘ S` 原地儲存。保留既有形狀鍵名稱及順序。
4. 房屋切到「物件模式」，停止播放並等渲染結束。外掛約每 2 秒檢查一次。房屋未開啟時，下一次開檔會讀入變更。
5. 比對改動前後的造型、材質、位置及相鄰物件。果汁範例可把 `take_out` 從 0 拉到 1 再歸零，確認門會開啟、瓶子可歸位，另外四瓶維持原樣。
6. <n-text hl bold>同步只更新已開啟的房屋畫面。驗收後在房屋按 ⌘ S，才會寫入該份房屋檔。</n-text> 其他素材副本、圖鑑縮圖及既有 GLB 不會跟著改寫。

位置、朝向、父子關係與互動設定由房屋保留。新增、刪除、改名、改變形狀鍵結構或新增動畫，需另外調整主檔與建屋流程。若手動改過房屋擺位且希望日後重建仍保留，請同步檢查平面圖與建屋程式。

## 4. 同步失敗或出現衝突

1. **完全沒有反應**　確認 Blender 偏好設定的「檔案路徑 → 資產庫」有啟用 `3D-pet 日式箱庭`，路徑指向本工作樹的 `models/pet-house/asset-library/`，匯入方式為「附加」。外掛只辨識第 2 節列出的兩份房屋 `.blend`。
2. **找不到同步指令**　本機已安裝「3D-pet 日式箱庭素材同步」。若 Blender 在安裝前就已開啟，先儲存工作再完整重開。換機時從偏好設定的「附加元件」使用「從磁碟安裝」選取同步外掛並啟用。修改專案裡的外掛後，也要更新 Blender 已安裝的副本並重啟。
3. **單件與組合都改過**　同一成員在多個來源有變更時，優先採用最後儲存的來源。若房屋本身也改過同一件造型，預設保留房屋版本。先比較差異，確認要覆蓋時才按 `F3` 搜尋「同步日式箱庭素材」並勾選「衝突時採用素材庫造型」。這會重新檢查整座素材庫。
4. **顏色或互動異常**　先切換「實體 → 色彩 → 紋理」或「材質預覽」。檢查貼圖、物件名稱、未套用的修改器及形狀鍵。拉門測 `slide`，傘測 `open` 和 `detach`，洗衣機測 `door_angle` 和 `running`，錦鯉測擺尾，酒杯測 `take_out`。完整操作見[離線工具說明](../../tools/README.md)。
5. **需要追查比對結果**　`manifest.json` 的 `sha256` 用於辨識變更檔案，`baseline` 記錄建庫時各成員的外觀。房屋場景的 `_pet_house_assets` 記錄上次套用的來源和簽章。直接重寫索引或清除紀錄可能讓同步漏掉變更。

## 5. 重建與輸出

日常修改單件不必重建素材庫。建屋程式從平面圖和程式生成場景，再套用本機素材差異。若生成的造型也已改變，請查看「保留本次建屋版本」訊息。重建不會自動合併主檔裡所有手動編輯。

需要檢查 GLB 時，可在工作樹根目錄執行下列指令。輸出寫入全新暫存目錄，包含測試用房屋、GLB 和低取樣預覽。加上 `--draft` 時只會產生預覽圖。

```sh
mkdir -p /tmp/3D-pet/cache-for-ai
out=$(mktemp -d /tmp/3D-pet/cache-for-ai/house-check.XXXXXX) &&
  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --disable-autoexec -t 6 \
    --python-exit-code 1 -P tools/pet-house/build.py -- --output "$out" --width 1280 --samples 6
```

若需重建素材庫，先保存現有素材與已確認的房屋，再依[建庫說明](../../tools/README.md#日式箱庭素材庫)使用 `build_asset_library.py`，以 `--output` 指向另一個空目錄。比較新舊素材和互動後再決定是否替換。單獨更新圖鑑網頁可用 `--gallery-only`，不會重新算縮圖。

## 6. 交接時的驗證紀錄

1. 已讀回 389 份素材，包含 343 個單件、46 個組合，共 19 類。交接時索引的來源與主檔相符，389 份檔案均符合建庫紀錄。
2. 已在獨立測試房屋開著時替換鞋櫃素材，確認造型與縮放更新、位置不變。另已測試兩端衝突、重複同步、還原，以及錦鯉、冰箱、洗衣機、拉門、遮陽傘與酒杯的互動。
3. 測試重建的 GLB 保留鞋櫃縮放與 64 段動畫。這些數字是交接時的測試紀錄。後續修改請按實際變更重新驗證，交付時說明改了哪份素材、是否儲存主檔，以及是否重新輸出 GLB。

<style>
  /* ===== Base ===== */
  n-text {
    display: inline;
  }

  /* ===== Text Colors ===== */
  n-text[r]      { color: #ef4444; }
  n-text[g]      { color: #22c55e; }
  n-text[blue]   { color: #3b82f6; }
  n-text[purple] { color: #a855f7; }
  n-text[orange] { color: #f97316; }
  n-text[gray]   { color: #9ca3af; }

  /* ===== Font Styles ===== */
  n-text[bold]   { font-weight: 700; }
  n-text[italic], n-text[note], em {
    display: inline-block;
    max-width: 100%;
    font-style: italic;
    transform: skewX(-17.5deg);
    margin-inline-end: 0.15em;
  }

  :is(n-text[italic], n-text[note], em) :is(n-text[italic], n-text[note], em) {
    transform: none;
    margin-inline-end: 0;
  }

  n-text[underline] {
    text-decoration-line: underline;
  }

  n-text[strike] {
    text-decoration-line: line-through;
  }

  n-text[underline][strike] {
    text-decoration-line: underline line-through;
  }

  /* ===== Font Sizes ===== */
  n-text[small]  { font-size: 0.75rem; }
  n-text[medium] { font-size: 1rem; }
  n-text[large]  { font-size: 1.5rem; }

  /* ===== Highlights ===== */
  n-text[hl] { color: #422006; background-color: #fef08a; }
  n-text[hg] { color: #12372a; background-color: #bbf7d0; }
  n-text[hr] { color: #671b1b; background-color: #fecaca; }
  n-text[hb] { color: #172554; background-color: #bfdbfe; }
  n-text[hp] { color: #401b65; background-color: #e9d5ff; }

  /* ===== Notes ===== */
  n-text[note] {
    color: #6b7280;
    font-size: 0.9em;
    font-style: italic;
  }

  /* ===== Inline Code ===== */
  n-text[code] {
    font-family: monospace;
    background-color: #e5e7eb;
    color: #be185d;
    padding: 2px 5px;
    border-radius: 4px;
  }

  /* ===== Keyboard ===== */
  n-text[kbd] {
    font-family: monospace;
    border: 1px solid #9ca3af;
    border-radius: 4px;
    padding: 2px 5px;
  }
</style>
