"""前庭枯山水。以連續的淺波表現耙痕，石島、南庭與橋頭可各自移動。"""

from math import cos, exp, pi, sin, tau

import bpy
from mathutils import Vector
import numpy as np


def _smooth(t):
    return t * t * (3 - 2*t)


def _grit(h, w):
    """細砂混少量深淺碎石。跨邊界環繞取樣，庭院重複鋪設時沒有格線。"""
    rng = np.random.default_rng(715)
    fine = rng.standard_normal((h, w))
    chips = rng.standard_normal((h, w))
    grains = chips.copy()
    for a in (0, 1):
        grains = (2 * grains + np.roll(grains, 1, a) + np.roll(grains, -1, a)) / 4
    # 一部分粒子朝同方向受光，在縮小時仍有些許疏密變化。
    return (6 * fine + 16 * grains + 5 * (grains - np.roll(grains, 1, 0))
            - 13 * np.maximum(-chips - 1.35, 0))


def _image(mat, tone, filename):
    h, w = tone.shape
    pixels = np.ones((h, w, 4), dtype=np.float32)
    pixels[:, :, :3] = ([229, 214, 191] + tone[:, :, None]) / 255
    image = bpy.data.images.new(filename, width=w, height=h, alpha=False)
    image.pixels.foreach_set(pixels.clip(0, 1).ravel())
    image.update()
    image.filepath_raw = '//' + filename + '.png'
    image.pack()
    tree = mat.node_tree
    shader = tree.nodes['Principled BSDF']
    tex = tree.nodes.new('ShaderNodeTexImage')
    tex.image = image
    tex.location = (-430, 490)
    tree.nodes.active = tex
    tree.links.new(tex.outputs['Color'], shader.inputs['Base Color'])


def _gravel(ground):
    # 地面維持建築原網格和細砂凹凸。只加上實體檢視與 GLB 也能讀取的顆粒底色。
    mesh = ground.data
    layer = mesh.uv_layers.new(name='Sand')
    uv = []
    for face in mesh.polygons:
        # 側邊改用立向投影，讓砂層斷面也保有顆粒。
        axis = max(range(3), key=lambda i: abs(face.normal[i]))
        for idx in face.vertices:
            uv.extend(v/1.64 for i, v in enumerate(mesh.vertices[idx].co) if i != axis)
    layer.data.foreach_set('uv', uv)
    _image(ground.active_material, _grit(416, 416), 'garden-grit')


def _pressure(t, v, taper):
    """讓起耙、收耙的力道隨位置略有差距，兩側自然過渡到未耙的砂地。"""
    start = taper * (1 + .36 * np.sin(5*v + .3) + .16 * np.sin(17*v))
    end = taper * (1.25 + .4 * np.cos(6*v) + .2 * np.cos(21*v + 1))
    along = np.minimum(t / start, (1 - t) / end)
    across = np.minimum(v, 1 - v) * 12
    return _smooth(np.clip(np.minimum(along, across), 0, 1))


def _island(t, v):
    a = 2.94 + t * 5.575
    # 配合苔島的輪廓略向西偏，在飛石前留白。
    r = 1 + .022 * sin(3*a + .6) - .01 * sin(2*a)
    return (8.825 + (.94 + .329*v) * r * cos(a),
            9.9 + (.757 + .331*v) * r * sin(a))


def _south(t, v):
    x = 5.43 + 4.957*t
    bend = exp(-((x - 6.69)/.92)**2)
    island = exp(-((x - 8.94)/1.05)**2)
    corner = exp(-((x - 8.21)/.48)**2)
    steps = exp(-((x - 7.43)/.5)**2)
    y = 10.267 + .398*bend + .695*island + .048*(x-7) + .117*steps + .119*corner
    gap = .475 - .105*bend - .164*island - .152*corner
    return x, y + gap*(1-v)


def _corner(t, v):
    # 緣側外的彎紋，轉角處提高取樣密度。
    radius = .217 + v*.268
    if t < .2:
        return 10.92 + radius, 6.435 + .565*t/.2
    if t < .5:
        a = (t-.2)*pi/.6
        return 10.92 + radius*cos(a), 7 + radius*sin(a)
    return 10.92 - (t-.5)*2.94, 7 + radius


def _bridge(t, v):
    x = 11.48 + v*1.512
    y = 6.441 + t*(.925 + .153*v)
    return x + .026*sin(tau*t)*(.75 + .25*v), y


