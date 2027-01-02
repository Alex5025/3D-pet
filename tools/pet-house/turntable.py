"""音樂室黑膠唱機與唱片封套。以毫米建模，保留櫃體、底座、唱片及拾音臂的原點。"""

from math import cos, sin, tau
from pathlib import Path

import bpy
from mathutils import Vector

from study_desk import Mesh, finish, rectangle


ART = Path(__file__).with_name('turntable')
PLAYER = '1f_vinyl_shelf_player'
RECORD = '1f_vinyl_shelf_record'
ARM = '1f_vinyl_shelf_arm'


def _spin(mesh, x, y, rings, n=16):
    mesh.loft([(mat, [(x+r*cos(i*tau/n), y+r*sin(i*tau/n), z) for i in range(n)])
               for z, r, mat in rings])


def _tube(mesh, mat, points, radii, n=10):
    """以相鄰管段的角平分面接合彎管。"""
    path = list(map(Vector, points))
    tangents = [(b-a).normalized() for a, b in zip(path, path[1:])]
    rows = []
    for i, (p, r) in enumerate(zip(path, radii)):
        axis = (tangents[max(0, i-1)] + tangents[min(i, len(tangents)-1)]).normalized()
        up = Vector((0, 0, 1)) if abs(axis.z) < .9 else Vector((1, 0, 0))
        u = up.cross(axis).normalized()
        v = axis.cross(u)
        rows.append((mat, [p+r*(cos(i*tau/n)*u+sin(i*tau/n)*v) for i in range(n)]))
    mesh.loft(rows, smooth=True)


def _deck(black, silver, brass):
    mesh = Mesh()
    wood = finish('唱機 ・ 胡桃木外框', '884C2D', .43, art=ART/'walnut.png')
    plate = finish('唱機 ・ 拉絲面板', '303439', .41, .27, ART/'plate.png')
    lamp = finish('唱機 ・ 琥珀燈', 'FF9626', .24)
    # 櫃板上表面高 10。四枚避震腳將木殼墊起，木紋沿四個立面連續展開。
    for x in (-347, 347):
        for y in (-241, 241):
            _spin(mesh, x, y, [(10, 38, black), (23, 40, black), (27, 40, silver),
                               (33, 43, black)], 10)
    profile = [(30, 816, 586, 22, black), (40, 824, 594, 23, black),
               (44, 840, 610, 24, black), (50, 850, 620, 25, wood),
               (105, 850, 620, 25, wood), (111, 840, 610, 22, wood),
               (113, 826, 595, 17, black), (119, 826, 595, 17, black),
               (121, 817, 586, 14, silver)]
    mesh.loft([(m, [(x,y,z) for x,y in rectangle(0, 0, w, d, r, 2)]) for z,w,d,r,m in profile],
              wrap=(wood, lambda z: (z-43)/69), cap=plate,
              mapping=lambda p: (p[0]/817+.5, p[1]/586+.5))

    # 鋁合金盤緣、止滑墊與固定中心軸。黑膠下方保留 1 毫米空隙。
    _spin(mesh, -109, 0, [(121, 266, black), (127, 276, black), (131, 281, silver),
                          (141, 281, silver), (143, 278, black), (146, 273, black)], 48)
    _spin(mesh, -109, 0, [(146, 7, silver), (166, 7, silver), (169, 5, silver)], 12)
    _spin(mesh, 319, 218, [(121, 51, black), (130, 51, black), (134, 47, silver),
                           (171, 36, black), (175, 36, brass), (191, 31, black)], 16)

    # 轉速選擇、啟動鍵、微調滑桿與停臂座。
    _spin(mesh, 242, -212, [(121, 39, black), (126, 39, black), (128, 34, silver),
                            (149, 34, silver), (152, 31, silver)], 20)
    mesh.block(black, 0, 20, 4, 17, 1, 152, 1, steps=1,
               transform=lambda x,y,z: (242+x*.74-y*.67, -212+x*.67+y*.74, z))
    mesh.block(black, 341, -212, 72, 54, 8, 121, 5, steps=2)
    mesh.block(silver, 341, -212, 62, 43, 6, 126, 7, 2, steps=2)
    mesh.block(lamp, 341, -222, 33, 5, 2, 133, 1, steps=1)
    mesh.block(silver, 351, -65, 41, 19, 4, 121, 14, 2, steps=1)
    mesh.block(black, 351, -65, 39, 3, 1, 135, 1, steps=1)
    # 臂座繞局部 Z 軸朝外轉 19 度時，彎管落在托座上方。
    _spin(mesh, 282, -58, [(121, 17, black), (127, 17, silver),
                           (130, 9, black), (191, 9, black)], 10)
    mesh.block(black, 282, -58, 36, 16, 4, 190, 9, 2, steps=1)
    # 正面小銘牌及等化器圖案。
    def front(x, z, t):
        return (x, -t, z)
    mesh.block(black, -319, 77, 104, 30, 4, 310, 2, steps=1, transform=front)
    for i, h in enumerate((7, 14, 20, 10, 15)):
        mesh.block(brass, -353+7*i, 77, 3, h, 1, 312, 1, steps=1, transform=front)
    mesh.block(brass, -297, 77, 39, 3, 1, 312, 1, steps=1, transform=front)
    return mesh


