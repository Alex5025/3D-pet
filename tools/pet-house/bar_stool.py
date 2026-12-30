"""中島圓凳。以毫米放樣，三張各自保留獨立網格及原本的地面原點。"""

from math import cos, sin, tau
from pathlib import Path

from study_desk import Mesh, finish


def materials():
    atlas = Path(__file__).with_name('stools') / 'stool_wood.png'
    return (finish('中島圓凳 ・ 榆木與胡桃木', 'B27643', .43, art=atlas),
            finish('中島圓凳 ・ 深色嵌線', '57331F', .48),
            finish('中島圓凳 ・ 仿古黃銅', 'BB925E', .36, .66),
            finish('中島圓凳 ・ 護腳', '392722', .65))


def seat(mesh, wood, dark, brass, angle):
    # 自座底向外翻至上表面。座面沿平面取樣，外緣與下框則沿圓周展開。
    profile = [
        (168, 623, dark), (177, 628, wood), (184, 650, wood),
        (184, 654, brass), (184, 669, wood), (191, 676, wood),
        (220, 676, dark), (237, 682, wood), (244, 691, wood),
        (245, 698, wood), (245, 718, wood), (242, 727, wood),
        (234, 734, wood), (225, 737, wood), (211, 737, wood),
        (208, 737, dark), (204, 737, wood),
    ]
    count = 32

    def planar(i):
        x, y, _ = mesh.verts[i]
        return (.5 + (x*cos(angle)-y*sin(angle))/510,
                .75 + (x*sin(angle)+y*cos(angle))/1020)

    mesh.face(tuple(reversed(range(count))), dark)
    for row, (radius, z, mat) in enumerate(profile):
        mesh.verts.extend((radius*cos(tau*i/count), radius*sin(tau*i/count), z)
                          for i in range(count))
        if not row:
            continue
        for i in range(count):
            a = (row-1)*count+i
            b = (row-1)*count+(i+1)%count
            quad = (a, b, b+count, a+count)
            if row >= 12:
                uv = [planar(j) for j in quad]
            elif row <= 6:
                uv = [(.06+(mesh.verts[j][2]-620)/360, .03+.30*t/count)
                      for j, t in zip(quad, (i,i+1,i+1,i))]
            else:
                uv = [(.02+.96*t/count, .39+(mesh.verts[j][2]-676)/660)
                      for j, t in zip(quad, (i,i+1,i+1,i))]
            mesh.face(quad, mat, row not in (6, 14, 15, 16), uv)
    top = tuple(range(len(mesh.verts)-count, len(mesh.verts)))
    mesh.face(top, wood, uv=[planar(i) for i in top])


def leg(mesh, a, offset, wood, dark, brass, pad):
    # 水平截面讓四腳平貼地面。以窄黃銅箍收住腳踏圈的接點。
    profile = [
        (0, 17, pad), (5, 18, pad), (5, 21, brass), (10, 22, brass),
        (36, 23, brass), (39, 23, dark), (261, 27, wood),
        (265, 29, brass), (295, 29, brass), (299, 27, brass),
        (555, 33, wood), (585, 37, wood), (592, 37, dark),
        (599, 37, brass), (626, 38, wood),
    ]
    cs, sn = cos(a), sin(a)
    sides = 10
    rows = []
    for z, radius, mat in profile:
        d = 198-.114*z
        rows.append((mat, [(d*cs+radius*cos(a+i*tau/sides), d*sn+radius*sin(a+i*tau/sides), z)
                           for i in range(sides)]))
    # 沿腿長取直紋，每腳在同一張貼圖中錯開取樣。
    uv_start = len(mesh.uv)
    mesh.loft(rows, smooth=True, wrap=(wood, lambda z: .014+z*.00054))
    for i in range(uv_start, len(mesh.uv)):
        u, v = mesh.uv[i]
        mesh.uv[i] = (offset+.32*u, v)


def foot_ring(mesh, brass):
    # 連續管圈，四處都銜接腳箍。外徑小於座面，保留走道空間。
    start = len(mesh.verts)
    around, sides = 32, 8
    for i in range(around):
        a = -.71+i*tau/around
        for j in range(sides):
            b = j*tau/sides
            r = 199+11*cos(b)
            mesh.verts.append((r*cos(a), r*sin(a), 280+11*sin(b)))
    for i in range(around):
        lo, hi = start+i*sides, start+(i+1)%around*sides
        for j in range(sides):
            k = (j+1)%sides
            mesh.face((lo+j, hi+j, hi+k, lo+k), brass, True)


def build(col, item, pos, palette):
    wood, dark, brass, pad = palette
    index = int(item['id'].rsplit('_', 1)[1])
    angle = (.12, -.34, .57)[(index-1) % 3]
    mesh = Mesh()
    seat(mesh, wood, dark, brass, angle)
    for j in range(4):
        leg(mesh, -.71+j*tau/4, .05+j*.18, wood, dark, brass, pad)
    foot_ring(mesh, brass)
    obj = mesh.object(col, item['id'], item['label'], pos)
    for key in ('x', 'z', 'w', 'd', 'kind'):
        obj[key] = item[key]
    return obj
