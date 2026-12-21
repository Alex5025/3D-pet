# delivery-008　離線模型及動作轉換

**現行方案 001**　決策日期 待確認　·　[決策索引](../README.md)

**適用範圍**　離線模型和動畫工具

## 現行決策

在 tools 下離線轉成 VRM 或 VRMA，再由執行期載入。靜態模型需核對骨架及材質，部分動作只寫有效軌道，避免手勢覆蓋根位移。

## 背景與採用理由

PMX、ARP 骨架與 Unity 肌肉曲線不能直接由桌面 VRM 載入器播放。

## 替代方案與影響

在桌面程式內整合每種格式會引入額外工具鏈。離線流程須逐批檢查骨序、表情和外觀，輸出不自動成為可交付資產。

## 方案沿革

本次首次獨立編號為 001。編號起點不代表功能首次上線。

## 實作與驗證

已查核離線腳本及指南，未執行 Blender 或處理私人素材。

實作見[`tools/vrm-convert/blender-pmx-to-vrm.py`](../../../../tools/vrm-convert/blender-pmx-to-vrm.py)、[`tools/extract-yourmom/build_vrm.py`](../../../../tools/extract-yourmom/build_vrm.py)、[`tools/extract-yourmom/build_vrma.py`](../../../../tools/extract-yourmom/build_vrma.py)。

驗證依據見[`tools/README.md`](../../../../tools/README.md)、[`docs/EXTRACT-GUIDE.md`](../../../../docs/EXTRACT-GUIDE.md)。

歷史依據見[46. MMD/PMX 與 ARP rig 進 VRM:自建轉檔管線 · L716](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L716)、[47. MMD 轉制模型的三個顯示問題 · L738](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L738)、[48. Unity 遊戲資產抽取:VRM/VRMA 轉換管線 · L910](https://github.com/Alex5025/3D-pet/blob/f9fcdafa630e4f3c25ca44a5141f17927823970b/docs/DEVLOG.md#L910)。
