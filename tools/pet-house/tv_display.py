"""電玩室的 16:9 電視。所有節目打包在一張圖集內，光源只在 Blender 中使用。"""

from math import pi
from pathlib import Path

from screen_atlas import ScreenAtlas, drive
from study_desk import Mesh, finish


SCREEN = ScreenAtlas('2f_tv', (
    ('travel', 12, 5),
    ('ocean', 12, 5),
    ('coop', 15, 4),
    ('race', 15, 4),
    ('boot', 6, 5),
))


def build(body, light):
    atlas = finish('電視 ・ 海岸、海洋、雙人闖關與賽車', '488CB5', .41,
                   art=Path(__file__).with_name('television')/'tv-programs.png', glow=.56)
    # 局部 X 對應全域 Y，畫面正面朝 +X。玻璃在 15 mm，未選取的畫格都藏在薄殼內。
    plate = SCREEN.display(Mesh(), body, '電視螢幕 ・ 動態節目', atlas,
                           (-1096,-616.5,1096,616.5), front=16, gap=3)
    plate.location.z = 1.37
    plate.rotation_euler = (pi/2, 0, pi/2)
    SCREEN.controls(body, plate, '0 海岸列車、1 海洋紀錄片、2 雙人闖關、3 雙人賽車、4 開機。播放時間軸看動態')
    drive(body, light.data.driver_add('energy'), '18 if power else 0', 'power')
    # 補光依節目色調切換，關機時只留下室內原有照明。
    colors = ((.57,.84,1),(.12,.76,1),(.79,.34,1),(1,.23,.48),(.34,.63,1))
    for axis, values in enumerate(zip(*colors)):
        expr = ''.join(f'{v} if m=={i} else ' for i,v in enumerate(values[:-1]))+str(values[-1])
        drive(body, light.data.driver_add('color',axis), expr, 'screen_mode')