class _Rake:
    def __init__(self, obj, floor, atlas):
        self.obj = obj
        self.floor = floor
        self.atlas = atlas
        self.local = obj.matrix_world.inverted()
        self.points, self.uv, self.faces, self.smooth = [], [], [], []

    def stroke(self, path, teeth, steps, taper, bounds):
        """共用相鄰齒間的頂點。緩降的兩側及封底都埋入原砂面以下。"""
        left, bottom, w, h = bounds
        # 每束耙紋分配一塊貼圖。陰影收在谷底，顆粒和兩側砂面同色。
        tile = self.atlas[bottom:bottom+h, left:left+w]
        margin = 5
        y, x = np.mgrid[:h, :w]
        u = (x - margin) / (w-1-2*margin)
        v = (y - margin) / (h-1-2*margin)
        phase = v*teeth + .018*np.sin(u*38+v*13) + .007*np.sin(x*.2+v*21)
        valley = np.sin(pi*(phase-.5))
        light = 10*np.cos(tau*(phase-.115)) - 32*np.exp(-7*valley**2)
        tile[:] = _grit(h, w)
        tile += light * _pressure(u, v, taper) * (1 + .09*np.sin(23*u + 19*v))

        columns = teeth*4 + 1
        stride = columns + 2
        across = np.linspace(0, 1, columns)
        # 截面上緣依序走過所有耙齒，再經底部兩角封回起點。
        section = [*across, 1., 0.]
        for i in range(steps+1):
            t = i/steps
            fade = _pressure(t, across, taper)
            row = len(self.points)
            for j, v in enumerate(section):
                x, y = path(t, v)
                height = -.0018
                if j < columns:
                    swell = .5 + .5*cos(tau*v*teeth)
                    lift = .0014 + .0036*swell*(1 + .06*sin(t*26 + v*19))
                    height = lift*fade[j] - .00043
                self.points.append(self.local @ Vector((x, -y, self.floor + height)))
                self.uv.append(((left+margin+.5+t*(w-1-2*margin))/self.atlas.shape[1],
                                (bottom+margin+.5+v*(h-1-2*margin))/self.atlas.shape[0]))
            if i:
                for j in range(stride):
                    a, b = row+j, row+(j+1) % stride
                    self.faces.append((a-stride, a, b, b-stride))
                    self.smooth.append(j < columns-1)
            if i == 0 or i == steps:
                cap = tuple(range(row, row+stride))
                self.faces.append(cap if i == 0 else cap[::-1])
                self.smooth.append(False)

    def finish(self, material):
        old = self.obj.data
        mesh = bpy.data.meshes.new(self.obj.name)
        mesh.from_pydata(self.points, [], self.faces)
        mesh.materials.append(material)
        mesh.polygons.foreach_set('use_smooth', self.smooth)
        uv = mesh.uv_layers.new()
        uv.data.foreach_set('uv', [v for face in self.faces for i in face for v in self.uv[i]])
        mesh.update()
        if mesh.validate():
            raise ValueError(f'砂紋網格無效 {self.obj.name}')
        self.obj.data = mesh
        if not old.users:
            bpy.data.meshes.remove(old)
        mesh.name = self.obj.name


def refine(scene):
    bpy.context.view_layer.update()
    ground = scene.objects['1f_courtyard']
    _gravel(ground)
    mat = bpy.data.materials.new('白砂 ・ 耙目')
    if not mat.node_tree:
        mat.use_nodes = True
    mat.diffuse_color = ground.active_material.diffuse_color
    mat.roughness = .88
    mat.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = mat.roughness
    atlas = np.zeros((352, 1536))
    floor = ground.matrix_world.translation.z
    ring = _Rake(scene.objects['1f_moss_sand'], floor, atlas)
    ring.stroke(_island, 5, 72, .071, (0, 0, 1536, 96))
    ring.finish(mat)
    south = _Rake(scene.objects['1f_yard_sand_south'], floor, atlas)
    south.stroke(_south, 5, 44, .089, (0, 96, 1232, 128))
    south.finish(mat)
    north = _Rake(scene.objects['1f_yard_sand_north'], floor, atlas)
    north.stroke(_corner, 4, 30, .129, (0, 224, 656, 96))
    north.stroke(_bridge, 14, 10, .206, (1232, 96, 304, 256))
    north.finish(mat)
    _image(mat, atlas, 'raked-sand')
    bpy.context.view_layer.update()
