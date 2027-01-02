---
metadata:
  version: "1.0.2"
  updated_at: "2027-01-02T03:46+00:00"
---

# D 版空屋一小時測試與渲染記憶體診斷

<n-text hl bold>已確認渲染程序後段仍緩慢增長。現有證據不足以認定記憶體洩漏，也不能排除小幅洩漏。</n-text>

[開啟 HTML 閱讀首頁](index.html) · [完整測試報告與趨勢圖](完整測試報告與趨勢圖.html) · [記憶體診斷](閱讀/記憶體診斷.html)

[每五分鐘](閱讀/每五分鐘.html) · [每分鐘](閱讀/每分鐘.html) · [逐秒數據](閱讀/逐秒數據.html) · [渲染紀錄](閱讀/渲染紀錄.html) · [原始幀資料](閱讀/原始幀資料.html) · [統計摘要](閱讀/統計摘要.html) · [獨立驗證](閱讀/獨立驗證.html) · [測試計畫](閱讀/測試計畫.html) · [封存說明](閱讀/封存說明.html)

整個目錄可搬移，請保留子目錄結構。用新版瀏覽器開啟 `index.html` 即可離線閱讀，無須啟動服務或解壓。大型表格使用本機 JavaScript 分頁。[原始檔下載](閱讀/封存說明.html#downloads)另列於封存說明。

## 測試時間與條件

2027-01-02，時間均為 UTC。使用 Apple M4、32 GiB，延伸螢幕上的隱藏視窗。高畫質、100% 大小、1547 × 870、4× MSAA、2048 陰影，無寵物，25 段動畫。保留貼圖上傳後釋放解碼副本與固定鏡頭局部重畫，未調整 GPU 或套用到正式檔。

| 序 | 階段 | 起訖時間 | 收錄內容 |
|---|---|---|---|
| 1 | 獨立預檢 | 02:17:55.632 至 02:18:00.903 | 畫面一致性、貼圖與 WebGL 復原 |
| 2 | 完整執行 | 02:18:21.982 至 03:18:55.046 | 3,625 筆，含載入 1 筆、預熱 30 筆及收尾 1 筆 |
| 3 | 正式量測 | 02:18:53.924 至 03:18:53.940 | 3,593 筆，3,600.016 秒，僅統計第 2 項中標為 `steady` 的資料 |

## 測試項目與結果

| 序 | 項目 | 判讀 | 結果 |
|---|---|---|---|
| 1 | 畫面一致性與復原 | 通過 | 預檢 190 幀與原版一致，重解貼圖與 WebGL 復原後雜湊相符 |
| 2 | 空屋連續運行 | 完成 | 3600.016 秒，3,593 筆量測，25 段動畫，無寵物 |
| 3 | 記憶體 | 已量測 | 平均 879.75 MiB，占 2.68%，峰值 950.85 MiB |
| 4 | CPU | 已量測 | 平均 33.79%（單核心基準），占全機 3.38% |
| 5 | GPU | 已量測 | 本實例 Metal 平均 105.19 ms/s，時間占比 10.52%，全機 GPU 平均 58.29%（含其他程式） |
| 6 | 幀率與間距 | 已量測 | 108,000 幀，平均 30.00 FPS，最長間距 48 ms，超過 50 ms 共 0 幀 |
| 7 | 系統熱狀態 | 已量測 | 正常 3,020 筆，略高 573 筆，無嚴重或危急狀態 |
| 8 | 渲染頁面記憶體趨勢 | 待確認 | 第 31–35 分鐘與第 56–60 分鐘相比，程序中位數 +6.41 MiB，JS 已用量中位數 -0.11 MiB。無法判定洩漏 |

本次為單一版本長測，未同步運行原版。CPU 的單核心基準對應活動監視器，Metal 時間占比與全機 GPU 使用率的定義不同。首筆沒有前一筆可計算差值，共取得 3,592 組 CPU 與 GPU 時間間隔。

## 變化集中在哪裡

首尾各五分鐘比較，整個預覽實例的記憶體中位數上升 64.41 MiB，其中渲染頁面程序由 132.35 增至 190.41 MiB，增加 58.06 MiB。GPU 程序增加 5.28 MiB，後半小時大致持平。各程序分別取中位數，不能直接加總。

![標出第 9 分 20 秒、第 23 分鐘及後半小時的渲染記憶體對照](analysis/渲染記憶體趨勢.svg)

各欄以 MiB 表示。渲染程序取 macOS 的 physical footprint，JS 堆容量取 totalJSHeapSize，JS 已用量取 usedJSHeapSize。低點欄為每十秒最低已用量的平均，可協助觀察回落程度，不能等同完整垃圾回收後的存活物件量。

| 序 | 分鐘 | 渲染程序中位數 | JS 堆容量中位數 | JS 已用中位數 | JS 低點平均 |
|---|---|---:|---:|---:|---:|
| 1 | 1–5 | 132.35 | 70.49 | 57.51 | 55.17 |
| 2 | 31–35 | 184.00 | 110.63 | 68.68 | 56.78 |
| 3 | 56–60 | 190.41 | 110.88 | 68.57 | 56.77 |

### 前半小時，程序占用與 JS 堆容量同步變動

1. 第 70–80 秒和第 80–90 秒相比，堆容量回落 52.94 MiB，渲染程序回落 54.62 MiB。
2. 第 9 分 20 秒前後，相鄰十秒的堆容量增加 10.50 MiB，渲染程序增加 10.69 MiB。
3. 第 22 分 50 秒至 23 分與第 23 分 10 秒至 23 分 20 秒相比，堆容量增加 25.25 MiB，渲染程序增加 25.83 MiB。

前半小時相鄰十秒中位數變化量的 Pearson 相關係數為 0.969，排除前五分鐘仍為 0.939。這些跳升與 JS 執行引擎擴大後續可用容量的情況相符。程序占用與堆容量的計量基礎不同，不能用差額推算洩漏位元組數或判定是哪個函式觸發配置。

### 後半小時，仍有一小段增長未能解釋

第 31–35 分鐘與第 56–60 分鐘相比，渲染程序中位數增加 6.41 MiB，JS 堆容量只增加 0.25 MiB，JS 已用中位數減少 0.11 MiB。以後半小時每分鐘中位數做線性迴歸，渲染程序每分鐘增加 0.266 MiB，JS 堆容量增加 0.006 MiB，JS 已用量約為 −0.002 MiB。十秒變化的相關係數降至 0.024。

1. **較不支持大量 JS 物件持續累積。** 後半小時相鄰取樣中有 817 次已用量下降至少 15 MiB，低點沒有跟著程序等幅往上。這是回落次數，未量到實際垃圾回收次數。
2. **未看到渲染資源數量增加。** 全部 360 段均為 1,846 份幾何、157 個紋理計數、38 個著色程序、9 組材質快取及 25 段動畫，62 張解碼影像持續為已釋放。這些計數不反映每份資源的實際位元組數。
3. **尚待區分的原因。** 原生配置器保留頁面、瀏覽器內部快取、測試取樣本身或小量物件未釋放都可能造成這段差異。原紀錄缺少同階段的存活物件快照、保留路徑和原生配置堆疊，無法定位到具體分配者。不能把這個斜率外推成全天用量。

<n-text note>若要進一步確認，先在隔離版固定畫質與 GPU，對照開啟和關閉細部取樣的兩段短測。另在相同場景及回收條件下取至少三個時間點的 JS 堆快照和原生配置分類，追蹤持續增加的物件與其保留路徑。這些是後續診斷建議，本次沒有重跑小屋。</n-text>

## 如何查閱與複核

1. 可直接打開上方報告、圖表及統計。逐秒 CSV 以 gzip 無損壓縮，解壓後保留每筆 UTC 時間及階段。[原始量測壓縮檔](閱讀/封存說明.html#downloads)收錄原始取樣、隔離測試程式與原始 HTML。兩個壓縮檔合計由 6,515,423 位元組縮至 1,054,528 位元組，減少 83.8%。
2. [原始封存](閱讀/封存說明.html)中較小的表格、[預檢](閱讀/獨立驗證.html)、[獨立驗證](閱讀/獨立驗證.html)和[原始清冊](閱讀/封存說明.html#downloads)直接進入 Git。從新工作樹讀取時，還原工具 `restore.py` 會從上述兩檔補齊缺少的 22 個原檔，核對全部 39 個檔案。若原檔已被修改，會停止並保留現況。
3. [十秒、每分鐘及每五分鐘對照與診斷數值](閱讀/記憶體診斷.html)由 `diagnose.py` 離線產生。來源是 3,593 筆程序取樣和 5,400 筆 JS 堆取樣，系統時間以測試起點分段，JS 依 360 個渲染區段彙整。未將 JS 數值再加到程序記憶體。
4. 在本目錄使用 Python 3.10 以上執行下列指令。第一項核對入庫資料，第二項還原，第三項核對原始檔，第四項重算驗收指標，最後一項會重建分析目錄。全程無須載入小屋或重跑效能測試。若需重新產生 HTML，可另外執行 `python3 -B build_reader.py`。

~~~sh
shasum -a 256 -c SHA256SUMS.txt
python3 -B restore.py
(cd evidence && shasum -a 256 -c SHA256SUMS.txt)
python3 -B evidence/verify.py
python3 -B diagnose.py
~~~

[原始說明](閱讀/封存說明.html)中的同層來源與舊目錄連結僅供原測試機查找。移除工作樹前須更新當地連結。此目錄內的資料足以離線查閱與重算，重新執行完整場景仍需原始說明列出的外部模型及測試輸入。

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
