# 日式箱庭非結構物件素材化｜雙人分工計畫

<n-text g hg bold>第 1 版已由屋主確認。</n-text> 屋主親自交接給 B。B 在共用紀錄回覆接手後，才算完成交接。實際進度以共用紀錄和逐件分工表為準。

[逐件分工表](asset-assignment.csv) · [共用溝通紀錄](agent-log.md)

## 1. 已確認的範圍、拆分尺度與分工

1. **範圍**　納入一樓、二樓、兩座露台、緣側、庭園和溫泉。可獨立拿走、替換、隱藏或有獨立動作的物品，各有可編輯的單件。每套另保留組合。
2. **拆到哪裡**　瓷盤和兩片西瓜拆成三件，瓜籽與瓜皮留在各片。鞋櫃、每隻拖鞋可分選，另提供成雙組合。書可逐本抽出，另提供整排。草以一叢、串燈以可重用的一串為單位。縫線、螺絲、葉脈等隨本體。
3. **分工**　A 是建立本計畫的 Agent，負責一樓室內、緣側和最終整合。B 是屋主另行交接的 Agent，負責二樓及戶外。兩人都做拆件與驗收。

## 2. 初次盤點與交接基準

初次盤點於 2026-12-30 00:27 UTC，在 `~/PycharmProjects/3D-pet/worktrees/blender-adjustments` 以 Blender 5.3.1 讀取。分支 `codex/blender-adjustments`，HEAD `00da43a`，有未提交及未追蹤工作。主檔 SHA-256 前 12 碼為 `6feded4dae77`。

1. 主檔有 449 個物件。369 個網格扣除攝影棚背景後，368 個都已有單件。另有 56 個組合。424 筆的檔案與縮圖都存在，素材檔雜湊符合索引。這些數字含建築物，組合與單件會共用成員。
2. 仍有多件東西合成同一網格。分工表先列 13 件優先拆分、17 件檢查混件、60 件結構檢視、276 件單件驗收、54 件組合驗收、4 筆先比對。這是派工起點，尚未逐件驗收。新發現的物件另列，沿用原區域負責人。
3. <n-text hr bold>先保留兩版露台椅墊。</n-text> 房屋裡的 `2f_lounger_l_pad`、`2f_lounger_r_pad` 和素材庫的外觀簽章不同，連帶左右兩組躺椅共四筆。B 比對房屋、單件與組合並附同角度圖。A 確認差異原因，再處理這四筆。若兩種外觀都有人改過，請屋主選版。
4. 盤點時工作樹仍有變動。啟動時重新核對主檔、素材索引、未儲存編輯及新增物件，先在紀錄補上差異。現有電視、主機、手把、街機等工作皆保留。

交接時於 2026-12-30 00:37:19 UTC 再次核對。兩份房屋主檔與素材庫索引來源一致，主檔 SHA-256 前 12 碼已更新為 `20c94435fbc5`。424 筆的 ID、名稱、區域、成員與路徑不變，兩張露台椅墊仍待比對。詳見共用紀錄 `A-20261230-003719`。

## 3. 每一區由誰處理

| 序 | 批次 | 負責 | 單件／組合 | 區域與優先工作 |
|---|---|---|---|---|
| 1 | A1 | A | 46／4 | 緣側、茶室、廚房。先拆西瓜盤，再處理茶櫃與 18 件茶器、壁龕的掛軸與花器、檯面設備。 |
| 2 | A2 | A | 49／4 | 玄關、音樂室、更衣、沖洗與湯前廊道。鞋櫃與 12 雙拖鞋、黑膠櫃與唱機、毛巾架和毛巾。 |
| 3 | A3 | A | 51／12 | 一樓共用區、樓梯及固定構件的附掛物。五盞提燈分件，核對暖簾和活動門。 |
| 4 | B1 | B | 47／11 | 書房、臥室、電玩室。先拆側桌和椅子、紙、書、燈，再處理書架、畫架、床頭燈、海報及設備。 |
| 5 | B2 | B | 67／14 | 兩座露台、二樓共用區。先比對椅墊，檢查吊椅、燈具、植栽、茶具及門窗活動件。 |
| 6 | B3 | B | 108／11 | 庭園、玄關參道、側庭、魚池、溫泉。先拆飛石、下草和砂紋，再核對竹林、池岸、魚、浮葉、酒器與毛巾。 |

