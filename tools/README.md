# 離線資產處理工具

此目錄存放不參與 Electron 主程式建置與執行的離線模型／動作處理工具。所有工具腳本納入 Git 版控；個人匯入的模型、動作檔與 Python 虛擬環境由 `.gitignore` 忽略。

## `house-interactions/` 箱庭互動試看

[重建與驗證](house-interactions/README.md) · [共用互動程式](house-interactions/run.js) · [版本雜湊](house-interactions/reference.json)

在重新取樣時，請先用本機 B、E 範例檔重建互動頁並完成逐位元核對。以試看說明中的 `page` 指向重建的 HTML，再依序執行下列命令。取樣資料只保留在本機。第一步會載入網頁並執行其中的程式，只使用自行重建的可信檔案。

```sh
frames=$(mktemp -d tmp/cache-for-ai/house-frames.XXXXXXXX)
node_modules/.bin/electron --user-data-dir="$frames/data" tools/house-rigs/capture.cjs "$page" "$frames"
node tools/house-rigs/rooms.cjs "$frames"
node tools/house-rigs/compare.cjs "$frames"
```

完成後由下方的 `index.cjs` 開始，重建播放器、Blender 檔並驗證。若增減情境或演員，需核對清冊和檔案數，移出已退役的輸出。清冊第 2 版沿用 `pairs` 欄名，每組 `clips` 依出場順序包含一至三個角色。煮飯與清洗各一人，分菜與睡覺各三人。餵魚會等角色抵達觀魚區後再觸發。

## `house-rigs/` 小屋專用骨架

[離線圖鑑與使用說明](../models/pet-house/rig-library/index.html) · [共用椅坐](../models/pet-house/rig-library/shared/chairs.blend) · [房間清冊](../models/pet-house/rig-library/catalog.json)

1. 小屋專用的編輯檔、VRMA、清冊和預覽位於 `models/pet-house/rig-library/`。共用姿勢只存一份，`rooms/<平面圖房間 ID>/index.json` 用相對路徑引用。三個挑空區不另建房間。資料不接入已啟用的小屋、桌寵喚醒或角色動作選單。
2. 11 個坐姿由 `shared/seat-specs.json` 定義，左右以角色自身為準。身體、頭和腳的轉角用度數，手腕位置及腿部位移用毫米。先列左側，再列右側。骨架與動作輸出用公尺。範例座高 0.432 m，換角色或座面後需重新確認接觸。
3. 情境動作以各房間已收錄的 VRMA 為來源，原始試作版本見清冊的 `sourceSHA256`。一般重建不需要讀取個人角色、試作網頁或暫存取樣。每次重新製作會覆寫對應的輸出檔，先保留在 Blender 中另外手調的內容。後續編修 VRMA 要同步重建骨架圖鑑和 Blender 編輯檔。
4. 在工作樹根目錄依序執行下列命令。第一步僅在重新計算椅坐時執行，第二步會依小屋動作規格重新產生共用基礎動作與房間索引。驗證會從磁碟讀回 Blender 檔，逐一比對 VRMA 骨骼座標及朝向。最後以專案範例角色驗證載入並更新三視角預覽。

