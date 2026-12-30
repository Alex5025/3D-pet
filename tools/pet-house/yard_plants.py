"""橋下溪石、玄關踏步石與庭園下草。保留單件原點，沿用湯口的葉片放樣與材質打包方式。"""

from math import cos, pi, sin, tau
from pathlib import Path

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from house_assets_b import islands
from inlet_plants import Plant
from study_desk import finish


ART = Path(__file__).with_name('yard')
UP = Vector((0, 0, 1))


def radial(a):
    return Vector((cos(a), sin(a), 0))


def fit(points, size):
    """只調整網格，讓接地深度、座標和單件外框與原物件一致。"""
    for axis in range(3):
        lo = min(p[axis] for p in points)
        hi = max(p[axis] for p in points)
        start = -size[axis]/2 if axis != 2 else 0
        for p in points:
            p[axis] = start+(p[axis]-lo)*size[axis]/(hi-lo)


def pebble(obj, index, mat):
    shape = Plant(index)
    phase = (2.3, 4.8, .55)[index]
    count = 20
    # 由埋入溪床的底面向上收，水際以同一圈貼圖轉深。三顆石頭的峰線偏向不同側。
    rings = ((.46,0,.985),(.83,.145,.90),(.924,.325,.80),(1,.49,.72),
             (.94,.65,.635),(.783,.804,.509),(.574,.912,.373),(.32,.979,.216))
    for j,(radius,height,uvr) in enumerate(rings):
        ring = []
        for i in range(count):
            a = tau*i/count
            x,y = cos(a),sin(a)
            edge = 1+.064*cos(a*3+phase)+.039*sin(5*a-phase)+.026*sin(8*a+height)
            rim = radius*edge
            shift = 1-radius
            z = height + sin(pi*height)*(.049*sin(a+phase)+.04*cos(3*a-phase))
            p = Vector((rim*x+(.48,-.19,.35)[index]*shift,
                        rim*y+(-.41,.12,.23)[index]*shift,z))
            # 橋西的石肩沿底梁收低，北岸兩石的相向側各退讓少許。
            if index == 0:
                p.z *= .71+.27*p.x-.20*p.y
            else:
                p.x += (.46 if index==1 else .33)*p.y
            ring.append(shape.point(p, ((index+.5+.485*x*uvr)/3,.5+.485*y*uvr)))
        if j:
            shape.skin(last,ring)
        else:
            shape.face(tuple(reversed(ring)))
        last = ring
    top = Vector(((.48,-.19,.35)[index],(-.41,.12,.23)[index],1))
    if index==0:
        top.z=.71+.27*top.x-.20*top.y
    center = shape.point(top, ((index+.5)/3,.5))
    for i,p in enumerate(last):
        shape.face((p,last[(i+1)%count],center),True)
    fit(shape.verts,obj.dimensions)
    shape.replace(obj,mat)


# 原始排布有六叢在同一點。將根部錯開，靠竹籬處沿縫生長，不更動物件的變換。
# 各列為相對物件原點的根部偏移（公尺）與葉冠的寬、深係數。
SHOOTS = {
    1: (-.029,-.046,.96,.93), 3: (-0.157, 0.012, 0.56, 0.55),
    4: (0.008, -0.051, 0.235, 0.362), 5: (-0.058, -0.117, 0.167, 0.302),
    6: (.061,.039,.60,.7), 7: (0.118, 0.054, 0.55, 0.59),
    8: (-0.038, 0.106, 0.63, 0.43), 9: (-0.129, 0.002, 0.38, 0.768),
    10: (.055,.047,.72,.65), 11: (-0.081, 0.074, 0.52, 0.61),
    12: (0.095, -0.073, 0.352, 0.366), 13: (-0.147, 0.049, 0.67, 0.76),
    14: (-0.091, -0.108, 0.38, 0.43), 15: (.046,-.016,.79,.87),
    16: (0.177, 0.054, 0.271, 0.369), 17: (-.061,-.075,.78,.66),
    19: (0.134, -0.043, 0.5, 0.69), 20: (0.204, -0.099, 0.169, 0.208),
    21: (.032,-.013,.85,.76), 22: (0.087, -0.06, 0.72, 0.65),
    23: (.126,.038,.62,.68), 24: (0.129, -0.069, 0.285, 0.236),
    25: (.067,-.067,.68,.61), 26: (-.126,-.021,.63,.67),
    27: (-.052,.045,.52,.77), 29: (-0.079, 0.109, 0.29, 0.32),
    30: (-0.043, -0.116, 0.29, 0.47), 31: (0.153, -0.076, 0.39, 0.48),
    33: (.105,-.024,.48,.83), 34: (-0.036, 0.116, 0.46, 0.35),
    35: (0.016, -0.046, 0.53, 0.48),
}


