"""湯鍋內的低面數料理。每道菜為一個網格，毫米座標以鍋身外底為基準。"""

from math import cos, radians, sin, tau

import bpy
from mathutils import Euler, Vector

from study_desk import Mesh, finish


POT = '1f_kitchen_pot'
STEW = POT+'_chikuzenni'
SOUP = POT+'_miso'
COLORS = {
    '汁':'863711', '雞':'BD6428', '雞皮':'F8A049',
    '蒟蒻':'80685D', '芋':'F2C68C', '筍':'FFC978', '藕':'FFE19D', '藕皮':'D79243',
    '紅蘿蔔':'FD4705', '花心':'FF780A', '菇':'57251C', '菇邊':'873721', '切痕':'F9CD8E',
    '豆':'46A516', '豆脈':'95D231', '豆背':'34842B', '湯':'C88036', '湯光':'F9BE6B',
    '白':'FFF9DD', '豆腐':'FFE2AC', '海帶':'153F34', '海帶光':'2E6650', '海帶邊':'102B26',
    '蔥白':'E3F58D', '蔥':'74BB26', '蔥青':'298044', '油花':'FFE69F',
}


def _palette():
    # 共用 32 × 16 色票。面 UV 落在色塊中心，實體模式和 GLB 都只需要一個材質。
    image = bpy.data.images.new('湯鍋 ・ 食材色票', width=32, height=16, alpha=False)
    colors = list(COLORS.values())
    pixels = []
    for y in range(16):
        for x in range(32):
            color = colors[(y//4*8+x//4) % len(colors)]
            pixels.extend([*(b/255 for b in bytes.fromhex(color)), 1])
    image.pixels.foreach_set(pixels)
    image.update()
    image.filepath_raw = '//pot-meals.png'
    image.pack()
    mat = finish('湯鍋 ・ 料理', 'FFFFFF', .37)
    tree = mat.node_tree
    node = tree.nodes.new('ShaderNodeTexImage')
    node.image = image
    node.interpolation = 'Closest'
    node.location = (-410, 260)
    tree.nodes.active = node
    tree.links.new(node.outputs['Color'], tree.nodes['Principled BSDF'].inputs['Base Color'])
    return mat


def _pose(x, y, z, turn=0, tilt=0, roll=0):
    mat = Euler(tuple(map(radians, (tilt, roll, turn)))).to_matrix()
    p = Vector((x, y, z))
    return lambda u, v, w: p + mat @ Vector((u, v, w))


def _ring(n, radius=1):
    return [(radius*cos(i*tau/n), radius*sin(i*tau/n)) for i in range(n)]


class Meal(Mesh):
    def __init__(self, palette):
        super().__init__()
        self.palette = palette
        self.tones = {color: ((i%8+.5)/8, (i//8+.5)/4) for i,color in enumerate(COLORS)}

    def face(self, indices, mat, smooth=False, uv=None):
        super().face(indices, self.palette, uv=[self.tones[mat]]*len(indices))

    def piece(self, pose, outline, layers, cap):
        self.loft([(color, [pose(w*x,d*y,z) for x,y in outline])
                   for z,w,d,color in layers], cap=cap)

    def garnish(self, pose, outline, low, top, color, cap):
        # 湯面下的配料只用一個頂點封底。
        i = len(self.verts)
        self.verts.append(pose(0,0,low))
        self.verts.extend(pose(x,y,top) for x,y in outline)
        n = len(outline)
        for j in range(n):
            self.face((i,i+1+(j+1)%n,i+1+j), color)
        self.face(tuple(range(i+1,i+1+n)), cap)

    def stock(self, z, color):
        self.piece(_pose(0,0,0), _ring(24), [(37,141,141,color),(z,143,143,color)], color)

    def lotus(self, pose, radius):
        # 六個扇區各有貫穿的藕孔。相鄰扇區共用中心孔及花瓣外緣。
        start = len(self.verts)
        for z in (-12, 9):
            for i in range(6):
                a = i*tau/6
                for x,y in ((.14,-.081),(.736,-.425),(1,0),
                            (.35,-.13),(.66,-.233),(.825,0),(.66,.233),(.35,.13)):
                    self.verts.append(pose(radius*(x*cos(a)-y*sin(a)),radius*(x*sin(a)+y*cos(a)),z))
        for i in range(6):
            j, k = start+i*8, start+(i+1)%6*8
            outside = [j, j+1, j+2, k+1, k]
            for t in range(5):
                a,b = outside[t],outside[(t+1)%5]
                u,v = j+3+t, j+3+(t+1)%5
                self.face((u,v,b,a), '藕皮')
                self.face((a+48,b+48,v+48,u+48), '藕')
                self.face((v,u,u+48,v+48), '藕皮')
                if t in (1,2,4):
                    self.face((a,b,b+48,a+48), '藕皮')

    def carrot(self, pose, r):
        edge = [(x*(.68 if i%3==0 else 1), y*(.68 if i%3==0 else 1))
                for i,(x,y) in enumerate(_ring(15,r))]
        first = len(self.verts)
        for z in (-12,9):
            self.verts.extend(pose(x,y,z if z<0 or i%3 else 5) for i,(x,y) in enumerate(edge))
        self.face(tuple(reversed(range(first,first+15))), '紅蘿蔔')
        center = len(self.verts)
        self.verts.append(pose(0,0,6))
        for i in range(15):
            a,b = first+i, first+(i+1)%15
            self.face((a,b,b+15,a+15),'紅蘿蔔')
            self.face((a+15,b+15,center),'花心' if i%3==2 else '紅蘿蔔')

    def shiitake(self, pose, r):
        self.piece(pose, _ring(8), [(-14,r,.92*r,'菇邊'),
                   (6,.82*r,.76*r,'菇'),(11,.55*r,.49*r,'菇')], '菇')
        # 菌傘頂端刻出米色十字，四個尖端落在帽面內。
        self.garnish(pose, [(x*r,y*r) for x,y in ((.48,0),(.09,.08),(0,.40),(-.09,.08),
                   (-.48,0),(-.09,-.08),(0,-.40),(.09,-.08))],
                   8,11.4,'切痕','切痕')

    def pea(self, pose, size):
        i = len(self.verts)
        self.verts.extend(pose(x*size,y,z) for x,y,z in
                          [(-.5,0,0),(-.07,-10,0),(.50,0,0),(.07,10,0),(0,1,6),(0,0,-6)])
        for a in range(4):
            b = (a+1)%4
            self.face((i+a,i+b,i+4), '豆' if a<2 else '豆脈')
            self.face((i+b,i+a,i+5), '豆背')

    def scallion(self, pose, r):
        i = len(self.verts)
        for z,w in [(-7,.8),(3,1),(3,.57)]:
            self.verts.extend(pose(x,y,z) for x,y in _ring(6,w*r))
        for j,color in enumerate(('蔥青','蔥白','蔥')):
            for k in range(6):
                a,b = i+j*6, i+(j+1)%3*6
                m = (k+1)%6
                self.face((a+k,a+m,b+m,b+k), color)

    def wakame(self, pose, length):
        # 波浪裙帶菜的峰谷高低錯開。
        i = len(self.verts)
        for j,h in enumerate((0,7,2,9,-1)):
            self.verts.append(pose((j-2)*length/4, -10+(j%2)*4, h))
            self.verts.append(pose((j-2)*length/4+3, 9+(j%2)*4, 8-h))
        self.verts.append(pose(0,0,-9))
        for j in range(4):
            a=i+2*j
            self.face((a,a+2,a+3),'海帶')
            self.face((a,a+3,a+1),'海帶光' if j%2 else '海帶邊')
            self.face((a,i+10,a+2),'海帶')
            self.face((a+1,a+3,i+10),'海帶')
        self.face((i,i+1,i+10),'海帶')
        self.face((i+8,i+10,i+9),'海帶')


def _stew(m):
    m.stock(122,'汁')
    # 下層切塊錯落露出，保留琥珀色煮汁。
    for x,y,r,a,z,c in [
        (-82,59,29,10,142,'雞皮'),(-36,88,30,33,144,'蒟蒻'),(21,99,24,42,147,'雞'),
        (68,64,29,4,145,'芋'),(103,19,27,-28,144,'雞皮'),(93,-30,26,8,143,'蒟蒻'),
        (70,-80,25,13,144,'雞皮'),(9,-98,29,-15,142,'筍'),(-49,-93,24,41,144,'雞'),
        (-82,-62,29,-32,143,'蒟蒻'),(-107,6,26,22,146,'筍'),(-34,20,24,42,142,'雞'),
        (24,43,26,-3,141,'雞皮'),(-21,-41,26,-34,142,'芋'),(36,-20,26,25,144,'雞')]:
        outline = [(-.96,-.56),(.43,-.87),(1,.17),(.36,.81),(-.86,.63)]
        if c in ('筍','蒟蒻'):
            outline = [(-.92,-.57),(.91,-.76),(.70,.64),(-.77,.78)]
        edge = '藕皮' if c in ('芋','筍') else ('蒟蒻' if c=='蒟蒻' else '雞')
        m.piece(_pose(x,y,z,a,7,-5), outline, [(-24,1.07*r,r,edge),(0,.85*r,.81*r,c)], c)
    m.lotus(_pose(-64,-9,149,-18,11,-6), 38)
    m.lotus(_pose(49,36,150,24,-9,11), 36)
    m.carrot(_pose(-18,61,147,-12,-9,12),28)
    m.carrot(_pose(82,-35,149,22,13,-13),27)
    m.carrot(_pose(-37,-76,149,-8,9,-7),26)
    m.shiitake(_pose(-8,-1,151,33,-7,-16),26)
    m.shiitake(_pose(15,-65,147,7,14,8),26)
    m.shiitake(_pose(-74,72,145,-22,9,15),21)
    for x,y,z,a,tilt in [(-86,33,150,26,-15),(-57,46,153,73,8),(62,82,152,-23,14),
                          (85,65,150,-54,-12),(55,-81,151,44,9),(-89,-55,152,-36,-7)]:
        m.pea(_pose(x,y,z,a,17,tilt),52)


def _miso(m):
    m.stock(137,'湯')
    for x,y,z,a,t,b in [(-77,33,141,-18,-7,9),(31,72,140,25,10,4),(85,15,141,14,7,-12),
                        (-12,1,141,-26,-7,7),(-73,-53,140,4,6,-10),(36,-73,140,24,-9,9)]:
        m.piece(_pose(x,y,z,a,t,b),[(-1,-1),(1,-1),(1,1),(-1,1)],
                [(-18,19,19,'豆腐'),(11,19,19,'豆腐')],'白')
    for x,y,a,w in [(-31,78,14,48),(31,18,68,47),(-105,-10,83,38),(-16,-69,-22,44),
                    (80,-44,-38,43),(-49,-7,-30,35),(65,73,-45,31)]:
        m.wakame(_pose(x,y,136,a,7,-5),w)
    for x,y,r,a in [(-22,40,10,9),(4,52,9,28),(17,-30,11,36),(47,-25,8,11),
                    (-78,84,8,-7),(-51,-91,9,17),(99,-14,9,23)]:
        m.scallion(_pose(x,y,138,a,8,-6),r)
    for x,y,a in [(-12,101,40),(-49,43,-31),(-65,-23,21),(-30,-33,55),(1,-99,8),
                  (72,-81,75),(106,46,22),(6,24,21),(62,-16,-13)]:
        m.garnish(_pose(x,y,137,a), [(-6,-3),(6,-3),(6,3),(-6,3)], -8,3,'蔥青','蔥')
    for x,y,r in [(-24,111,3),(-16,115,1.8),(73,41,4),(65,38,2),(-107,-38,4),(-98,-41,2),
                  (112,-39,3),(-28,-102,3),(43,-108,2),(9,88,3),(55,5,2)]:
        m.garnish(_pose(x,y,137,20), _ring(5,r), -2,.65,'湯光','油花')


def _drive(obj, path, axis, body, prop, expression):
    driver = obj.driver_add(path, axis).driver
    var = driver.variables.new()
    var.name, var.type = 'v','SINGLE_PROP'
    var.targets[0].id = body
    var.targets[0].data_path = f'["{prop}"]'
    driver.expression = expression


def build(body, lid):
    body['dish'] = 1
    body.id_properties_ui('dish').update(min=0, max=2, default=1, description='0 空鍋，1 筑前煮，2 味噌湯')
    body['lid_open'] = True
    body.id_properties_ui('lid_open').update(default=True, description='把鍋蓋移到左爐口，取消勾選可蓋回')
    # 左爐口的中心距為 412 mm，蓋內斜面落在爐圈上。
    _drive(lid, 'delta_location', 0, body, 'lid_open', '-.412*v')
    _drive(lid, 'delta_location', 2, body, 'lid_open', '-.1895*v')
    palette = _palette()
    for choice,(name,title,model) in enumerate(((STEW,'筑前煮',_stew),(SOUP,'味噌湯',_miso)),1):
        m = Meal(palette)
        model(m)
        obj = m.object(body.users_collection[0], name, title, (0,0,0), body)
        obj['dish_id'] = choice
        # 只驅動附加縮放，保留手動縮放與素材同步。兩道菜都會匯入 GLB。
        for axis in range(3):
            _drive(obj, 'delta_scale', axis, body, 'dish', f'1 if v == {choice} else 0')
    body.update_tag()
    bpy.context.view_layer.update()