```sh
node tools/house-rigs/seated.cjs
node tools/house-rigs/rooms.cjs
node tools/house-rigs/index.cjs
blender -b --factory-startup -t 6 --python-exit-code 1 -P tools/house-rigs/blender.py
blender -b --factory-startup -t 6 --python-exit-code 1 -P tools/house-rigs/verify.py
node tools/house-rigs/render.cjs
```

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
- 溫泉的檜木浮盆 `1f_floating_tray`、黑漆盤、德利和兩只蛇目盃可分開選取。藍緣盃為 `1f_floating_tray_cup_1`，朱緣盃為 `1f_floating_tray_cup_2`。在各盃的「物件屬性 → 自訂屬性」將 `take_out` 從 0 拖至 1 即可拿起，調回 0 即可放回。酒面跟隨杯身移動。
- GLB 可分別播放 `1f_floating_tray_cup_1_take` 和 `1f_floating_tray_cup_2_take`，兩段可同時播放。停在末幀可維持拿起狀態，倒放至起點可歸位。
- 竹筒流水 `1f_bamboo_spout_stream` 隨竹筒移動，亮紋和落水珠共用一張 128 × 128 貼圖。Blender 播放時間軸即可預覽。GLB 請循環播放 `1f_bamboo_spout_stream_flow`，每輪 0.5 秒。
- 溫泉、錦鯉池與橋下淺溪的亮紋沿水面移動。溫泉池保留岸線及平均水位，池內隨波起伏。Blender 使用「實體 → 色彩 → 紋理」或「材質預覽」觀看波光。GLB 循環播放 `1f_onsen_pool_flow` 與 `1f_koi_pond_flow`。落水點、浮盆、氣泡及兩尾魚的水紋各有「物件 ID 加 `_flow`」的動作，每輪 2.5 秒，可與竹筒流水一起播放。洗衣機內水光沿用 `1f_washer_run`。
- 溫泉的五片浮楓 `1f_onsen_maple_leaf_1` 至 `1f_onsen_maple_leaf_5` 各自保留原點。建屋時 [onsen_maple.py](pet-house/onsen_maple.py) 依水流、葉緣水位與慣性計算漂移和傾斜。開啟 `1f_onsen_pool_set` 或單片浮楓，從第 1 格按空白鍵可預覽 25 秒循環。GLB 同時播放池水與五段「浮楓 ID 加 `_flow`」動畫。
- 庭院石燈籠 `1f_yard_lantern` 和溫泉石燈籠 `1f_onsen_lantern` 預設點亮。在 Blender 選取燈體，於「物件屬性 → 自訂屬性」切換 `power`，各自控制黃銅滑鈕、月窗和 3.4 W 暖光。切到「渲染」檢視可看到地面受光。GLB 播放 `1f_yard_lantern_off` 或 `1f_onsen_lantern_off` 並停在末幀即可熄燈，倒放至開頭可點亮。GLB 保留滑鈕與窗紙明滅，配套點光源只在 Blender 內使用。
- 廚房湯鍋 `1f_kitchen_pot` 的原點位於外底中心，鍋口至內底深 16 公分。在房屋或 `1f_kitchen_pot_set` 選取鍋身，於「物件屬性 → 自訂屬性」調整 `dish`（0 空鍋、1 筑前煮、2 味噌湯）。預設為筑前煮，取消勾選 `lid_open` 可蓋回鍋蓋 `1f_kitchen_pot_lid`。鍋蓋和兩道料理都跟隨鍋身移動。GLB 保留預設狀態和子件，Three.js 可對 `1f_kitchen_pot_chikuzenni` 和 `1f_kitchen_pot_miso` 分別呼叫 `scale.setScalar(1)` 顯示或 `scale.setScalar(0)` 收起。
- 雙口瓦斯爐可選取 `1f_kitchen_counter_stove`，流理台下櫃沿用 `1f_kitchen_counter`。圖鑑搜尋 `1f_kitchen_counter_set` 可取得含檯面、水槽、水龍頭、爐台與吊櫃的整套組合。
- 緣側的橘虎斑 `1f_cat` 採用 [Mint 的 Sleeping Curled Cat](https://mint.gg/free-3d-models/sleeping-curled-cat)（CC0 1.0），可與坐墊 `1f_cat_pad` 分開移動。重建時優先使用 `models/pet-house/sources/sleeping-curled-cat.glb`，若無該檔則從箱庭設計原檔讀取已調整睡姿的模型和內嵌貼圖。
- 衣籃 `1f_basket` 包含籃身、內壁與底板。底層織物 `1f_basket_clothes` 和兩件摺衣可分別選取。要清空衣籃，在房屋或 `1f_basket_set` 選取籃身，勾選「物件屬性 → 自訂屬性 → `empty_basket`」。取消勾選可放回整疊。單按 H 只隱藏選取的那件。在 Three.js，將 `1f_basket_clothes` 的 `visible` 設為 `false` 可隱藏整疊。
- Blender 預設使用「實體 → 色彩 → 紋理」，同時顯示錦鯉斑紋、瓶標和招牌。若保留了舊的視窗設定，在實體檢視右方的下拉選單中將色彩改成「紋理」（Texture）。
- 在「一樓 ・ 拉門與門框」或「二樓 ・ 拉門與門框」選取門框，例如 `1f_tea_shoji_door`。在「物件屬性 → 自訂屬性」調整 `slide`，設為 `-1` 向左推開、`0` 關閉、`1` 向右推開，中間值可停在半開位置。二樓西露台 `2f_terrace_shoji` 是沿外牆滑動的單扇門，範圍為 0 到 1。方向以門框局部 X 軸為準。
- 兩層共 19 組拉門及高窗，37 扇門片分別是門框的子物件。GLB 以 `<門框名稱>_slide_left` 或 `<門框名稱>_slide_right` 播放各扇的推開動作，倒放可關閉。同一組換方向時先關回原位，門框、楣上白牆和浴場暖簾都保持固定。
- 選取冰箱 `1f_buffer_fridge`，在「物件屬性 → 自訂屬性」調整 `door_angle`（0 至 90 度）即可開關玻璃門。選取任一瓶，將 `take_out` 從 0 拖至 1，瓶子會自動移至長凳，拖回 0 可放回原位。通過門框時冰箱會自動開門，完成後恢復手動角度。
- 三層由上到下為牛奶 `1f_milk_1`、咖啡牛奶 `1f_coffee_milk_1`、果汁 `1f_juice_1`，各層編號 1 至 5。十五瓶各有獨立網格，可分別取放。GLB 先播放 `1f_buffer_fridge_open` 並停在末幀，再播放指定瓶子的 `<物件名稱>_take`。反向播放即可放回或關門，移動期間保持門開啟。
- 洗衣機由機身 `1f_washer`、左軸透明門 `1f_washer_door` 和裝飾片 `1f_washer_inlay` 組成，共 700 個三角面。`washer.py` 將待機圖與運轉圖嵌入模型，圓窗與顯示面板共用這兩張圖。
- 在 Blender 切換至「材質預覽」，選取 `1f_washer`，在「物件屬性 → 自訂屬性」調整 `door_angle`（0 至 95 度）。關門後勾選 `running` 並播放時間軸，就能看到衣物翻動、水面起伏和進度燈。開門會暫停運轉，關門後依 `running` 恢復。面板的 `0:38` 是示意時間。
- GLB 預設關門待機。用 Three.js 播放 `1f_washer_open` 一次即可開門（0.75 秒），反向播放即可關門。關門後可循環播放 `1f_washer_run`（2.5 秒），停止該動作即回到待機。GLB 兩段動畫獨立，開門前由使用端停止運轉動畫。
- 錦鯉池的 `1f_koi_pond` 是主池與橋下淺溪共用的平坦水面，`1f_koi_bank` 保留池底與池壁。岸石、水草與浮葉各自獨立，圖鑑搜尋 `1f_koi_bank_set` 可取得整套池岸。規劃游動範圍時請用水面外框，並避開岸石和平台支柱。平面圖的橢圓只涵蓋主池。
- 錦鯉池浮葉 `1f_koi_bank_leaf_1` 至 `1f_koi_bank_leaf_8` 共用一張 512 × 512 貼圖。每片可在 Blender「物件資料屬性 → 形狀鍵」調整 `Press`，0 為平浮，1 為葉心下沉 6 毫米。GLB 保留同名變形目標。日後接角色觸碰時，用葉面三角形判定接觸，避開缺口，依接觸深度調整權重並在離開後回到 0。
- `1f_koi_1` 至 `1f_koi_5` 在 Blender 和 GLB 中各自獨立，原點位於魚身，局部 +X 朝魚頭。第 2、4 條魚的水紋是各自的子物件。每條魚有 388 個三角面，實體檢視依斑紋指定面色，GLB 保留單一材質與頂點色。
- 房屋與 `1f_koi_school_set` 在 Blender 播放第 1 至 600 幀，五尾錦鯉每 25 秒繞回起點。第 1 尾探入橋下，第 2 尾繞西岸，第 3 尾斜穿池心，第 4 尾沿木台游，第 5 尾從浮葉下穿過。單尾素材（含附水紋版本）只保留原地擺尾。
- GLB 同時循環播放各魚的 `_route`（移動與轉向，25 秒）、`_swim`（擺尾，2.5 秒）及第 2、4 尾的水紋 `_flow`。例如 `1f_koi_2_route`、`1f_koi_2_swim` 和 `1f_koi_2_ripple_flow`。若自行控制位置和朝向，停用 `_route` 即可。
- 花園紅楓的樹冠與樹幹保留在 `1f_maple`，苔丘為 `1f_maple_mound`。地上的 22 片落葉集中在「中央花園 ・ 落楓」，物件名從 `1f_yard_maple_leaf_1` 到 `1f_yard_maple_leaf_22`。每片都能以葉柄與葉片的交界為原點單獨移動或旋轉。
- 紅白和傘 `2f_wagasa` 與側庭野點傘共用「黃銅插口與石座」`1f_side_parasol_base`。二樓的 `2f_wagasa_base` 仍可獨立移動或隱藏，編輯網格會同時改到兩層。要分別改造型，可先將該物件的網格設為單一使用者。圖鑑搜尋「和傘圓座」也能找到共用單件。
- 廚房玻璃風鈴在 Blender 播放時間軸時會隨微風輕擺。鈴罩和短冊保留各自的吊點與手動旋轉，每輪 600 格。平時短冊小幅輕擺，第 6 秒與第 18 秒附近各有一陣風。絹線穿過中空玻璃管，短冊連同管身和藍珠一起擺動。短冊沿繩軸轉面，四個形狀鍵控制繞孔擺動與紙尾彎曲，和旋轉共用同一段動作。小屋載入 GLB 時，同步循環播放 `1f_wind_chime_flow` 與 `1f_wind_chime_strip_flow`，每輪 25 秒。
- 側庭野點傘 `1f_side_parasol` 和石座 `1f_side_parasol_base` 可分開選取。石座藏在木棧台下，黃銅套管穿過板面，插口露出 1.9 公分。選取傘後，在「物件屬性 → 自訂屬性」調整 `open`（0 收合、1 撐開）。將 `detach` 從 0 拖到 1，傘會收合並直立放進竹牆邊的木製收傘筒 `1f_side_parasol_holder`。調回 0 即可裝回，並恢復 `open` 設定的開度。
- GLB 預設撐開。播放 `1f_side_parasol_close` 並停在末幀即可收傘，再播放 `1f_side_parasol_detach` 可將傘收入木筒。先倒放收納動作即可裝回，接著倒放收傘動作可撐開。
- **側庭散步**　打開「05 ・ 互動定位與巡迴路徑」集合，選取圓形定位點 `spot_side_garden`，在「物件屬性 → 自訂屬性」拖動 `walk`。1 至 6 踏石、7 撥草、8 台前、9 上台、10 傘下休息，往回拖可原路返回。定位點只標記腳底位置，不會渲染。傘沿木台外側移往竹牆，避開音樂室開口，角色可留在第 10 點休息。
- 側庭的 18 叢下草各有 `brush`，0 為直立、1 為撥開。第 28 叢在房屋中隨定位點靠近自動撥開，離開即回正。單件與組合保留手動控制。GLB 使用同名物件上的 `Brush` 變形目標，接觸時升到 1，離開後降到 0。
- GLB 的 `1f_side_garden_walk` 僅移動 `spot_side_garden`。全程 6 秒，十個落腳點相隔 2/3 秒，角色需跟隨定位點。六塊石頭的 `step_number` 和 `step_local` 提供順序與局部落腳點。木台依序提供 `grass_local`、`approach_local`、`landing_local`、`rest_local`。各座標按 glTF 的局部 XYZ 排列，以公尺為單位，Y 軸朝上。換位後需依各物件的世界變換更新路線。
- **離線試走**　從工作樹執行 `node tools/pet-house/garden/pack.mjs`，以現有 GLB 產生 [側庭互動預覽](../models/pet-house/side-garden.html)。瀏覽器開啟即可點選踏石、草葉、木台和傘。點傘可收進木筒，再點一次裝回並撐開。「原地收合」保留傘桿在台上。點木台不會變更傘的狀態。小貓只出現在預覽中，未新增至房屋或桌面小屋。重建 GLB 後重跑一次即可更新預覽。
- 在 Blender 的大綱管理器中可切換屋頂、二樓、庭園和一樓。道具名稱沿用規格 ID。互動點與巡迴路徑存為空物件，預設隱藏，垂直位置供對位參考，未套用角色姿勢。
- GLB 保留基本材質、發光色與物件自訂屬性。程序紋理、攝影棚背景、燈光和相機僅保存在 Blender 原檔。Git 追蹤 `models/pet-house/` 內的 `pet-house.blend`、`pet-house.glb`、獨立錦鯉模型 `pet-house-koi.blend` 與 `pet-house-koi.glb`、`sources/sleeping-curled-cat.glb` 及 `asset-library/` 的正式素材、分類、清冊、圖鑑與縮圖。其餘渲染預覽、備份與暫存檔留在本機。

### 日式箱庭素材庫

[逐件分工表](../docs/sessions/house-assets/asset-assignment.csv) 列出單件、組合、原物件與拆件 ID。[共用紀錄](../docs/sessions/house-assets/agent-log.md) 保留前後圖與互動檢查。建屋時先執行[一樓室內與緣側拆件](pet-house/house_assets_a.py)和[二樓與戶外拆件](pet-house/house_assets_b.py)，再依各物件 ID 套用素材庫中的修改。

二樓的「NEKO CLASH」雙人格鬥街機可在房屋主檔或 `組合/互動道具/2f_arcade_set.blend` 操作。選取機身 `2f_arcade`，在「物件屬性 → 自訂屬性」調整電源 `power` 及畫面 `screen_mode`。機身和螢幕的單件檔可分開編輯。

1. 模式 0 為雙人格鬥，1 為對戰開場，2 為 K.O.。在「實體 → 色彩 → 紋理」或「材質預覽」下按空白鍵播放。角色出招、血條和倒數都是預先繪製的動圖，搖桿和按鍵為模型裝飾。
2. [街機模型](pet-house/arcade.py) 的[胡桃木紋與面板印字](pet-house/arcade/cabinet.png)可與[格鬥圖集](pet-house/arcade/neko-clash.png)分開修改。格鬥圖集八欄八列，每格 512 × 384 像素。格鬥用 30 張，開場及 K.O. 各用 15 張。三種模式各跑 60 格，螢幕合計 120 個三角面。
3. GLB 一次播放一段街機動畫。`2f_arcade_versus` 顯示開場，`2f_arcade_fight` 循環格鬥，`2f_arcade_ko` 顯示擊倒，`2f_arcade_off` 維持黑屏。切換時直接更換動畫，避免混合形狀鍵。

二樓電玩室可在房屋主檔、`組合/互動道具/2f_tv_unit_set.blend` 或整櫃組合 `組合/家具與器物/2f_game_tv_set.blend` 操作電視。薄型面板厚 32 mm，含壁掛架共 63 mm。選取機身 `2f_tv_unit`，在「物件屬性 → 自訂屬性」勾選 `power` 開機。取消勾選會關閉螢幕，房屋內的電視補光也會熄滅。

1. `screen_mode` 可選 0 海岸列車、1 海洋紀錄片、2 雙人闖關、3 雙人賽車、4 開機動畫。用「實體 → 色彩 → 紋理」或「材質預覽」觀看，從第 1 格按空白鍵播放。開機動畫在第 31 格停留於海岸列車首圖，時間軸循環後會重播。節目和遊戲皆為離線模擬動圖。
2. 電視與筆電共用 [screen_atlas.py](pet-house/screen_atlas.py) 切換畫格。[電視圖集](pet-house/television/tv-programs.png) 為八欄八列，每格 512 × 288 像素，共使用 60 格。螢幕共用一個材質，只有 120 個三角面。
3. GLB 的 `2f_tv_off` 維持黑屏，`2f_tv_boot` 播放一次。`2f_tv_travel`、`2f_tv_ocean`、`2f_tv_coop` 與 `2f_tv_race` 依序對應兩個節目及兩款遊戲，可循環播放。每次只播放一段電視動畫，切換時避免混合形狀鍵。

電視櫃上的兩套遊戲機位於「組合／家具與器物」。[模型](pet-house/consoles.py) 的比例參考 [PS5 薄型主機](https://blog.playstation.com/2023/10/10/new-look-for-ps5-console-this-holiday-season/) 和 [Switch 2](https://www.nintendo.com/jp/hardware/switch2/specs/index.html) 的官方規格，依箱庭風格簡化並放大至約 1.28 倍。

1. `2f_ps5_set.blend` 內的直立主機 `2f_ps5`、兩支控制器 `2f_ps5_pad_1`、`2f_ps5_pad_2` 及藍色遊戲盒組可分別移動。
2. 在 `2f_switch2_set.blend` 選取 `2f_switch2`，沿 Z 軸上提 0.19 m 即可離開底座。兩支 Joy-Con 2 會隨掌機移動，可單獨選取 `2f_switch2_joycon_l` 和 `2f_switch2_joycon_r` 往左右抽出。底座 `2f_switch2_dock` 和紅色遊戲盒組各自獨立。

二樓圓窗矮桌 `2f_low_desk`、筆電 `2f_laptop` 與馬克杯 `2f_study_mug` 可各自移動。拿鐵 `2f_study_coffee` 跟隨杯身，隱藏後就是空杯。圖鑑可搜尋 `2f_low_desk_set` 開啟整桌，或搜尋 `2f_study_mug_set` 單獨查看杯子與咖啡。建屋時 [study_desk.py](pet-house/study_desk.py) 會將 [study](pet-house/study/) 裡的圖案打包進模型。

要操作完整筆電，請開啟 `組合/互動道具/2f_laptop_set.blend` 或房屋主檔，選取機身 `2f_laptop`。單件檔分別提供鍵盤機身、上蓋和顯示面，跨物件的控制保留在組合中。

1. 在「物件屬性 → 自訂屬性」調整 `lid_angle`，0° 闔蓋，102° 為預設開度，最大 112°。取消勾選 `power` 可關閉螢幕。開度小於等於 4° 時自動熄屏，重新打開仍保留原設定。
2. `screen_mode` 可選 0 富士山桌布、1 橘貓直播、2 旅遊網頁、3 程式編輯器、4 開機。從第 1 格播放時間軸，使用「實體 → 色彩 → 紋理」或「材質預覽」觀看。開機進度在第 33 格切回桌布，時間軸循環後會重播。畫面皆為離線模擬。
3. [laptop_display.py](pet-house/laptop_display.py) 用六個形狀鍵切換原桌布與 `screen-atlas.png` 內的 60 格動圖。顯示面共 122 個三角面。更換圖集時沿用八欄八列，每格 512 × 320 像素，左右各留 8 像素、上下各留 5 像素。
4. GLB 預設開蓋並顯示桌布。`2f_laptop_close` 正放闔蓋、倒放開蓋。螢幕動作擇一播放，`2f_laptop_off` 維持黑屏，`2f_laptop_boot` 播放一次，`2f_laptop_live`、`2f_laptop_browse` 與 `2f_laptop_code` 可循環。停止螢幕動作即回桌布。使用端闔蓋時另切到黑屏，換畫面時直接切換，避免混合形狀鍵。

1. 在 Blender 的「資產瀏覽器」選取「3D-pet 日式箱庭」。若尚未註冊，在「偏好設定 → 檔案路徑 → 資產庫」加入 `models/pet-house/asset-library/`，匯入方式選「附加」。也可開啟該目錄的 `index.html`，依中文名稱、物件 ID 或分類查找獨立檔案。
2. 「單件」對應一個模型，可直接編輯網格。跨物件的驅動器只在「組合」中保留，例如洗衣機的門與顯示面板。開啟組合的 `.blend` 可直接選取零件，拖進其他場景時若需編輯零件，請取消「實例化集合」。
3. 若要從素材庫單向更新房屋，在 Blender 偏好設定的附加元件中，從磁碟安裝並啟用 [3D-pet 日式箱庭素材同步](pet-house/pet_house_asset_sync.py)。它只監看上述同名資產庫所在工作樹的 `docs/design/pet-house-diorama.blend` 與 `models/pet-house/pet-house.blend`。關閉附加元件即可停用自動同步。
4. 從「複製檔案路徑」開啟素材庫原件，修改後原地儲存。請保留物件名稱，先套用修改器。主檔在物件模式、停止播放後約每 2 秒檢查一次，重開也會讀取。同步網格、UV、材質及縮放，保留物件位置、轉向、父子關係與互動。新增、刪除物件或改變形狀鍵結構需另行處理。
5. 單件與組合可各自編輯，只更新與建庫版本有差異的成員。同一物件在多份來源都有變更時，採最後儲存的檔案。若房屋也修改過同一件造型，預設保留房屋版本。要改用素材庫版本，按 F3 搜尋「同步日式箱庭素材」並勾選「衝突時採用素材庫造型」。
6. 外掛不會自動儲存房屋，確認後按 ⌘ S 或 Ctrl S。重新執行建屋流程時也會套用已儲存的素材，再輸出 GLB。其他素材副本、離線圖鑑縮圖與既有 GLB 不會隨編輯自動改寫。
7. 圖鑑、縮圖和模型留在本機，移除工作樹前請保留自行修改的檔案。以下指令從最新儲存的主場景建立素材庫。輸出目錄已有檔案時，請用 `--output` 指定另一個空目錄。

```bash
blender -b --factory-startup --disable-autoexec -t 6 --python-exit-code 1 -P tools/pet-house/build_asset_library.py
```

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