# 由玄關向外，各石用獨立的俯視輪廓。相鄰兩塊的寬肩彼此錯開，留出草縫。
PATH_OUTLINES = (
    ((1,.21),(.77,.73),(.33,.89),(.13,.83),(-.32,1),(-.92,.56),
     (-1,.06),(-.79,-.37),(-.26,-.55),(.28,-1),(.82,-.88),(.94,-.45)),
    ((1,.19),(.73,.62),(.31,.56),(-.22,1),(-.74,.8),(-1,.13),
     (-.92,-.19),(-.91,-.64),(-.48,-1),(-.06,-.84),(.74,-.66),(.96,-.40)),
    ((1,.38),(.76,.89),(.23,1),(-.23,.66),(-.62,.48),(-1,-.21),
     (-.91,-.72),(-.52,-.79),(-.16,-.62),(.39,-1),(.78,-.76),(.8,-.33)),
    ((1,-.18),(.73,.44),(.05,.61),(-.41,1),(-.74,.87),(-1,.2),
     (-.87,-.36),(-.64,-.50),(-.22,-1),(.43,-.68),(.82,-.75)),
    ((1,.03),(.78,.77),(.48,1),(.08,.91),(-.12,.56),(-.82,.5),
     (-1,.04),(-.7,-.58),(-.3,-.81),(.16,-1),(.68,-.65),(.83,-.29)),
    ((1,-.39),(.92,.01),(.51,.31),(.15,.32),(-.51,1),(-.94,.66),
     (-1,.03),(-.83,-.64),(-.42,-1),(-.16,-.91),(.49,-.97),(.84,-.76)),
)