def _disc(black):
    # 唱片為有中心孔的封閉薄片。溝紋、分軌、山景與日出紙標共用一張貼圖。
    mesh = Mesh()
    vinyl = finish('唱片 ・ 晨曦山嵐', '23242D', .34, .18, ART/'dawn.png')
    n = 48
    for r, z in ((8.5,0), (270,0), (270,8), (268,10), (8.5,10)):
        mesh.verts.extend((r*cos(i*tau/n),r*sin(i*tau/n),z) for i in range(n))
    for j in range(5):
        for i in range(n):
            a, b = i, (i+1)%n
            k, t = j*n, (j+1)%5*n
            face = (k+a, k+b, t+b, t+a)
            if j == 3:
                mesh.face(face, vinyl, uv=[(.5+mesh.verts[p][0]/536, .5+mesh.verts[p][1]/536) for p in face])
            else:
                mesh.face(face, black, smooth=j in (1,4))
    return mesh


def _arm(black, silver, brass):
    # 唱臂以原有支座為旋轉軸，管身、配重及唱頭一起移動。
    mesh = Mesh()
    _spin(mesh, 0, 0, [(-20, 32, black), (-17, 35, silver), (14, 35, silver),
                       (18, 31, black), (22, 28, black)], 16)
    _spin(mesh, 0, 0, [(22, 17, brass), (24, 17, brass), (26, 13, silver)], 12)
    _tube(mesh, silver, [(4, 11, 0), (25, 68, 0)], [11, 11])
    _tube(mesh, black, [(14, 38, 0), (16, 43, 0), (25, 68, 0), (26, 71, 0)],
          [23, 27, 27, 24], 12)
    _tube(mesh, silver, [(19, 52, 0), (21, 57, 0)], [28, 28], 12)
    _tube(mesh, silver, [(-7, -20, 0), (-66, -187, 0), (-80, -215, 0),
                         (-99, -234, -1), (-122, -248, -2), (-201, -277, -5),
                         (-226, -291, -6), (-256, -319, -7)], [9]*8, 10)
    _tube(mesh, black, [(-251, -314, -7), (-267, -331, -8)], [13, 13])
    _tube(mesh, brass, [(-252, -315, -7), (-256, -319, -7)], [13.5, 13.5])
    # 沿唱溝切線裝上唱頭殼，朱紅針座與細小針尖分層。
    red = finish('唱針 ・ 朱漆', 'BC4331', .35)
    def head(x,y,z):
        return (-284-.74*x-.6726*y, -347+.6726*x-.74*y, z)
    mesh.block(black, 0, -4, 44, 64, 6, -21, 17, 3, steps=2, transform=head)
    mesh.block(red, 0, 5, 34, 37, 4, -38, 17, 2, steps=1, transform=head)
    mesh.block(silver, 0, 4, 27, 25, 3, -43, 5, steps=1, transform=head)
    for x in (-10, 10):
        a, b, _ = head(x, 3, -4)
        _spin(mesh, a, b, [(-4, 4, silver), (-2, 4, silver)], 8)
    _tube(mesh, silver, [head(-18, 6, -12), head(-41, 6, -4), head(-49, 6, 5)], [3]*3, 8)
    _tube(mesh, brass, [head(0, -3, -43), head(0, 9, -54.4)], [2.1, .7], 8)
    return mesh


