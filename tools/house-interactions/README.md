# 箱庭互動試看

共用頁由 `run.js`、`template.html` 和 `clips.json` 建立。共 21 組角色互動、104 段物件動作。共用頁的暖桌倒茶使用 `kyusu.js` 的朱泥橫手急須及茶濾。以 `#tea` 查看全程，或用 `#item-tea-3.43` 定格出水。書房和急須的早期獨立試作保留在 `trials/`。這些工具在本機離線使用，建置桌寵時不會引入。

## 備份審核進度

1. 左欄的勾選會自動保存在目前瀏覽器。按「匯出進度」可下載附時間的 JSON 檔，一次備份角色互動與物件動作的全部勾選，包含搜尋時未顯示的項目。
2. 按「載入進度」選擇備份，核對兩類要補勾的筆數，再按「合併進度」。現有勾選會保留，重複項目與已不存在的動作會略過。若之前手動取消過某一筆，合併含該筆的舊備份會重新勾選它。
3. 備份只含格式、版本、匯出時間與動作 ID。待補互動清單的構想、角色模型、播放位置不在其中。瀏覽器若顯示無法儲存的警告，請在離開頁面前先匯出。

## 重建與驗證

1. 在工作樹根目錄使用專案鎖定的 Node 套件和 Python 3.10 以上版本。輸出到空目錄。預設每個席位都使用 Git 內的 AvatarSample_A，開啟後可分別替換角色。
2. 要重現驗收版本，另行提供當時使用的 AvatarSample_B 和 AvatarSample_E。第三席由 E 擔任。加上 `--check` 時會核對 `reference.json` 的三份 SHA-256，需使用相同的角色、套件與壓縮環境。
3. 產生的 HTML 會內嵌本機角色，請勿提交或散布。個人勾選與文字存在原檔所在瀏覽器，重建不會攜帶或清除這些資料。

```sh
dest=$(mktemp -d tmp/cache-for-ai/house-preview.XXXXXXXX)
python3 tools/house-interactions/build.py "$dest"
page="$dest/日式箱庭－雙人VRM動作預覽.html"
node_modules/.bin/electron --user-data-dir="$dest/test1" tools/house-interactions/verify.cjs "$page" "$dest/test1"
node_modules/.bin/electron --user-data-dir="$dest/test2" tools/house-interactions/verify-inventory.cjs "$dest/INT-21-A/待補互動.html" "$dest/test2"
```

以自備角色檔重建時，先將 `VRM_B`、`VRM_E` 指向本機檔案，再將上述 Python 命令改為下列命令。

```sh
python3 tools/house-interactions/build.py "$dest" --actor-b "$VRM_B" --actor-c "$VRM_E" --check
```

## 版控範圍

1. 小屋沿用 `models/pet-house/pet-house.glb`。`adjustments.json` 只記錄試看版變動的節點、存取器及緩衝區索引。`positions.bin` 按索引順序保存各段內容。套用前後都驗證雜湊，模型來源更新時需重新核對差異。
2. 待補清單涵蓋 86 組共 652 件。縮圖來自素材庫，協作頁在建置時讀取本工作樹的協作簿。舊驗收資料夾在本機保存。
3. 角色骨架、髖部位移和時間軸以 [骨架庫](../../models/pet-house/rig-library/index.html) 為準。物件狀態、逆運動學、走位與動作切換由試看程式處理。重新擷取流程見 [工具說明](../README.md)。