A 共 166 筆，另負責共用程式和發佈檔整合。B 共 258 筆，含大量已分件的落葉、池石與重複物件。B3 包含名稱以 `1f_` 起頭的戶外物件，依分工表判定。各自完成後由對方覆核。

## 4. 結構及互動邊界

1. 原位保留地基、梁柱、固定牆、樓板、固定地坪、屋頂、樓梯、固定窗框門柱及固定池體。既有結構素材照留。逐件檢查是否混入燈飾、掛畫、器皿或植栽，把附屬物取出。
2. 家具、家電、五金設備、可移動席墊、拉門活動件、燈具、動植物、道具及水面效果都要列帳。跨越建築開孔的設備保留原孔位及定位。無法判定的項目記錄候選範圍和圖，先做其餘物件。
3. 相機、攝影棚、純定位點和巡迴路徑保留為場景輔助物件。燈具配套光源、鉸鏈、驅動器、形狀鍵與特效，在組合及房屋中保留功能。單件不留失效的外部引用。
4. 每件保留既有外觀、尺寸、位置、朝向及可用的舊 ID。例為 `1f_watermelon` 可留給盤子，兩片另取唯一英文 ID，建立整盤組合。若舊 ID 已有外部用途，先核對引用、記錄原件對應及相容方案。不順便重設計家具。

## 5. 交接與避免覆寫

1. **交接啟動**　以本工作樹 `docs/sessions/house-assets/` 下的三份文件為準。屋主把計畫交給 B，B 先讀 `AGENTS.md`、`docs/sessions/blender-asset-sync-handoff.md`、`tools/README.md`，再讀紀錄並回覆。B 若已有進行中工作，先列出占用檔案與最新版本，雙方協調後才改重疊處。
2. **各做一個範例**　A 做西瓜盤，B 做書房側桌。交付同角度前後圖、拆開圖、單件、組合、舊新 ID 對照和驗證結果。互相試開，確定拆分尺度一致後分區繼續。
3. **分開製作**　各自在自己的專屬模組和獨立輸出目錄工作。暫存試作使用 `tmp/cache-for-ai/house-assets/A/` 與 `B/`，可供屋主看的圖片放 `tmp/house-assets-review/批次/`。不在監看的素材庫直接試作。已追蹤的程式在本工作樹原檔修改。大批建置與渲染交錯排程，同時一項、最多 8 個工作單元。
4. **共用檔單人寫入**　A 統一接回 `tools/pet-house/build.py`、`tools/pet-house/build_asset_library.py`、平面圖、房屋主檔、整體輸出及正式素材庫。B 交付區域模組、入口、成員、依賴和圖，不同時覆寫共用檔。需交棒時先在紀錄明列檔案，原負責人回覆釋出才交接。A 維護分工表，兩人共同追加溝通紀錄。
5. **分批整合**　A 比對最新檔與開工基準。若主檔或來源被改，保留兩邊並先處理不衝突的項目。在空目錄重建候選庫，從候選版驗收後再同步核准批次。現有外掛能更新外觀，新物件、父子關係及控制必須接回建屋流程。先保留受影響的本機原件與清單，失敗只還原該批，避免覆寫後來的編輯。

## 6. 完成與核對

1. 分工表每列有處理結論和依據。拆件記錄原 ID → 新 ID、單件路徑、組合、負責人、驗證圖及覆核結果。新增物件追加列，未確認項目保持開放。結構及保留整體者寫明原因。
2. 每件可從圖鑑搜尋及在新場景附加。測試選取、移動、旋轉、隱藏及替換，確認原點合理、底面完整、貼圖已封裝。重用同款的多個實例需個別可選，修改一份不應意外改動其他份。
3. 組合與主檔測試代表性互動。抽一片西瓜不帶走盤，整組移動能帶齊兩片。吊椅支架不動、軟墊隨籃。魚獨游、杯盤可移、抽取飲料、洗衣機開合、筆電及電視切換都要可用。確認座位與路徑未移位。
4. 比對房屋前後圖、場景物件、動畫與圖鑑。核對主檔 `docs/design/pet-house-diorama.blend`、`models/pet-house/pet-house.blend`、GLB、單件、組合、縮圖、`manifest.json` 與 `index.html`。重開讀回，抽驗一次素材修改與重建。未授權的其他修改保持原狀。
5. 每批交付結果由對方核對，兩人把問題、回覆和驗收證據留在共用紀錄。最終列出已拆、原已獨立、結構保留、未驗證和衝突數。未決項目清零後才報全屋完成。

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
