"""筆電鉸鏈及螢幕控制，電視與筆電共用圖集切換機制。"""

from math import radians

from screen_atlas import ScreenAtlas, drive, store_action


SCREEN = ScreenAtlas('2f_laptop', (
    ('live', 20, 3),
    ('browse', 20, 3),
    ('code', 12, 5),
    ('boot', 8, 4),
), desktop=True)
ANGLE = 102.
PIVOT = (0, .206, .041)


def display(mesh, lid, lake, atlas):
    return SCREEN.display(mesh, lid, '筆電螢幕 ・ 動態貼圖', atlas,
                          (-317,19,317,415), front=8.45, gap=2.2, still=lake)


def controls(body, lid, plate):
    body['lid_angle'] = ANGLE
    body.id_properties_ui('lid_angle').update(min=0., max=112., description='上蓋角度。0 闔上，102 為預設開度')
    lid.rotation_euler.x = radians(180-ANGLE)
    drive(body, lid.driver_add('rotation_euler',0), 'radians(180-lid_angle)', 'lid_angle')
    SCREEN.controls(body, plate, '0 桌布、1 橘貓直播、2 網頁、3 寫程式、4 開機。播放時間軸看動態')
    body.id_properties_ui('power').update(description='螢幕電源。闔蓋時自動熄屏')


def export_actions(lid, plate):
    """只在保存 Blender 主檔後烘焙。停止螢幕動畫時回到原始桌布。"""
    lid.driver_remove('rotation_euler',0)
    for frame in range(1,26):
        t = (frame-1)/24
        lid.rotation_euler.x = radians(180-ANGLE*(1-t*t*(3-2*t)))
        lid.keyframe_insert('rotation_euler', index=0, frame=frame)
    store_action(lid, '2f_laptop_close')
    lid.rotation_euler.x = radians(180-ANGLE)
    SCREEN.export_actions(plate)