# 圖集上方是 8 × 6 張封面，下方 64 像素放九色紙樣，每色寬 224 像素。
PAPER = ('indigo', 'clay', 'teal', 'tan', 'olive', 'red', 'cream', 'plum', 'blue')


def print_sleeves(scene):
    """在封套原有四邊面上印圖，側邊、背面與倒角取同一張圖的素色區。"""
    sleeves = sorted((o for o in scene.objects if o.name.startswith('1f_vinyl_shelf_sleeve_')),
                     key=lambda o: o.name)
    if len(sleeves) != 48:
        raise ValueError('請核對兩層唱片封套數量和封面順序')
    image = bpy.data.images.load(str(ART / 'sleeve_prints.png'))
    if tuple(image.size) != (2048, 1024):
        raise ValueError('唱片封面圖集應為 2048 × 1024')
    image.pack()
    image.filepath = '//sleeve_prints.png'
    papers = {}
    for index, obj in enumerate(sleeves):
        mesh = obj.data
        front, = [face for face in mesh.polygons if face.normal.x < -.999]
        base = mesh.materials[front.material_index]
        if len(front.vertices) != 4 or mesh.uv_layers or base.name not in PAPER:
            raise ValueError(f'請核對封套正面及紙色 {obj.name}')

        # 只複製紙張材質，保留原有實體檢視色，避免改到共用同色的藏書。
        if base not in papers:
            paper = base.copy()
            paper.name = '黑膠封套 ・ '+base.name
            tree = paper.node_tree
            tex = tree.nodes.new('ShaderNodeTexImage')
            tex.location = (-390, 260)
            tex.image = image
            tree.nodes.active = tex
            tree.links.new(tex.outputs['Color'], tree.nodes['Principled BSDF'].inputs['Base Color'])
            papers[base] = paper
        mesh.materials[front.material_index] = papers[base]

        uv = mesh.uv_layers.new(name='Sleeve Print', do_init=False)
        swatch = ((PAPER.index(base.name)*224+112)/2048, 32/1024)
        uv.data.foreach_set('uv', list(swatch)*len(mesh.loops))
        # 沿負 X 看正面，畫面的右側是負 Y。各圖內縮 6 像素以避開鄰格。
        row, col = divmod(index, 8)
        for loop in front.loop_indices:
            p = mesh.vertices[mesh.loops[loop].vertex_index].co
            x = col*256+(250 if p.y < front.center.y else 6)
            y = row*160+(6 if p.z > front.center.z else 154)
            uv.data[loop].uv = (x/2048, 1-y/1024)
        mesh.update()


def refine(scene):
    """替封套印圖並精修唱機，維持名稱、原點、轉角、父子與取放關係。"""
    print_sleeves(scene)
    black = finish('唱機 ・ 炭黑', '171B22', .46, .11)
    silver = finish('唱機 ・ 霧銀', 'D1D3CF', .29, .65)
    brass = finish('唱機 ・ 暖金', 'DBA556', .29, .58)
    for name, part in ((PLAYER, _deck(black, silver, brass)), (RECORD, _disc(black)),
                       (ARM, _arm(black, silver, brass))):
        owner = scene.objects[name]
        old = owner.data
        if old.users != 1 or old.shape_keys:
            raise ValueError(f'請核對唱機網格 {name}')
        temp = part.object(owner.users_collection[0], name+'_mesh', owner['label'], (0, 0, 0))
        owner.data = temp.data
        bpy.data.objects.remove(temp, do_unlink=True)
        bpy.data.meshes.remove(old)
        owner.data.name = name
    bpy.context.view_layer.update()