def stepping_stones(scene):
    """保留拆件原點、最大寬深與踏面標高，僅重塑天然石緣。"""
    stone = finish('玄關踏步石 ・ 斑晶安山岩', 'A49B8E', .68, art=ART/'andesite.png')
    for index, outline in enumerate(PATH_OUTLINES):
        name = '1f_path_stones' if not index else f'1f_path_stones_{index+1}'
        obj = scene.objects[name]
        # 首塊的原點在整條參道中央，其餘五塊各自置中。
        corners = [Vector(c) for c in obj.bound_box]
        center = sum(corners, Vector())/8
        size = obj.dimensions.copy()
        shape = Plant(350+index)
        border = []
        for i, start in enumerate(outline):
            a = Vector(start)
            b = Vector(outline[(i+1) % len(outline)])
            for t in (.21, .79):
                border.append(a.lerp(b, t)*(1+shape.random.uniform(-.023, .023)))

        # 外圍保留岩層轉折，肩部磨圓，石心供落腳。苔色只沿外緣與入土處分布。
        phase = 1.71*index
        rows = ((.77,0,.985), (1,.39,.914), (.98,.764,.818),
                (.91,.955,.746), (.815,1,.616))
        for j,(radius,z,uvr) in enumerate(rows):
            ring = []
            for i,v in enumerate(border):
                a = tau*i/len(border)
                wear = .55*cos(3*a+phase)+.25*sin(7*a-phase)+.20*cos(5*a)
                r = radius + (0,0,.019,.036,.067)[j]*wear
                h = z + (0,.036,.083,.029,0)[j]*wear
                p = Vector((v.x*r, v.y*r, h))
                u,w = v.normalized()*uvr
                uv = ((index%3+.5+.488*u)/3, (index//3+.5+.488*w)/2)
                ring.append(shape.point(p, uv))
            if j:
                shape.skin(last, ring, j>=2)
            else:
                shape.face(tuple(reversed(ring)))
            last = ring
        top = shape.point(Vector((0,0,1)), ((index%3+.5)/3, (index//3+.5)/2))
        for i,v in enumerate(last):
            shape.face((v,last[(i+1)%len(last)],top))
        fit(shape.verts, size)
        for p in shape.verts:
            p += center-UP*(size.z/2)
        shape.replace(obj, stone)
    bpy.context.view_layer.update()


def lawn_surface(scene):
    """參道與側庭共用投影，僅在兩塊地坪相接的邊上取消倒角。"""
    mat = finish('庭園 ・ 連片苔地', '7B9546', .85, art=ART/'moss_lawn.png')
    path, garden, spring = [scene.objects[name] for name in
                            ('1f_genkan_path', '1f_side_garden', '1f_onsen_yard')]
    seam = garden.location.x - garden.dimensions.x/2
    if abs(path.location.x+path.dimensions.x/2-seam) > 1e-5:
        raise ValueError('側庭與玄關參道未相接')
    for obj in (path, garden, spring):
        mesh = obj.data
        if obj != spring:
            # 沿用四圈外緣，接縫兩端共用同一組高度與進深。
            if len(mesh.vertices) != 32:
                raise ValueError(f'草坪外框已變更 {obj.name}')
            side = 1 if obj == path else -1
            rim = Plant(0)
            for j in range(4):
                ring = []
                for i in ((0, 1, 4, 5, 6, 7) if side == 1 else (0, 1, 2, 3, 4, 5)):
                    p = mesh.vertices[8*j+i].co.copy()
                    if p.x*side > 0:
                        p.x = seam-obj.location.x
                    ring.append(rim.point(p, (0, 0)))
                ring.reverse()
                if j:
                    rim.skin(last, ring, False)
                else:
                    rim.face(tuple(reversed(ring)))
                last = ring
            rim.face(tuple(last))
            rim.replace(obj, mat)
            mesh = obj.data
        else:
            mesh.materials[0] = mat
        uv = mesh.uv_layers.active or mesh.uv_layers.new()
        for loop in mesh.loops:
            p = obj.matrix_world @ mesh.vertices[loop.vertex_index].co
            uv.data[loop.index].uv = ((p.x-14.5)/5.8, (p.y+10.7)/5.8)

    # 僅取地面與湯口苔丘本體，不把丘上的葉尖當成地表。
    points, faces = [], []
    for obj in (path, garden, spring, *(scene.objects[f'1f_inlet_moss_{i:02}'] for i in range(1,5))):
        offset = len(points)
        points.extend(obj.matrix_world @ v.co for v in obj.data.vertices)
        surface = obj.data.loop_triangles
        if obj.name.startswith('1f_inlet_moss_'):
            mound = {f.index for f in islands(obj.data)[0]}
            surface = [t for t in surface if t.polygon_index in mound]
        faces.extend(tuple(offset+i for i in f.vertices) for f in surface)
    return BVHTree.FromPolygons(points, faces, all_triangles=True)


class Groundcover(Plant):
    def __init__(self, index, location, surface):
        super().__init__(750+index)
        self.phase = self.random.uniform(0, tau)
        self.origin = location.copy()
        self.surface = surface

    def soil(self, p):
        hit = self.surface.ray_cast(self.origin+p+UP, -UP)[0]
        if hit is None:
            raise ValueError('庭園下草未落在地表')
        return hit-self.origin-UP*.005

    @staticmethod
    def spot(i):
        return ((4.5+i*9)/352,4.5/256)

    def flower(self,p):
        # 花瓣、花心和短梗共用貼圖角落的色票。
        base=self.soil(p)
        top=base+UP*self.random.uniform(.055,.085)
        for j, (root,radius,hue) in enumerate(((base,.0017,3),(top,.00165,3),
                                               (top+UP*.004,.007,1),(top+UP*.009,.0045,1))):
            ring=[self.point(root+radial(i*tau/5)*radius,self.spot(hue)) for i in range(5)]
            if j:
                self.skin(last,ring)
            else:
                self.face(tuple(reversed(ring)))
            last=ring
        self.face(tuple(last))
        for j in range(5):
            a=self.phase+j*tau/5
            stem=top+UP*.002
            row=[self.point(stem+radial(a+turn)*length+UP*rise,self.spot(2))
                 for turn,length,rise in ((0,.002,0),(-.5,.015,.004),(-.27,.023,.008),
                                          (.27,.023,.008),(.5,.015,.004))]
            self.face(tuple(row))

    def ear(self, base, tip, width):
        # 石縫裡的穗梗向外彎曲，穗底以金褐漸變到米白。
        root=self.soil(base)
        for j,(t,r,hue) in enumerate(((0,.0018,0),(.47,.0016,0),(.76,.0016,0),
                                      (.79,.009,1),(.92,.011,1.5),(1,.003,2))):
            pos=root.lerp(tip,t)
            pos.x+=.024*t*(1-t)
            ring=[self.point(pos+radial(i*tau/5)*r*width,self.spot(hue)) for i in range(5)]
            if j:
                self.skin(last,ring)
            else:
                self.face(tuple(reversed(ring)))
            last=ring
        self.face(tuple(last))

    def shoots(self, origin, sx, sy, index):
        """用短葉讓主叢逐漸過渡到草坪上的細芽。"""
        rnd = self.random.uniform
        for j in range(3 + index%3):
            a = self.phase + j*2.4 + rnd(-.33,.33)
            p = origin + Vector((sx*cos(a),sy*sin(a),0))*rnd(.115,.221)
            root = self.soil(p)
            for i in range(3):
                angle = a + (i-1)*.98
                start = len(self.verts)
                self.blade(root, angle, rnd(.032,.085), rnd(.02,.058),
                           rnd(.006,.012), rnd(.6,1.65), (i+j)%4, steps=2)
                for t in range(start,len(self.verts)):
                    u,v = self.uv[t]
                    self.uv[t] = ((256+(u*512-384)*.75)/352, .2+.78*v)

    def tuft(self, size, index):
        dx,dy,sx,sy=SHOOTS.get(index,(0,0,1,1))
        origin=Vector((dx,dy,0))
        rnd=self.random.uniform
        w=min(size.x*.41,size.y*.517)
        # 葉尖垂落，外層低而寬，裡層較直。每片在苔面上重新落根。
        for i in range(13):
            a=self.phase+i*2.4+rnd(-.17,.17)
            root=origin+radial(a)*rnd(.008,.031)*min(sx,sy)
            root=self.soil(root)
            if i<6:
                h,r,curl = rnd(.28,.51),rnd(.78,1.03),rnd(1.66,2.55)
            elif i<10:
                h,r,curl = rnd(.59,.78),rnd(.53,.79),rnd(1.06,1.76)
            else:
                h,r,curl = rnd(.86,1),rnd(.21,.45),rnd(.53,.91)
            start=len(self.verts)
            if index in (4,5,16,20):
                h *= .72
            self.blade(root,a,(size.z-root.z)*h,w*r,w*rnd(.068,.125),curl,
                       (i+index)%4,steps=5)
            for j in range(start,len(self.verts)):
                p=self.verts[j]
                p.x=root.x+(p.x-root.x)*sx
                p.y=root.y+(p.y-root.y)*sy
                if index in (3,7,8,14,31,35):
                    p.x += (p.z-root.z)*(.13*sin(self.phase)+dx*.4)
                    p.y += (p.z-root.z)*dy*.69
                u,v=self.uv[j]
                self.uv[j]=((256+(u*512-384)*.75)/352,v)
        # 在葉冠邊緣加小葉叢，各自沿中央脈微折。
        full = index in (1,2,6,15,18,21,28,32)
        for j in range(3 if full else 2):
            a=self.phase+tau*j/(3 if full else 2)
            p=origin+Vector((sx*cos(a),sy*sin(a),0))*.109
            if index in (3,7,8,14,31,35):
                p=origin+radial(a)*.032
            if index in (5,16,20,24):
                p=origin+radial(a)*.025
            if full:
                p=Vector((.143*cos(a),.094*sin(a),0))
                if index==1:
                    p.y-=.055
                    p.x-=.025
            base=self.soil(p)
            for i in range(6):
                angle=a+tau*i/6
                scale = .63 if min(sx,sy)<.45 else 1.
                line=(radial(angle)*rnd(.03,.055)+UP*rnd(.029,.064))*scale
                side=radial(angle+pi/2)*rnd(.012,.018)*scale
                mid=self.point(base+line*.58,((268+24*(i%2))/352,.68))
                ring=[self.point(base+line*l+side*f+UP*(abs(f)*.004),
                                 ((268+24*(i%2)+9*f)/352,.31+.675*l))
                      for l,f in ((0,0),(.45,-.87),(.81,-.72),(1,0),(.81,.72),(.45,.87))]
                for t,m in enumerate(ring):
                    self.face((mid,m,ring[(t+1)%6]))
            if full and j==0:
                for delta in (-.39,.03,.42):
                    self.flower(Vector((.16*cos(a+delta),.13*sin(a+delta),0)))
        if index in (4,5,16,20):
            for i, (dx,dy,h) in enumerate(((-.025,.017,.91),(.008,.009,1.),(.019,-.023,.84))):
                tip=origin+Vector((dx,dy,size.z*h))
                self.ear(origin+radial(i*2.4)*.013,tip,.88 if index==5 else 1.)
        # 平緩的參道和側庭可讓短葉向外延伸，溫泉石縫留給穗梗。
        if self.origin.x > 14.6:
            self.shoots(origin, sx, sy, index)


def refine(scene):
    stone = finish('橋下溪石 ・ 石英與地衣', '686962', .52, art=ART/'stream_pebbles.png')
    plants = finish('庭園下草 ・ 苔墊與細葉', '749845', .85, art=ART/'garden_floor.png')
    for index in range(3):
        pebble(scene.objects[f'1f_yard_creek_rock_{index+1}'], index, stone)
    plant_lawn(scene, plants)
    stepping_stones(scene)


def plant_lawn(scene, plants):
    surface = lawn_surface(scene)
    for index in range(1,36):
        obj=scene.objects[f'1f_yard_grass_{index:02}']
        m=Groundcover(index, obj.location, surface)
        m.tuft(obj.dimensions,index)
        m.replace(obj,plants)
    bpy.context.view_layer.update()
