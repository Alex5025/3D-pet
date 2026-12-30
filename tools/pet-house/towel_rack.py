"""更衣室檜木架及三條個別可取下的青海波毛巾。輪廓單位為毫米。"""

from math import cos, pi, sin, tau
from pathlib import Path

from study_desk import Mesh, finish, rectangle


RAIL = 1217
PIVOT = 615
# 保留前兩條的左右順序，第三條掛在中間。兩端長短錯落，避免下襬排成直線。
TOWELS = (
    ('米白', 'ivory', 'F5E6CD', 1, 541, 488, .6),
    ('靛藍', 'indigo', '506C89', -1, 562, 604, 2.4),
    ('青瓷', 'celadon', '96B7A4', 0, 601, 555, 4.1),
)


def frame(span):
    mesh = Mesh()
    wood = finish('毛巾架 ・ 蜜色檜木', 'BB8050', .48)
    heart = finish('毛巾架 ・ 榫接與木踏', '865233', .48)
    brass = finish('毛巾架 ・ 霧面真鍮', 'D6A465', .32, .68)
    dark = finish('毛巾架 ・ 深褐護墊', '4C352C', .61)

    def bar(mat, z, levels, count=12):
        # 沿 Y 軸放樣。直徑依端套及外露木栓分段。
        mesh.loft([(mat, [(r*cos(i*tau/count), y, z-r*sin(i*tau/count))
                          for i in range(count)]) for y, r in sorted(levels)], smooth=True)

    bar(wood, RAIL, [(-span+23, 19), (span-23, 19)], 16)
    mesh.block(heart, 0, 0, 32, span*2-48, 5, 164, 47, 3, steps=1)
    for side in (-1, 1):
        y = side*span
        for x in (-115, 115):
            mesh.block(dark, x, y, 61, 55, 8, 0, 10, 2, steps=1)
        mesh.block(heart, 0, y, 328, 72, 18, 9, 13, 3, steps=2)
        mesh.block(wood, 0, y, 324, 70, 17, 21, 35, 6, steps=2)
        mesh.block(brass, 0, y, 63, 59, 10, 55, 12, 2, steps=2)
        mesh.loft([(wood, [(x, v, z) for x, v in rectangle(0, y, w, d, r, 2)])
                   for z, w, d, r in ((66,59,55,9), (1212,52,50,8),
                                       (1236,52,50,8), (1245,40,38,5))])
        for level, radius in ((187,10), (RAIL,16)):
            bar(brass, level, [(y+side*t, radius-b) for t,b in ((24,0),(29,0),(31,2))])
            bar(heart, level, [(y+side*t, radius-b) for t,b in ((30,4),(33,5))])
        bar(brass, RAIL, [(y-side*t, r) for t,r in ((24,24),(34,24),(37,21),(48,21),(49,19))])
    return mesh


def cloth(width, front, back, phase, mat):
    """連續雙面布沿橫桿翻折，內層在整段上提路徑都讓出桿徑。"""
    mesh = Mesh()
    across = 14
    levels = (1, .985, .92, .74, .46, .24, .09)
    rows = ([(0, t, front) for t in levels] +
            [(pi*j/8, 0, front if j < 4 else back) for j in range(9)] +
            [(pi, t, back) for t in reversed(levels)])
    uv = []
    for radius in (28, 21):
        for angle, t, length in rows:
            for i in range(across+1):
                u = 2*i/across-1
                a = phase + .36*t + .32*angle
                fold = 7*sin(7.7*u+a) + 3*sin(13*u-a) + 2*cos(4*u+phase)
                spread = t**.62*(14+fold) + 6*t*t
                hem = 6*sin(3*u+phase) + 2.8*sin(7*u+a) + 7*u**18
                y = u*(width/2 - 2*t - 5*max(0, (t-.985)/.015)) + 4*t*sin(phase+angle)
                z = RAIL + radius*sin(angle) - (length-hem*t)*t
                mesh.verts.append((-(radius+spread)*cos(angle), y, z-PIVOT))
                # 以實際下襬距離取樣，使不同長度的毛巾織帶同寬。
                uv.append(((u+1)/2, (.5+length*(1-t)+28*min(angle,pi-angle)*.65)/640))

    step = across+1
    layer = step*len(rows)

    def face(ids, smooth=True):
        mesh.face(ids, mat, smooth, [uv[p] for p in ids])

    for j in range(len(rows)-1):
        for i in range(across):
            p = j*step+i
            quad = (p, p+step, p+step+1, p+1)
            face(quad)
            face(tuple(v+layer for v in reversed(quad)))
    # 同一條閉合邊界包住四個布邊，接縫處保留折角。
    rim = [*range(0, layer-step, step), *range(layer-step, layer-1),
           *range(layer-1, across, -step), *range(across, 0, -1)]
    for p, q in zip(rim, rim[1:]+rim[:1]):
        face((q, p, p+layer, q+layer), False)
    return mesh


def build(col, item, pos):
    span = item['d']*500
    root = frame(span).object(col, item['id'], '更衣室毛巾架', pos)
    for key in ('x', 'z', 'w', 'd', 'kind'):
        root[key] = item[key]
    pitch = (2*span-100)/3
    for i, (label, image, color, side, front, back, phase) in enumerate(TOWELS, 1):
        path = Path(__file__).with_name('towels') / (image+'.png')
        mat = finish('青海波毛巾 ・ '+label, color, .92, art=path)
        towel = cloth(pitch-30, front, back, phase, mat)
        towel.object(col, f'{root.name}_towel_{i}', f'更衣室毛巾 {i}',
                     (0, pitch*side*.001, PIVOT*.001), root)
    return root
