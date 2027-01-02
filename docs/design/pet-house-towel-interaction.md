---
metadata:
  version: "1.0.0"
  updated_at: "2026-12-31T03:05+00:00"
---

# 日式箱庭｜更衣室毛巾與洗澡互動

<n-text g hg bold>屋主已確認設計，洗澡互動尚未實作。</n-text> 寵物從架上拿走哪一條毛巾，就用同一條擦拭，最後放回原位。三條毛巾各自獨立，不另做洗澡專用模型。

## 物件與外觀

沿用[更衣室毛巾架](../../tools/pet-house/towel_rack.py)的三條毛巾。米白為 `1f_towel_rack_towel_1`，靛藍為 `1f_towel_rack_towel_2`，青瓷為 `1f_towel_rack_towel_3`。保留原有布紋、織帶和掛姿。第 84 項維持原型，第 85 項取消額外貼皮。花園晾衣架的毛巾不在這次範圍內。

## 三種狀態

| 序 | 狀態 | 預期表現 |
|---|---|---|
| 1 | 掛架 | 毛巾固定垂掛在原有橫桿，閒置時不持續模擬布料。 |
| 2 | 手持 | 寵物提起選中的毛巾，越過橫桿後隨手移動，下襬自然垂下。原掛位留空，另外兩條維持原位。 |
| 3 | 擦拭 | 同一條毛巾隨手部動作彎曲，保留原花色。擦完先回到手持形狀，再掛回原位。 |

## 後續實作與驗收

建議沿用原有分段網格，以掛姿為基準，為手持與擦拭各加一個預設形變。拿取時記住毛巾在架上的位置和朝向，移動時讓握點跟隨手部。歸還後恢復原掛位。只在狀態切換時調整形變權重，不依賴持續運算的布料物理。

1. 三條毛巾分別測試拿取、擦拭與歸還。全程維持三條，手上與架上不重複顯示同一條。
2. 從正面和側面確認拿取時能越過橫桿，擦拭時沒有明顯穿模，布紋及織帶不跳動。
3. 檢查 Blender 和 GLB 的形變與貼圖，再以實際寵物驗證握點及放回位置。<n-text note>以上互動及效能尚未實測。</n-text>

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
