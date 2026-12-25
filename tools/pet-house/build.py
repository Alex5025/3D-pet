"""以 Blender 背景模式由定案平面圖產生雙層箱庭，單位為公尺。"""

import argparse
from contextlib import contextmanager
import json
import math
import random
import sys
from math import cos, sin, pi, sqrt, tau
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
PLAN = json.loads((ROOT / 'docs/design/pet-house-floorplan.json').read_text(encoding='utf-8'))
parser = argparse.ArgumentParser()
parser.add_argument('--output', type=Path, default=ROOT / 'models/pet-house')
parser.add_argument('--width', type=int, default=2560)
parser.add_argument('--samples', type=int, default=48)
parser.add_argument('--draft', action='store_true')
args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
out = args.output.resolve()
out.mkdir(exist_ok=True, parents=True)
rng = random.Random(128)
rnd, pick = rng.uniform, rng.choice
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
scene.render.film_transparent = False
scene.render.engine = 'CYCLES'
scene.cycles.samples = args.samples
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 6
scene.cycles.diffuse_bounces = 3
scene.cycles.sample_clamp_indirect = 6
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.resolution_x = args.width
scene.render.resolution_y = round(args.width * 9 / 16)
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
scene.view_settings.exposure = .35
bpy.context.preferences.filepaths.save_version = 0

def collection(name, parent=None):
    c = bpy.data.collections.new(name)
    (parent or scene.collection).children.link(c)
    return c

base = collection('00 ・ 石垣與地基')
lower = collection('01 ・ 一樓')
garden = collection('02 ・ 庭園與溫泉')
upper = collection('03 ・ 二樓')
roofs = collection('04 ・ 燻瓦屋頂')
guides = collection('05 ・ 互動定位與巡迴路徑')
studio = collection('06 ・ 攝影棚')
lights = collection('燈光', studio)
guides.hide_viewport = guides.hide_render = True
meta = PLAN['meta']
estate, elev = meta['estate'], meta['elevations']
W, D, S, E = (estate[k] for k in ('width','depthLeft','stepX','depthRight'))
onsen_edge, center_depth = estate['onsenStepX'], estate['depthCenter']
G = elev['stoneBaseHeight']
L = G + .32
U = L + elev['floor1Height']
R = U + elev['floor2Height']
floors = PLAN['floors']
props = {p['id']:p for f in floors.values() for p in f['props']}
hole = props['2f_stair_open']
stairs = props['1f_stairs']
walk = props['1f_onsen_walk']
water_level = .236  # 相對於溫泉草地
spout_tip = (.587,.716,.734)
stream_offset = (.152,.259)

def rgb(h):
    return tuple(((int(h[i:i+2],16)/255 + .055)/1.055)**2.4 for i in (0,2,4))

palette = {}
def material(name, color, rough=.59, metal=0, light=0, grain=None):
    m = bpy.data.materials.new(name)
    if not m.node_tree:
        m.use_nodes = True
    m.diffuse_color = (*rgb(color),1)
    m.roughness, m.metallic = rough, metal
    shader = m.node_tree.nodes.get('Principled BSDF')
    inputs = shader.inputs
    inputs['Base Color'].default_value = m.diffuse_color
    inputs['Roughness'].default_value = rough
    inputs['Metallic'].default_value = metal
    if light:
        inputs['Emission Color'].default_value = m.diffuse_color
        inputs['Emission Strength'].default_value = light
    if grain:
        nodes = m.node_tree.nodes
        link = m.node_tree.links.new
        coord = nodes.new('ShaderNodeTexCoord')
        coord.location = (-1160,300)
        scale = nodes.new('ShaderNodeVectorMath')
        scale.location = (-960,300)
        scale.operation = 'MULTIPLY'
        scale.inputs[1].default_value = grain
        link(coord.outputs['Object'],scale.inputs[0])
        noise = nodes.new('ShaderNodeTexNoise')
        noise.location = (-750,300)
        noise.inputs['Scale'].default_value = 1
        noise.inputs['Detail'].default_value = 3.5
        noise.inputs['Distortion'].default_value = .38
        link(scale.outputs[0],noise.inputs['Vector'])
        tint = nodes.new('ShaderNodeValToRGB')
        tint.location = (-520,320)
        for e, v, fac in zip(tint.color_ramp.elements,(.22,.76),(.67,1.25)):
            e.position = v
            e.color = (*(min(c*fac,1) for c in m.diffuse_color[:3]),1)
        link(noise.outputs[0],tint.inputs[0])
        link(tint.outputs[0],inputs['Base Color'])
        bump = nodes.new('ShaderNodeBump')
        bump.location = (-490,-40)
        bump.inputs['Strength'].default_value = .23
        bump.inputs['Distance'].default_value = .009
        link(noise.outputs[0],bump.inputs['Height'])
        link(bump.outputs[0],inputs['Normal'])
    palette[name] = m
    return name

wood = [material('檜木'+str(i),c, .48,grain=(1.2,19,23))
        for i,c in enumerate(('B97448','CE8F59','BE7F50','D69B67','C6844F','AC653E'))]
beam = material('栗木','754028',grain=(2,13,17))
post = material('立柱','673826',grain=(18,18,1.2))
dark = material('胡桃','492B25',grain=(1,14,14))
oak = material('竹木','DEA965',grain=(2,13,14))
wall = material('漆喰','F5E4CA',grain=(9,9,9))
stone = [material('安山岩'+str(i),c,grain=(7,7,7))
         for i,c in enumerate(('917F72','B0A394','BEB2A2','857F79','AFA18E','797273'))]
tile = [material('燻瓦'+str(i),c,.69,grain=(18,18,18))
        for i,c in enumerate(('434052','484658','555264','393745','5D5968'))]
straw = [material('藺草'+str(i),c,grain=g) for i,(c,g) in enumerate(
         [('D6C988',(3,95,4)),('E4D6A1',(95,3,4))])]
moss = material('青苔','89934C',grain=(5,5,7))
gravel = material('白砂','E7D8C1',grain=(55,55,55))
water = material('翡翠','54BDB0',.15,.18,grain=(4,4,9))
spring = material('青磁湯色','489F9C',.19,.12,grain=(3,5,7))
wet_stone = [material('湯石'+str(i),c,.45,grain=(6,6,6))
             for i,c in enumerate(('766F65','978E7D','ABA392','656564','918777','75716D'))]
pond = material('碧潭','29696C',.19,.25,grain=(3,4,7))
gold = material('真鍮','E0A551',.27,.55)
steel = material('錫','BEC7CB',.26,.66)
mirror = material('鏡','ABC6CE',.15,.8)
ink = material('墨','262033',.41)
glow = material('燈火','FFCA68',.38,0,3.1)
paper = material('障子','FFE8B8',.69,0,.32)
moon = material('月色','FFDC8D',.55,0,1.85)
neon = material('霓虹','FF74C9',.39,0,1.5)
aqua = material('星光','80EDFF',.4,0,1.3)
for s in ('cream FFF3DB;white FFF9F0;fog CAD6D0;sage A3C599;blue 94B5D9;indigo 25365C;'
          'red B82D31;cherry E74439;coral FE8873;plum 60416F;lilac A67DB7;violet 473663;'
          'clay 994536;teal 3D7877;pine 315843;leaf 5A8538;lime A3B94B;olive 8C9544;'
          'sun EAA128;ginger EC8D44;coffee 472320;black 181522;ripple A6EFE0;'
          'maple 9F1D27;flame E33F1F;honey FF8132;wine 811129;tan E0BE87').split(';'):
    k,c = s.split()
    material(k,c)
material('背景','F9EACC',.85,0,.33)
books = ['indigo','clay','teal','tan','olive','red','cream','plum','blue']

# 平面座標採向南的深度軸。轉為 Blender 的 -Y 時一併反轉面繞序。
class Part:
    def __init__(self, col, name, center, data=None):
        global part
        part = self
        self.col, self.name, self.center, self.data = col, name, center, data
        self.verts, self.faces, self.indices, self.smooth, self.mats = [], [], [], [], {}

    def add(self, mat, verts, faces, smooth=False):
        start = len(self.verts)
        self.verts.extend(verts)
        idx = self.mats.setdefault(mat,len(self.mats))
        for f in faces:
            self.faces.append(tuple(start+i for i in reversed(f)))
            self.indices.append(idx)
            self.smooth.append(smooth)

    def finish(self):
        x,y,z = self.center
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata([(a-x,y-b,c-z) for a,b,c in self.verts],[],self.faces)
        for mat in self.mats:
            mesh.materials.append(palette[mat])
        mesh.polygons.foreach_set('material_index',self.indices)
        mesh.polygons.foreach_set('use_smooth',self.smooth)
        mesh.update()
        if mesh.validate():
            raise ValueError(f'網格有誤 {self.name}')
        obj = bpy.data.objects.new(self.name,mesh)
        self.col.objects.link(obj)
        obj.location = x,-y,z
        if self.data:
            for key in ('id','label','x','z','w','d','kind'):
                if key in self.data:
                    obj[key] = self.data[key]
        return obj

# 矩形截角用實體網格，匯出時不需套用修改器。
def box(m,x,y,z,w,d,h,b=.009,angle=0):
    a,c,e = w/2,d/2,h/2
    b = min(b,a*.44,c*.44,e*.44)
    verts,faces = [],[]
    for j in range(4 if b else 2):
        if b:
            t = b if j in (0,3) else 0
            q = b*.35 if t else b
            u,v = a-t,c-t
            level = (-e,-e+b,e-b,e)[j]
            ring = [(-u+q,-v),(u-q,-v),(u,-v+q),(u,v-q),(u-q,v),(-u+q,v),(-u,v-q),(-u,-v+q)]
        else:
            ring = [(-a,-c),(a,-c),(a,c),(-a,c)]
            level = e if j else -e
        n = len(ring)
        for i,(s,t) in enumerate(ring):
            if angle:
                s,t = s*cos(angle)-t*sin(angle),t*cos(angle)+s*sin(angle)
            verts.append((x+s,y+t,z+level))
            if j:
                k = (j-1)*n+i
                l = (j-1)*n+(i+1)%n
                faces.append((k,l,l+n,k+n))
    faces.extend([tuple(reversed(range(n))),tuple(range(len(verts)-n,len(verts)))])
    part.add(m,verts,faces)

def frame(a,b):
    axis = (Vector(b)-Vector(a)).normalized()
    u = axis.cross(Vector((0,0,1) if abs(axis.z)<.9 else (0,1,0))).normalized()
    return u,axis.cross(u)

def rod(m,a,b,r,r2=None,n=10):
    u,v = frame(a,b)
    a,b = Vector(a),Vector(b)
    r2 = r if r2 is None else r2
    vs,fs = [],[]
    for i in range(n):
        t = tau*i/n
        p = cos(t)*u + sin(t)*v
        vs.extend([a+r*p,b+r2*p])
        j,k = 2*i,2*((i+1)%n)
        fs.append((j,k,k+1,j+1))
    fs.extend([tuple(reversed(range(0,2*n,2))),tuple(range(1,2*n,2))])
    part.add(m,vs,fs)

def cyl(m,x,y,z,r,h,r2=None,n=20):
    rod(m,(x,y,z-h/2),(x,y,z+h/2),r,r2,n)

def chain(m,pts,r,n=7):
    for a,b in zip(pts,pts[1:]):
        rod(m,a,b,r,n=n)

def ring(m,x,y,z,a,b,r,vertical=False,n=32):
    pts = [(x+a*cos(t),y if vertical else y+b*sin(t),z+b*sin(t) if vertical else z)
           for t in (i*tau/n for i in range(n+1))]
    chain(m,pts,r)

def ball(m,x,y,z,a,b=None,c=None,p=1,n=16,rock=False):
    b,c = b or a,c or a
    def power(f):
        return math.copysign(abs(f)**p,f)
    verts,faces = [(x,y,z-c)],[]
    rows = max(4,n//2)
    for j in range(1,rows):
        t = pi*(j/rows-.5)
        for i in range(n):
            s = tau*(i+j*.23*rock)/n
            r = power(cos(t))*(rnd(.84,1.14) if rock else 1)
            verts.append((x+a*r*power(cos(s)),y+b*r*power(sin(s)),z+c*power(sin(t))))
            k,l = 1+(j-1)*n+i,1+(j-1)*n+(i+1)%n
            faces.append((0,l,k) if j==1 else (k-n,l-n,l,k))
    k = len(verts)
    verts.append((x,y,z+c))
    for i in range(n):
        faces.append((k-n+i,k-n+(i+1)%n,k))
    part.add(m,verts,faces,not rock)

def point(x,y,z,energy=36,r=.36,color=(1,.58,.26),col=lights):
    data = bpy.data.lights.new('暖光','POINT')
    data.energy,data.shadow_soft_size,data.color = energy,r,color
    ob = bpy.data.objects.new('照明',data)
    col.objects.link(ob)
    ob.location = x,-y,z
    return ob

def courses(m,x,y,z,w,d,h,step):
    n = max(1,round(d/step))
    for j in range(n):
        box(pick(m) if isinstance(m,list) else m,x+w/2,y+(j+.5)*d/n,z-h/2,w-.003,d/n-.004,h,.005)

def rail(x,y,u,v,z,h=.95,n=5):
    length = math.hypot(u-x,v-y)
    def bar(a,b,level,w):
        box(beam,x+(u-x)*(a+b)/2,y+(v-y)*(a+b)/2,z+level,
            abs(u-x)*(b-a)+w,abs(v-y)*(b-a)+w,w)
    k = math.ceil(length/1.16)
    for i in range(k*n+1):
        a = i/(k*n)
        r = .095 if not i%n else .036
        box(post,x+a*(u-x),y+a*(v-y),z+h/2,r,r,h,.004)
        if not i%n:
            box(dark,x+a*(u-x),y+a*(v-y),z+h,.124,.124,.044)
    for f,s in ((.16,.067),(.79,.047),(.95,.1)):
        bar(0,1,f*h,s)

def screen(x,y,z,w,h,side=False,slats=True):
    def bar(m,a,f,t,b,c):
        box(m,x+(f if side else a),y+(a if side else f),z+t,
            .055 if side else b,b if side else .055,c,.002)
    bar(paper,0,0,h/2,w,h)
    for s in (-1,1):
        bar(beam,s*w/2,0,h/2,.08,h)
        bar(beam,0,0,h/2+s*h/2,w,.09)
    if slats:
        for sign in (-1,1):
            for i in range(1,6):
                bar(beam,w*(i/6-.5),sign*.016,h/2,.023,h)
            for i in range(1,8):
                bar(beam,0,sign*.014,h*i/8,w,.022)

@contextmanager
def local_random(seed):
    # 溫泉新增的景石和竹籬使用獨立亂數，維持原有庭園、屋瓦和植栽的排列。
    state = rng.getstate()
    try:
        rng.seed(seed)
        yield
    finally:
        rng.setstate(state)

def foundation():
    p = Part(base,'切石台座',(W/2,center_depth/2,0))
    for x,w,d in ((0,S,center_depth),(S,W-S,E)):
        box(stone[3],x+w/2,d/2,G/2,w,d,G,.02)
    def stone_edge(x,y,u,v):
        k = round(math.hypot(u-x,v-y)/.46)
        for row in range(2):
            for i in range(k+row):
                a,b = max(0,(i-row*.5)/k),min(1,(i+1-row*.5)/k)
                box(pick(stone),x+(u-x)*(a+b)/2,y+(v-y)*(a+b)/2,G*(row+.5)/2,
                    abs(u-x)*(b-a)-.005 if u!=x else .192,
                    abs(v-y)*(b-a)-.005 if v!=y else .192,G/2-.004,.018)
    for edge in ((0,0,W,0),(0,0,0,center_depth),(0,center_depth,S,center_depth),
                 (S,center_depth,S,E),(S,E,W,E),(W,E,W,0)):
        stone_edge(*edge)
    p.finish()
    # 在溫泉側另接一段台座，保留原有庭園和分隔牆。
    with local_random('onsen-base'):
        mid = (center_depth+D)/2
        p = Part(base,'溫泉延伸台座',(onsen_edge/2,mid,0))
        box(stone[3],onsen_edge/2,mid,G/2,onsen_edge,D-center_depth,G,.02)
        stone_edge(0,center_depth,0,D)
        stone_edge(0,D,onsen_edge,D)
        stone_edge(onsen_edge,D,onsen_edge,center_depth)
        p.finish()
    p = Part(base,'架高地板與緣側基座',(W/2,2.7,G))
    box(beam,W/2,2.68,(L+G)/2-.04,W,5.36,L-G-.07)
    # 溫泉入口的基座止於地板下緣，避免頂面與更衣區地板重疊。
    box(stone[2],1.95,5.35,(L+G-.08)/2,3.9,.12,L-G-.08)
    box(moss,14.2,5.9,G,.8,1,.032)
    box(beam,9.5,6.32,L-.12,8.64,.14,.15)
    for i in range(9):
        box(post,5.3+i*1.05,6.26,G+.1,.16,.16,.24)
    for i in range(2):
        box(stone[1],15.34,5.56+i*.33,L-.095-.134*i,2.7,.34,.16)
    p.finish()

room_cols = {}
def room_floors():
    for level,col,z in (('1F',lower,L),('2F',upper,U)):
        for r in floors[level]['rooms']:
            mat = r['mat']
            if mat.startswith('void'):
                continue
            yard = mat in ('stone','gravel','moss')
            group = collection(r['label'],garden if yard else col)
            room_cols[r['id']] = group
            x,y,w,d = (r[k] for k in ('x','z','w','d'))
            height = G+.012 if yard else z
            p = Part(group,r['id'],(x+w/2,y+d/2,height),r)
            if yard:
                box(gravel if mat=='gravel' else moss,x+w/2,y+d/2,height-.016,w,d,.032)
            elif mat in ('tile','genkan'):
                n = round(w/.49)
                for i in range(n):
                    courses([stone[1],stone[2],stone[4]],x+i*w/n,y,z,w/n,d,.088,.45)
            elif r['id']=='2f_study':
                a,b = hole['x'],hole['z']
                u,v = a+hole['w'],b+hole['d']
                for X,Y,A,B in ((x,0,w,b),(x,b,a-x,v-b),(u,b,x+w-u,v-b),(x,v,w,d-v)):
                    courses(wood,X,Y,z,A,B,.14,.19)
            else:
                courses(wood,x,y,z,w,d,.14 if z==U else .08,.19)
            p.finish()
        for r in floors[level]['tatamiZones']:
            p = Part(room_cols[r['id'].removesuffix('_tatami')
                               if 'tea' not in r['id'] else '1f_tatami'],r['id'],(r['x'],r['z'],z),r)
            for a,b,w,d in r['tiles']:
                x,y = r['x']+a+w/2,r['z']+b+d/2
                box('pine',x,y,z+.023,w-.002,d-.002,.046,.003)
                box(straw[int(w<d)],x,y,z+.046,w-(.058 if w<d else .004),
                    d-(.058 if w>d else .004),.012,.004)
            p.finish()

def timber():
    for col,z,h,a,b,edges in (
        (lower,L,U-L,0,W,[0,1.9,3.9,5.2,9.2,10.4,13.8,16.8,W]),
        (upper,U,R-U,3.9,16.8,[3.9,8.1,13.3,16.8])):
        p = Part(col,'軸組 ・ '+('下' if z==L else '上'),(a,0,z))
        box(wall,(a+b)/2,0,z+h/2,b-a,.14,h)
        for k in (z+.09,z+h-.09,z+h-.6):
            box(beam,(a+b)/2,.082,k,b-a,.105,.12)
        for x in edges:
            for y in (0,5.33):
                if z==L and y and x in (1.9,10.4):
                    continue
                box(post,x,y,z+h/2,.14,.15,h)
            if z==L and x==10.4:
                continue
            box(beam,x,2.7,z+h-.16,.138,5.4,.18)
            box(beam,x,2.7,z+h-.59,.105,5.4,.102)
            if z==L and x in (0,1.9,3.9,5.2,9.2,13.8,16.8,W) or z==U:
                end = {0:1.04,1.9:1.96,3.9:1.04,5.2:3.48,9.2:1.6,13.8:1.85,
                       16.8:1.65,W:1.35}.get(x,1.55) if z==L else {3.9:4.1,8.1:2,13.3:2.45,16.8:1.6}[x]
                box(wall,x,end/2,z+(h-.18)/2,.09,end,h-.18)
                box(post,x,end,z+h/2,.112,.12,h)
                box(beam,x,end/2,z+.1,.13,end,.13)
        if z==L:
            p.finish()
            p = Part(upper,'二樓承重樑',(W/2,5.36,U))
            box(beam,W/2,5.36,U-.156,W+.16,.18,.24)
            box(wood[2],W/2,5.405,U-.045,W+.19,.15,.09)
            for x in (0,3.9,5.2,9.2,13.8,16.8,W):
                box(beam,x,5.31,U-.3,.31,.26,.095)
                box(wood[2],x,5.31,U-.372,.218,.211,.065)
            p.finish()
            p = Part(lower,'一樓障子窗',(W/2,2.7,L))
            screen(W,3.23,L+.52,3.5,1.69,True)
            screen(16.8,2.35,L+.04,1.3,2.22,True)
            screen(13.8,3.85,L+.04,1.36,2.22,True)
            screen(9.2,2.35,L+.04,1.45,2.22,True)
            screen(3.9,3.78,L+.04,2.25,2.22,True)
            for x in (6.07,15.52):
                screen(x,.12,L+.12,1.35,2.13)
        else:
            for x in (3.9,8.1,13.3,16.8):
                screen(x,4.79,U+.04,1,2.1,True)
            screen(16.8,2.24,U+.04,1.25,2.1,True)
            for x in (13.92,14.93):
                screen(x,.145,U+.05,1,2.13,False,False)
                ball(dark,x-.32,.202,U+1.1,.05,.024,.05)
            for x in (0,16.8):
                u = 3.9 if not x else W
                for f in (0,5.34):
                    rail(x,f,u,f,U,elev['terraceRailingHeight'])
                rail(x if not x else u,0,x if not x else u,5.35,U)
        p.finish()

# 屋頂前半部在室內上方收邊，讓正面能看見陳設。
def roof(i,a,b,mid,span,rise):
    p = Part(roofs,('西棟','書房','東棟')[i]+' ・ 切妻造',(a,mid,R))
    top = R+rise
    def level(t):
        return top-rise*t+.1*t**5
    width = b-a
    count = round(width/.255)
    step = width/count
    for side in (-1,1):
        def pos(x,t,h=0):
            return (x,mid+side*span*t,level(t)+h)
        for x in (a+.15,b-.15):
            vs = [(x+s,y,z) for s in (-.038,.038) for _,y,z in
                  (pos(x,0,-.08),pos(x,1,-.08),(x,mid,R-.1))]
            fs = [(0,1,2),(5,4,3),(0,3,4,1),(1,4,5,2),(2,5,3,0)]
            part.add(wall,vs,fs if side<0 else [f[::-1] for f in fs])
            box(beam,x,mid+side*span/2,R,.15,span,.165)
            for t in (0,.47):
                h = level(t)-R
                box(post,x,mid+side*t*span,R+h/2,.12,.125,h)
        for j in range(10):
            t,u = j/10,(j+1)/10
            vs = [pos(x,v,h) for h in (-.115,0) for x,v in ((a,t),(b,t),(b,u),(a,u))]
            fs = [(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
            part.add(dark,vs,fs if side>0 else [f[::-1] for f in fs])
            for x in (a,b):
                rod(beam,pos(x,t,-.075),pos(x,u,-.075),.095,n=8)
            for k in range(count):
                x = a+k*step
                vs = [pos(x+step*l/6,v,.02+.048*((l-3)/3)**2+offset)
                      for v,offset in ((t,0),(u+.008,.021),(u+.008,-.014)) for l in range(7)]
                fs = [(s,s+1,s+8,s+7) for s in (*range(6),*range(7,13))]
                part.add(pick(tile),vs,fs if side>0 else [f[::-1] for f in fs])
            for k in range(count+1):
                x = a+k*step
                rod(tile[3] if k in (0,count) else tile[0],pos(x,t,.074),pos(x,u+.013,.074),
                    .063 if k in (0,count) else .032,n=9)
        box(beam,(a+b)/2,mid+side*span,level(1)-.087,width+.14,.13,.145)
        for j in range(count+1):
            x = a+j*step
            rod(tile[1],pos(x,1,.052),pos(x,1.035,.052),.056,n=12)
            rod(tile[4],pos(x,1.035,.052),pos(x,1.04,.052),.027,n=10)
    for h,r in ((.08,.135),(.18,.097)):
        rod(tile[3],(a-.08,mid,top+h),(b+.08,mid,top+h),r,n=14)
    for j in range(count+1):
        x = a+j*step
        rod(tile[2],(x-.014,mid,top+.18),(x+.014,mid,top+.18),.108,n=14)
    for x in (a,b):
        cyl(tile[0],x,mid,top+.15,.123,.32,.085)
        ball(tile[3],x,mid,top+.312,.074)
    p.finish()

foundation()
room_floors()
timber()
roof(0,3.57,8.15,1.47,2.06,elev['roofPeakHeight'])
roof(1,8.13,13.32,1.29,1.85,1.05)
roof(2,13.3,17.12,1.47,2.06,elev['roofPeakHeight'])

def camera(name,target,direction,scale):
    data = bpy.data.cameras.new(name)
    data.type = 'ORTHO'
    data.ortho_scale = scale
    obj = bpy.data.objects.new(name,data)
    studio.objects.link(obj)
    vec = Vector(direction).normalized()
    obj.location = Vector(target)+vec*36
    obj.rotation_euler = (-vec).to_track_quat('-Z','Y').to_euler()
    return obj

def setup():
    p = Part(studio,'無縫背景',(0,0,0))
    box('背景',0,0,-.12,200,200,.225,0)
    p.finish()
    scene.world = bpy.data.worlds.new('天空')
    if not scene.world.node_tree:
        scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get('Background')
    bg.inputs[0].default_value = (.94,.88,.82,1)
    bg.inputs[1].default_value = .61
    for pos,size,power,color in (((3,-10,17),7,2350,(1,.81,.62)),
                                 ((17,3,13),8,2100,(1,.84,.69)),
                                 ((14,-15,8),9,1000,(1,.93,.87))):
        dat = bpy.data.lights.new('柔光箱','AREA')
        ob = bpy.data.objects.new('柔光箱',dat)
        lights.objects.link(ob)
        ob.location = pos
        ob.rotation_euler = (Vector((10,-4,2))-ob.location).to_track_quat('-Z','Y').to_euler()
        dat.shape,dat.size,dat.energy,dat.color = 'DISK',size,power,color
    for z in (L,U):
        for x in ([1,3,6.8,11.8,15.5,18.55] if z==L else [6,10.6,14.9]):
            point(x,2.75,z+1.98,57 if z==L else 39,.68,(1,.72,.46),upper if z==U else lower)
    scene.camera = camera('定案視角',(10.1,-6.17,3.44),(-.36,-1,.324),25.4)
    for screen_data in bpy.data.screens:
        for area in screen_data.areas:
            for space in area.spaces:
                if space.type == 'FILE_BROWSER' and space.params:
                    # 避免把本機的個人資料夾路徑存進共用設計檔。
                    params = space.params
                    # Blender 序列化固定長度欄位，先覆蓋舊路徑的尾端。
                    params.directory = b'/' * len(params.directory)
                    params.directory = b'//'
            if area.type=='VIEW_3D':
                space = area.spaces.active
                space.region_3d.view_perspective = 'CAMERA'
                space.region_3d.view_camera_zoom = 15
                space.overlay.show_overlays = False
                space.shading.color_type = 'MATERIAL'
                space.shading.show_cavity = True
                space.shading.cavity_type = 'WORLD'
                space.shading.show_shadows = True
                space.shading.show_specular_highlight = False
    return scene.camera

def render(name):
    scene.render.filepath = str(out/(name+'.png'))
    bpy.ops.render.render(write_still=True)

def gpu():
    pref = bpy.context.preferences.addons['cycles'].preferences
    for kind in ('OPTIX','CUDA','HIP','METAL'):
        try:
            pref.compute_device_type = kind
            pref.refresh_devices()
            if any(d.type==kind for d in pref.devices):
                for d in pref.devices:
                    d.use = d.type==kind
                scene.cycles.device = 'GPU'
                break
        except TypeError:
            continue

def table(x,y,z,w,d,h,m=beam):
    for s in (-1,1):
        for t in (-1,1):
            box(m,x+s*w*.38,y+t*d*.38,z+h*.49,.074,.074,h*.98)
    box(m,x,y,z+h-.053,w,d,.106,.025)

def cabinet(x,y,z,w,d,h,n=2,rows=1,side=False):
    box(dark,x,y,z+h/2,w,d,h,.021)
    along = d if side else w
    for j in range(rows):
        t = z+h*(j+.5)/rows
        for i in range(n):
            a = along*((i+.5)/n-.5)
            u,v = (x-w/2,y+a) if side else (x+a,y+d/2)
            box(wood[5],u,v,t,.045 if side else along/n-.02,along/n-.02 if side else .045,h/rows-.025)
            box(wood[0],u-.019*side,v+.019*(not side),t,.03 if side else along/n-.087,
                along/n-.087 if side else .03,h/rows-.1)
            ball(gold,u-.047*side,v+.047*(not side),t,.034,n=10)
    box(beam,x,y,z+h,w+.035,d+.03,.052)

def shelf(x,y,z,w,d,h,rows,side=False):
    length,depth = (d,w) if side else (w,d)
    def piece(m,a,b,c,s,t,r):
        if side:
            box(m,x-b,y+a,z+c,t,s,r,.005)
        else:
            box(m,x+a,y+b,z+c,s,t,r,.005)
    piece(beam,0,-depth*.48,h/2,length,.038,h)
    for a in (-1,0,1):
        piece(beam,a*(length/2-.028),0,h/2,.055,depth,h)
    for j in range(rows+1):
        piece(beam,0,0,h*j/rows,length,depth,.06)
        if j==rows:
            continue
        for i in (-1,1):
            a = .055
            while a<length*.5-.12:
                width = rnd(.045,.095)
                high = rnd(.55,.79)*h/rows
                piece(pick(books),i*(a+width/2),.036,j*h/rows+.03+high/2,width,depth*.79,high)
                piece(gold,i*(a+width/2),depth*.4+.036,j*h/rows+.03+high*.76,width*.81,.01,.012)
                a += width+.006

def tea(x,y,z):
    cyl(wood[1],x,y,z+.02,.267,.035)
    ball('teal',x-.057,y,z+.123,.118,.109,.092)
    cyl(gold,x-.057,y,z+.211,.067,.018)
    ball(beam,x-.057,y,z+.244,.025)
    rod('teal',(x+.008,y,z+.12),(x+.128,y,z+.2),.058,.026)
    ring(dark,x-.065,y,z+.184,.126,.131,.012,True,16)
    for a in (-1,1):
        cyl('cream',x+.173,y+a*.101,z+.087,.047,.099,.061)
        cyl('coffee',x+.173,y+a*.101,z+.138,.049,.004)

def fruit(x,y,z):
    cyl('cream',x,y,z+.034,.155,.062,.228)
    for i in range(5):
        a = i*tau/5
        ball('ginger',x+.114*cos(a),y+.114*sin(a),z+.116,.084,.084,.078,n=12)
    ball('sun',x,y,z+.221,.092,.092,.08)
    ball('pine',x,y,z+.3,.028,.014,.008,n=8)

def lantern(x,y,z,r=.23,col=lower,style='paper'):
    if style=='stone':
        for h,b,t,f in ((.18,.94,.74,.36),(.73,.4,.31,.8),(1.25,.8,.88,.23),
                        (2.14,1.15,.41,.43),(2.46,.23,.06,.33)):
            cyl(stone[0],x,y,z+h*r,r*b,f*r,t*r,8)
        cyl(glow,x,y,z+1.65*r,.49*r,.61*r,n=8)
        for i in range(4):
            a = (i+.5)*pi/2
            cyl(stone[3],x+.68*r*cos(a),y+.68*r*sin(a),z+1.65*r,.09*r,.65*r,n=6)
        point(x,y+r*.58,z+1.66*r,5,.14,col=col)
    elif style=='box':
        for h in (.16,2.7):
            box(beam,x,y,z+r*h,r*1.77,r*1.77,r*.27)
        for s in (-1,1):
            for t in (-1,1):
                box(beam,x+s*.73*r,y+t*.73*r,z+r*1.4,.034,.034,r*2.6)
        box(moon,x,y,z+r*1.4,r*1.4,r*1.4,r*2.33)
        point(x,y+r*.83,z+r*1.44,8,.17,col=col)
    else:
        ball(moon,x,y,z,r,r,r*1.21,n=24)
        for i in range(-5,6):
            ring(oak,x,y,z+i*.201*r,r*sqrt(1-(i/6)**2),r*sqrt(1-(i/6)**2),.006,n=18)
        for s in (-1,1):
            cyl(dark,x,y,z+s*r*1.18,r*.36,.062)
        point(x,y,z-r*1.36,23,.21,col=col)

def art(x,y,z,w,h,color='indigo',sun='coral'):
    box(dark,x,y,z,w,.038,h)
    box(color,x,y+.025,z,w-.06,.024,h-.06)
    ball(sun,x+.1*w,y+.049,z+.12*h,.26*w,.012,.26*w,n=24)
    for j,m in enumerate(('lilac','plum','indigo')):
        verts = [(x+w*u,y+.063+.009*j,z+h*v) for u,v in
                 ((-.434,-.44),(.434,-.44),(.434,-.03-j*.12),(.15,-.17-j*.09),
                  (-.24+.15*j,.064-j*.13),(-.434,-.067-j*.08))]
        part.add(m,verts,[tuple(reversed(range(6)))])
    for j in range(9):
        ball('cream',x+w*rnd(-.38,.38),y+.047,z+h*rnd(.16,.42),.011,n=6)

def noren(x,y,z,w,side):
    for i in (-1,1):
        t = i*w*.247
        box('indigo',x+(0 if side else t),y+(t if side else 0),z+1.74,
            .034 if side else w*.478,w*.478 if side else .034,1.05)
    if side:
        rod(beam,(x,y-w*.55,z+2.31),(x,y+w*.55,z+2.31),.039)
        a = x-.023
        chain('cream',[(a,y+t,z+1.73+v) for t,v in (
                (.32,.21),(.31,-.12),(.25,.06),(.143,.145),(-.127,.172),(-.25,.105),
                (-.29,-.036),(-.22,-.121),(-.053,-.135),(.08,-.072),(.12,.032))],.021)
        chain('cream',[(a,y+t,z+1.73+v) for t,v in
                           ((-.027,.301),(-.062,.074),(-.023,-.19),(.067,-.304))],.022)
    else:
        rod(beam,(x-w*.55,y,z+2.32),(x+w*.55,y,z+2.32),.038)
        for i in (-1,1):
            ring('tan',x+i*w*.247,y+.022,z+1.74,.172,.172,.013,True,16)

def indoor(k,x,y,z,w,d,col):
    if k.startswith('faucet'):
        box(steel,x,y-.19,z+1.25,w,.1,1.04)
        box(mirror,x,y-.125,z+1.25,w-.065,.05,.97)
        ball(moon,x,y-.08,z+1.93,.092)
        box('cream',x,y,z+.55,w,d,.14,.045)
        ball(steel,x,y+.041,z+.62,.221,.135,.034)
        chain(steel,[(x,y-.131,z+.61),(x,y-.131,z+.81),(x,y,z+.81)],.023)
    elif k.startswith(('stool','bar_stool')):
        if k.startswith('bar'):
            cyl(wood[1],x,y,z+.687,.245,.1,n=24)
            ring(beam,x,y,z+.28,.184,.184,.021,n=16)
            for i in range(4):
                a = pi*i/2+.71
                rod(beam,(x+.198*cos(a),y+.198*sin(a),z),(x+.12*cos(a),y+.12*sin(a),z+.68),.032)
        else:
            table(x,y,z,w,d,.336,wood[2])
    elif k.startswith('bucket') or k=='basket':
        r = w*.47
        h = .57 if k=='basket' else .31
        cyl(oak,x,y,z+h/2,r*.81,h,r)
        cyl(beam,x,y,z+h+.001,r*.91,.003)
        for i in (.2,.79):
            ring(beam,x,y,z+h*i,r*(.81+.19*i),r*(.81+.19*i),.014,n=20)
        if k=='basket':
            ball('cream',x-.065,y,z+h,.194,.18,.11)
            ball('blue',x+.099,y+.065,z+h,.124,.14,.09)
    elif k in ('noren','bath_slide_door'):
        side = k!='noren'
        noren(x,y,z,d if side else w,side)
        if side:
            box(mirror,x+.05,y-d*.31,z+1.14,.035,d*.36,2.28)
            for f in (-.5,-.12,.5):
                box(beam,x,y+d*f,z+1.14,.084,.066,2.28)
    elif k in ('locker','wardrobe','tea_cab','bed_side_table'):
        cabinet(x,y,z,w,d,{'locker':1.95,'wardrobe':2.1,'tea_cab':.81,'bed_side_table':.52}[k],
                3 if k=='locker' else 2,3 if k=='locker' else 1)
        if k=='tea_cab':
            tea(x,y,z+.831)
        if k=='bed_side_table':
            lantern(x,y,z+.55,.162,col,'box')
    elif k=='towel_rack':
        rod(steel,(x,y-d/2,z+1.22),(x,y+d/2,z+1.22),.027)
        for i in (-1,1):
            cyl(steel,x,y+i*d/2,z+.61,.032,1.22)
            box('cream',x,y+i*.21,z+.93,.108,.366,.63,.034)
    elif k in ('changing_mat','rug','study_rug'):
        c = {'changing_mat':'tan','rug':'plum','study_rug':'teal'}[k]
        box(c,x,y,z+.022,w,d,.041,.014)
        for s in (-1,1):
            box('lilac' if k=='rug' else 'cream',x,y+s*(d/2-.08),z+.043,w-.12,.022,.006,0)
            box('lilac' if k=='rug' else 'cream',x+s*(w/2-.07),y,z+.043,.025,d-.15,.006,0)
        if k=='rug':
            ring('lilac',x,y,z+.048,1.12,1.12,.013)
    elif k=='washer':
        box('white',x,y,z+.515,w,d,1.03,.055)
        for m,b,r in ((steel,.424,.322),(ink,.445,.27),(mirror,.454,.196)):
            rod(m,(x,y+b-.04,z+.445),(x,y+b,z+.445),r,n=32)
        box(steel,x,y+.424,z+.917,w-.08,.044,.142)
        box(ink,x+.115,y+.453,z+.917,.21,.018,.079)
        ball('white',x-.184,y+.464,z+.917,.066,.034,.066)
    elif 'shoji_door' in k:
        screen(x,y-.19*d,z+.04,d*.62,2.25,True)
        for t in (-1,1):
            box(post,x,y+t*d*.5,z+1.157,.1,.096,2.31)
    elif k in ('buffer_lamp','deck_lamp'):
        lantern(x,y,z,.219,col,'box')
    elif k=='buffer_bench':
        table(x,y,z,w,d,.424)
    elif k=='tokonoma':
        box(wood[4],x,y,z+.075,w,d,.15)
        box('olive',x-.105,y,z+1.25,.044,.837,1.81)
        box('cream',x-.066,y,z+1.25,.04,.671,1.43)
        ball('red',x-.036,y,z+1.57,.018,.19,.19)
        ball('teal',x,y+.42,z+.369,.173,.174,.23)
        cyl('teal',x,y+.42,z+.596,.071,.15)
        for i in range(5):
            tip = (x+.075,y+.42+rnd(-.28,.28),z+rnd(.89,1.26))
            rod('pine',(x,y+.42,z+.62),tip,.01)
            ball('coral',*tip,.062)
    elif k=='tea_cabinet':
        cabinet(x,y,z,w,d,.65,4)
        for j in range(3):
            box(beam,x,y,z+.72+.558*j,w,d,.06)
            for i in range(6):
                a = x-1.14+.458*i
                t = z+.75+.558*j
                m = pick(['cream','teal','clay','fog'])
                ball(m,a,y,t+.147,.141,.14,.152)
                cyl(m,a,y,t+.28,.061,.092,.079)
        for a in (-1,0,1):
            box(post,x+a*(w/2-.044),y,z+1.25,.075,d,1.27)
    elif k=='kotatsu':
        ball('red',x,y,z+.208,w/2,d/2,.246,.35,n=32)
        ball('cherry',x,y,z+.246,w*.478,d*.465,.227,.38,n=28)
        for a in (-1,1):
            box('tan',x+a*.57,y,z+.463,.021,1.07,.013)
            for i in range(8):
                ball('cream',x+(i-3.5)*.177,y+a*.81,z+.246,.026,.027,.024,n=8)
        box(beam,x,y,z+.489,1.46,1.24,.115,.034)
        tea(x-.33,y,z+.547)
        fruit(x+.297,y+.141,z+.547)
    elif k.startswith(('zabuton','study_pad')) or k in ('engawa_pad','music_pad'):
        m = {'engawa_pad':'red','music_pad':'sage'}.get(k,'indigo' if k.startswith('zabuton') else 'coral')
        ball(m,x,y,z+.083,w/2,d/2,.085,.48,n=20)
        ball('tan',x,y,z+.165,.026,.026,.01)
    elif k=='stairs':
        # 緣側在南面。每升一階，平面深度減少，最後一步踏上北側書房地板。
        n = stairs['risers']
        entry, end = stairs['entryZ'], stairs['exitZ']
        assert end == hole['z'] and entry > end
        rise, run = (U-L)/n, (entry-end)/(n-1)
        for i in range(n-1):
            front = entry-i*run
            t = front-run/2
            h = (i+1)*rise
            box(beam,x,t,z+(h-.056)/2,w,run,h-.056,.004)
            box(wood[i%4],x,t,z+h-.028,w+.018,run-.002,.056)
            box(dark,x,front,z+h-.042,w+.02,.018,.021,.003)
            if i>2 and i%2:
                box(wood[0],x+w/2,t,z+.31,.026,run-.025,.48)
                ball(gold,x+w/2+.02,t,z+.32,.024)
        # 內側平台由二樓樓板覆蓋，抽屜留在側面，外側入口淨空。
        landing = end-(y-d/2)
        box(beam,x,end-landing/2,z+(U-L-.14)/2,w,landing,U-L-.14)
        box(wood[2],x,end+.006,U-.073,w,.018,.14)
        for side in (-1,1):
            a = x+side*(w/2-.042)
            for i in range(0,n,3):
                cyl(post,a,entry-i*run,z+(i+1)*rise+.404,.03,.808)
            rod(beam,(a,entry,z+rise+.808),(a,end,U+.808),.042)
    elif k=='stair_open':
        # 保留北端出口，其餘三邊護欄沿樓板邊緣排列。
        rail(x-w/2,y+d/2,x+w/2,y+d/2,z,.86)
        rail(x+w/2,y-d/2,x+w/2,y+d/2,z,.86)
        rail(x-w/2,y-d/2,x-w/2,y+d/2,z,.86)
    elif k in ('kitchen_counter','island'):
        cabinet(x,y,z,w-.1,d-.072,.88,4)
        box('cream',x,y,z+.934,w,d,.107,.031)
        if k=='island':
            fruit(x+.655,y,z+.992)
            box(oak,x-.41,y,z+1,.69,.41,.031)
            for i in range(4):
                ball('sage',x-.58+.113*i,y,z+1.067,.043,.125,.055)
        else:
            box(steel,x-.611,y,z+.998,.781,.521,.036)
            box(ink,x-.611,y,z+1.017,.675,.423,.015)
            chain(steel,[(x-.611,y-.273,z+.99),(x-.611,y-.273,z+1.34),
                         (x-.611,y,z+1.34),(x-.611,y,z+1.27)],.027)
            box(ink,x+.522,y,z+1,.942,.554,.035)
            for a in (-1,1):
                cyl(steel,x+.522+a*.206,y,z+1.029,.161,.023)
                cyl(ink,x+.522+a*.206,y,z+1.05,.116,.021)
            cyl('clay',x+.731,y,z+1.145,.154,.178)
            ball('cream',x+.731,y,z+1.236,.164,.164,.047)
            cabinet(x,y,z+1.718,w,.43,.495,4)
    elif k=='fridge':
        for t,h in ((.325,.644),(1.247,1.178)):
            box('cream',x,y,z+t,w,d,h,.056)
            box(steel,x-.257,y+d/2,z+t,.045,.086,.333)
        for i in range(3):
            box(books[i],x+.093*i,y+d/2,z+1.64-i*.084,.09,.032,.091)
    elif k=='wind_chime':
        cyl(gold,x,y,U-.401,.009,.52)
        ball('teal',x,y,U-.71,.143,.143,.16)
        chain(gold,[(x,y,U-.72),(x+.088,y,U-1.07)],.009)
        box('coral',x+.088,y,U-1.16,.119,.02,.26)
    elif k=='watermelon':
        cyl('cream',x,y,z+.039,.263,.069,.292)
        for i in (-1,1):
            a = y+i*.097
            for m,r,t in (('pine',.212,.075),('cream',.188,.085),('cherry',.173,.091)):
                vs = [(x+r*cos(j*pi/16),a+s*t/2,z+.283-r*sin(j*pi/16))
                      for s in (-1,1) for j in range(17)]
                fs = [tuple(range(17)),tuple(reversed(range(17,34)))]
                fs.extend([(j+1,j,j+17,j+18) for j in range(16)])
                part.add(m,vs,fs)
            for j in range(4):
                ball(ink,x-.09+j*.055,a+.049,z+.213,.012,n=6)
    elif k=='cat':
        ball('ginger',x+.04,y,z+.186,.327,.232,.184)
        ball('cream',x-.078,y+.144,z+.097,.215,.088,.066)
        ball('ginger',x-.182,y+.067,z+.244,.16,.15,.154)
        for s in (-1,1):
            cyl('ginger',x-.182+.101*s,y+.063,z+.38,.071,.163,.004,6)
            ball(ink,x-.182+s*.063,y+.21,z+.246,.027,.011,.008)
        ball('cream',x-.182,y+.202,z+.197,.078,.032,.044)
        ball('clay',x-.182,y+.238,z+.213,.016)
        for i in range(3):
            ball('clay',x+.035+i*.082,y,z+.338-i*.012,.022,.093,.028)
    elif k=='genkan_lantern':
        cyl(beam,x,y,U-.41,.021,.66)
        lantern(x,y,U-1.008,.27,col)
    elif k=='shoe_rack':
        for i in range(4):
            box(beam,x,y,z+.08+i*.29,w,d,.054)
            if i<3:
                for j in range(8):
                    ball(books[i],x,y+(j-3.5)*.268,z+.185,.214,.093,.078,.66,n=10)
        for i in (-1,1):
            box(beam,x,y+i*d*.49,z+.49,w,.055,.982)
    elif k=='vinyl_shelf':
        shelf(x,y,z,w,d,1.012,2)
        box(ink,x,y,z+1.107,.85,.62,.15)
        cyl('black',x-.109,y,z+1.193,.277,.028,n=32)
        cyl('red',x-.109,y,z+1.211,.085,.009)
        rod(steel,(x+.319,y-.218,z+1.244),(x+.075,y+.094,z+1.237),.022)
        art(x,y-.212,z+1.94,.95,1.24,'teal','sun')
    elif k=='music_lamp':
        cyl(beam,x,y,z+.811,.031,1.622)
        cyl(beam,x,y,z+.04,.247,.08)
        cyl(moon,x,y,z+1.67,.29,.414,.18)
        point(x,y,z+1.425,18,col=col)
    elif k=='speaker':
        box(dark,x,y,z+.61,w,d,1.22)
        for t in (.268,.697,.989):
            rod(ink,(x,y+.21,z+t),(x,y+.244,z+t),.126,n=20)
            ball(steel,x,y+.242,z+t,.055,.019,.055)
    elif k=='instruments':
        for i in (-1,1):
            a,b = x+i*.171,y+i*.378
            if i==1:
                box('cream',a,b,z+.33,.404,.187,.417,.06)
            else:
                ball(wood[0],a,b,z+.341,.286,.108,.304)
                ball(wood[1],a,b,z+.615,.218,.103,.213)
                ball(dark,a,b+.104,z+.55,.093,.011,.093)
            box(dark,a,b,z+1.06,.097,.084,1.141)
            box(beam,a,b,z+1.65,.134,.11,.24)
            for j in range(3):
                rod(gold,(a-.104,b,z+1.57+.067*j),(a+.104,b,z+1.57+.067*j),.012)
                cyl('cream',a+.022*(j-1),b+.115,z+.906,.004,1.297,n=5)
    else:
        return False
    return True

def upstairs(k,x,y,z,w,d):
    if k=='wagasa':
        cyl(dark,x,y,z+1.218,.037,2.436)
        cyl(beam,x,y,z+.063,.213,.126)
        def parasol(i,r):
            a = i*tau/40
            return x+cos(a)*r,y+sin(a)*r,z+2.399-.277*r-.114*r*r
        for i in range(40):
            for a,b,m in ((.015,.284,'red'),(.284,.547,'cream'),(.547,.982,'cherry')):
                part.add(m,[parasol(i,a),parasol(i,b),parasol(i+1,b),parasol(i+1,a)],
                         [(0,1,2,3)])
            chain('clay',[parasol(i,r) for r in (0,.284,.547,1)],.009)
            rod(oak,(x,y,z+1.785),parasol(i,.55),.009)
        cyl(beam,x,y,z+2.413,.063,.128)
    elif k.startswith('lounger'):
        table(x,y,z,w-.12,.87,.412,oak)
        for s in (-1,1):
            a = x+s*.406
            rod(beam,(a,y-.236,z+.33),(a,y-.592,z+1.124),.032)
            rod(beam,(a,y-.415,z+.625),(a,y+.33,z+.625),.031)
            cyl(beam,a,y+.31,z+.484,.027,.29)
        for j in range(8):
            rod(oak,(x-.395,y-.282-.041*j,z+.477+.087*j),(x+.395,y-.282-.041*j,z+.477+.087*j),.042)
        ball('sage',x,y+.082,z+.468,.36,.344,.066,.5)
    elif k=='tea_table':
        table(x,y,z,w,d,.547)
        tea(x,y,z+.548)
    elif k=='tv_unit':
        cabinet(x,y,z,w,d,.485,4,side=True)
        box(ink,x,y,z+1.37,.147,2.26,1.34)
        box('indigo',x+.08,y,z+1.37,.03,2.15,1.23)
        box('white',x+.065,y+.994,z+.788,.225,.238,.573,.043)
        box(ink,x+.18,y+.994,z+.788,.044,.097,.541)
        for j in range(7):
            box(aqua,x+.072,y-.834+j*.082,z+.568,.205,.046,.099)
        point(x+.483,y,z+1.4,34,.48,(.26,.34,1),upper)
    elif k=='posters':
        art(x-.466,y,z+1.437,.807,1.32,'violet','coral')
        art(x+.466,y,z+1.437,.807,1.32,'teal','sun')
    elif k=='arcade':
        box('violet',x,y,z+.498,w,d,.982,.055)
        box('plum',x,y-.102,z+1.485,w,d-.204,1.168,.046)
        box('lilac',x,y+.301,z+.978,w+.021,.494,.152)
        box(ink,x,y+.276,z+1.428,w-.122,.101,.689)
        box('indigo',x,y+.335,z+1.428,w-.211,.034,.564)
        for j in range(4):
            for i in range(6):
                box((aqua,neon,'sun','blue')[j],x+(i-2.5)*.094,y+.357,z+1.367+j*.076,.056,.021,.046)
        box('violet',x,y+.291,z+1.957,w,.231,.293)
        box(neon,x,y+.421,z+1.957,w-.1,.048,.18)
        for j in range(4):
            box('violet',x+(j-1.5)*.147,y+.45,z+1.96,.088,.017,.091)
        cyl(steel,x-.239,y+.402,z+1.125,.017,.144)
        ball('red',x-.239,y+.402,z+1.196,.056)
        for i in range(3):
            cyl((aqua,neon,'red')[i],x+.07+i*.113,y+.397,z+1.073,.042,.043)
        point(x,y+.681,z+1.73,29,.36,(.83,.16,1),upper)
    elif k.startswith('beanbag'):
        m = 'lilac' if k.endswith('2') else 'blue'
        ball(m,x,y,z+.337,w*.51,d*.51,.354,.86,n=24)
        ball(m,x+.295,y-.126,z+.536,.304,.407,.488,n=24)
        ball('cream',x-.097,y+.05,z+.67,.203,.134,.063,.45)
        for a in (-.094,.094):
            ball(ink,x-.09+a,y+.05,z+.73,.037,n=10)
    elif k=='easel':
        for a in (-1,1):
            rod(wood[1],(x+.389*a,y+.19,z),(x+.047*a,y,z+1.651),.037)
        rod(beam,(x,y-.396,z),(x,y,z+1.436),.04)
        art(x,y+.115,z+1.02,.804,.969,'cream','red')
        box(wood[0],x,y+.116,z+.491,.866,.266,.069)
    elif k=='marumado':
        t = z+1.439
        rod(moon,(x,y-.114,t),(x,y,t),.947,n=64)
        ring(beam,x,y+.035,t,.951,.951,.064,True,64)
        ring(oak,x,y+.043,t,.875,.875,.016,True,48)
        for i in range(3):
            a = .34+i*.175
            h = sqrt(.887**2-a*a)
            cyl(beam,x+a,y+.04,t,.015,h*2)
            box(beam,x+.518,y+.05,t+(i-1)*.291,.586,.031,.028)
        point(x,y+.305,t,43,.78,col=upper)
    elif k=='low_desk':
        table(x,y,z,w,d,.456,wood[1])
        box(steel,x,y,z+.474,.681,.409,.039)
        box(ink,x,y-.182,z+.686,.685,.04,.428)
        box('teal',x,y-.152,z+.686,.633,.021,.376)
        cyl('cream',x+.59,y,z+.536,.074,.169)
    elif k=='bookshelf':
        shelf(x,y,z,w,d,2.3,5,True)
    elif k=='side_desk':
        table(x,y+.148,z,w,.79,.82,wood[1])
        table(x,y-.482,z,.551,.518,.435)
        box(beam,x,y-.729,z+.694,.528,.094,.612)
        box('cream',x,y+.083,z+.846,.465,.32,.044,angle=-.19)
        for i in range(3):
            box(books[i],x+.49,y+.21,z+.853+.066*i,.326,.398,.063,angle=.16*i)
        cyl(beam,x-.567,y+.165,z+1.083,.022,.54)
        cyl('teal',x-.567,y+.165,z+1.29,.17,.226,.091)
        point(x-.567,y+.165,z+1.153,9,col=upper)
    elif k.startswith('futon'):
        m = ['tan','blue','sage'][int(k[-1])-1]
        ball('cream',x,y,z+.111,w*.499,d/2,.115,.36,n=28)
        ball(m,x,y+.289,z+.235,w*.502,.874,.137,.41,n=32)
        ball('white',x,y-.854,z+.294,.359,.276,.106,.47,n=24)
        ball('cream',x,y-.426,z+.321,w*.507,.163,.074,.46,n=24)
        for a in (-1,1):
            ball('cream',x+.212*a,y+.97,z+.359,.019,.082,.009,n=10)
    elif k=='star_mobile':
        box(beam,x,y+.5,R+.12,3.57,.682,.079)
        for j in range(7):
            a,b = x+(j-3)*.327,y+.212*(j%3)+.287
            t = R-.47-(.546,.86,1.191,.673,1.055,.79,1.162)[j]
            r = (.108,.15,.114,.142,.222,.121,.134)[j]
            rod(gold,(a,b,R+.12),(a,b,t),.007)
            vs = [(a+sin(i*pi/5)*r*(.46 if i%2 else 1),b,t+cos(i*pi/5)*r*(.46 if i%2 else 1)) for i in range(10)]
            vs.extend([(a,b-.045,t),(a,b+.045,t)])
            part.add(glow,vs,[(i,(i+1)%10,11) for i in range(10)]+[((i+1)%10,i,10) for i in range(10)])
        point(x,y+.365,z+1.727,28,col=upper)
    elif k=='string_lights':
        for a,b in ((x-w/2,y),(x+w/2,y),(x+w/2,5.2)):
            cyl(beam,a,b,z+1.335,.041,2.67)
            ball(gold,a,b,z+2.68,.06)
        for side in (0,1):
            pts = []
            for i in range(17):
                f = i/16
                a,b = (x+w/2,y+(5.2-y)*f) if side else (x-w/2+w*f,y)
                t = z+2.591-.576*sin(pi*f)
                pts.append((a,b,t))
                if i%2:
                    cyl(dark,a,b,t-.035,.02,.072)
                    ball(glow,a,b,t-.123,.058,.058,.074,n=10)
            chain(dark,pts,.011)
    elif k=='telescope':
        for i in range(3):
            a = i*tau/3
            rod(beam,(x+.505*cos(a),y+.505*sin(a),z),(x,y,z+1.28),.046,.066)
        ball(gold,x,y,z+1.344,.132)
        def tube(f):
            return x+f,y+.128*f,z+1.45+f*.447
        for a,b,r,m in ((-.681,-.353,.074,ink),(-.36,.33,.13,oak),(.3,.604,.159,steel),
                        (.573,.67,.18,dark),(.67,.679,.148,mirror),(-.119,.083,.147,gold)):
            rod(m,tube(a),tube(b),r,n=20)
    elif k=='egg_chair':
        ring(beam,x,y,z+.061,.521,.51,.048)
        chain(beam,[(x,y-.49,z+.055),(x,y-.61,z+1.963),(x,y-.445,z+2.27),(x,y,z+2.365)],.045)
        cyl(steel,x,y,z+2.188,.02,.365)
        for j in range(11):
            a = pi*j/10
            pts = [(x+.546*cos(a)*sin(t),y-.522*sin(a)*sin(t),z+1.167+.879*cos(t))
                   for t in (pi*i/16 for i in range(17))]
            chain(oak,pts,.021)
        for j in range(1,10):
            t = j*pi/10
            chain(beam,[(x+.546*cos(a)*sin(t),y-.522*sin(a)*sin(t),z+1.167+.879*cos(t))
                        for a in (pi*i/12 for i in range(13))],.015)
        ring(beam,x,y,z+1.167,.546,.879,.036,True)
        ball('cream',x,y,z+.641,.49,.473,.194)
        ball('coral',x,y-.206,z+1.061,.361,.177,.377,.59)
    elif k=='round_table':
        cyl(beam,x,y,z+.085,.32,.121,.18)
        cyl(beam,x,y,z+.334,.104,.491)
        cyl(wood[2],x,y,z+.625,w/2,.098,n=32)
        tea(x,y,z+.676)
    else:
        return False
    return True

def furnish(exterior):
    for f,z in (('1F',L),('2F',U)):
        info = floors[f]
        for item in info['props']:
            name = item['id']
            k = name[3:]
            a,b,w,d = (item[key] for key in ('x','z','w','d'))
            x,y = a+w/2,b+d/2
            room = next(r for r in info['rooms'] if r['x']<=x<r['x']+r['w'] and r['z']<=y<r['z']+r['d'])
            col = room_cols[room['id']]
            height = G+.012 if room['mat'] in ('stone','gravel','moss') or k=='privacy_wall' else z
            if name == walk['id']:
                # 走道直接使用整片溫泉草地，僅保留範圍定位，避免第二層地表造成色差。
                marker = bpy.data.objects.new(name,None)
                guides.objects.link(marker)
                marker.empty_display_type = 'CUBE'
                marker.empty_display_size = .5
                marker.location = x,-y,height
                marker.scale = w,d,.01
                for key,value in item.items():
                    marker[key] = value
                continue
            if k.startswith(('zabuton','futon','beanbag')) or k in ('music_pad','instruments','kotatsu'):
                height += .052
            p = Part(col,name,(x,y,height),item)
            if not indoor(k,x,y,height,w,d,col) and not upstairs(k,x,y,height,w,d):
                exterior(k,x,y,height,w,d,col)
            assert p.verts,name
            p.finish()
        for spot in info['spots']+info['patrolPaths']:
            path = 'mode' in spot
            obj = bpy.data.objects.new(spot['id'],None)
            guides.objects.link(obj)
            obj.empty_display_type = 'ARROWS' if path else 'SPHERE'
            obj.empty_display_size = .14
            for key,val in spot.items():
                obj[key] = val
            x,y = (spot['x1'],spot['z1']) if path else (spot['x'],spot['z'])
            obj.location = (x,-y,(G if y>6.4 and f=='1F' else z)+.06)
            if path:
                end = bpy.data.objects.new(spot['id']+'_end',None)
                guides.objects.link(end)
                end.parent = obj
                end.location = (spot['x2']-x,y-spot['z2'],0)
                end.empty_display_size = .105
    p = Part(lower,'茶室與緣側 ・ 提燈',(7.2,4.88,U))
    for x in (4.56,6.054,8.647,12.021,18.36):
        cyl(dark,x,4.85,U-.286,.013,.49)
        lantern(x,4.85,U-.808,.229,lower)
    p.finish()

def spray(x,y,z,scale=1):
    for j in range(9):
        a = j*tau/9
        r = rnd(.063,.171)*scale
        h = rnd(.119,.371)*scale
        u,v = r*cos(a),r*sin(a)
        t = .02*scale
        part.add(pick(['pine','olive','leaf','lime']),[(x,y,z),(x+u*.36+t,y+v*.36,z+h*.68),
            (x+u,y+v,z+h),(x+u*.36-t,y+v*.36,z+h*.68),(x+.31*u,y+.31*v+t,z+h*.46)],
            [(0,1,4),(1,2,4),(2,3,4),(3,0,4),(3,2,1,0)])

def bamboo(x,y,z,h):
    for j in range(5):
        a,b,c = x+rnd(-.185,.185),y+rnd(-.192,.192),h*rnd(.67,1.09)
        u,v = rnd(-.188,.188),rnd(-.182,.182)
        def at(f):
            return a+f*u,b+f*v,z+c*f
        rod(pick(['olive','leaf','pine']),at(0),at(1),.036,.024,8)
        for k in range(1,7):
            f = k/7
            rod('lime',at(f),at(f+.011),.036,n=8)
            if k<3:
                continue
            t = rnd(0,tau)
            start = Vector(at(f))
            end = start+Vector((.216*cos(t),.216*sin(t),.245))
            rod('pine',start,end,.012,.006,n=5)
            for l in range(5):
                r = t+(l-2)*.7
                origin = start.lerp(end,rnd(.52,1))
                tip = origin+Vector((.269*cos(r),.269*sin(r),rnd(-.14,.19)))
                mid = origin.lerp(tip,.46)+Vector((0,0,.065))
                side = Vector((.041*sin(r),-.041*cos(r),.002))
                part.add(pick(['leaf','olive','lime','pine']),[origin,mid+side,tip,mid-side],
                         [(0,1,2),(2,3,0)])

def tree(x,y,z,s=1,bonsai=False):
    def pt(a,b,c):
        return Vector((x+s*a,y+s*b,z+s*c))
    roots = [pt(0,0,0),pt(.06,.022,.621),pt(-.073,.067,1.075),pt(.148,.142,1.529),pt(.123,.112,1.987)]
    for i in range(4):
        rod(dark,roots[i],roots[i+1],s*(.109-i*.022),s*(.087-i*.022),9)
    for j in range(24):
        a = j*2.39996
        r = sqrt((j+.4)/24)*1.065
        h = 2.28-.75*r*r+rnd(-.132,.148)
        tip = pt(r*cos(a),r*sin(a),h)
        start = roots[3 if r<.62 else 2 if r<.88 else 1]
        mid = start.lerp(tip,.56)+Vector((0,0,s*rnd(-.191,.061)))
        rod(dark,start,mid,.046*s,.028*s,7)
        rod(beam,mid,tip,.028*s,.011*s,7)
        family = ['leaf','olive','pine'] if bonsai else (
                 ['wine','maple','red'] if h<1.68 else ['red','flame','maple','cherry'])
        for i in range(6):
            center = tip+Vector((rnd(-.199,.199),rnd(-.18,.18),rnd(-.071,.111)))*s
            ball(pick(family),*center,.248*s,.21*s,.149*s,n=8,rock=True)
            for _ in range(13 if not bonsai else 2):
                b = rnd(0,tau)
                leaf = center+Vector((.251*cos(b),.213*sin(b),rnd(-.11,.171)))*s
                size = rnd(.042,.094)*s
                vs = [leaf+Vector((0,0,.042*s))]
                for t in range(8):
                    v = b+tau*t/8
                    q = size*(.36 if t%2 else 1)
                    vs.append(leaf+Vector((q*cos(v),q*sin(v),rnd(-.041,.039)*s)))
                part.add(pick(family+(['honey'] if not bonsai and h>1.93 else [])),vs,
                         [(0,t+1,1+(t+1)%8) for t in range(8)])

def bamboo_wall(x,y,z,d,side=False,short=False,join_start=False):
    h = .394 if short else 1.21
    n = round(d/.095)
    for j in range(n):
        a = d*((j+.5)/n-.5)
        cyl(pick([oak,'tan',wood[3]]),x+(0 if side else a),y+(a if side else 0),z+h/2,.049,h+rnd(0,.043),n=8)
    for j in (.18,.78):
        box(beam,x+.038*side,y-.038*(not side),z+h*j,.084 if side else d,d if side else .084,.061)
    n = round(d/1.06)
    for i in range(int(join_start),n+1):
        a = d*(i/n-.5)
        u,v = x+(0 if side else a),y+(a if side else 0)
        cyl(oak,u,v,z+h*.544,.069,h*1.09,n=10)
        for j in (.18,.78):
            cyl(dark,u,v,z+h*j,.076,.044,n=9)

def spring_shading():
    # 依池面正規化座標調深岸邊色彩，保留原本的細波法線。
    tree = palette[spring].node_tree
    nodes,link = tree.nodes,tree.links.new
    distance = nodes.new('ShaderNodeVectorMath')
    distance.location = (-940,610)
    distance.operation = 'DISTANCE'
    distance.inputs[1].default_value = (.5,.5,1)
    link(nodes.get('Texture Coordinate').outputs['Generated'],distance.inputs[0])
    tint = nodes.new('ShaderNodeValToRGB')
    tint.location = (-695,610)
    for e,t,c in zip(tint.color_ramp.elements,(.12,.49),('84E2D4','286D73')):
        e.position,e.color = t,(*rgb(c),1)
    link(distance.outputs['Value'],tint.inputs[0])
    mix = nodes.new('ShaderNodeMixRGB')
    mix.location = (-235,410)
    mix.inputs[0].default_value = .57
    surface = nodes.get('Principled BSDF').inputs['Base Color']
    link(surface.links[0].from_socket,mix.inputs[1])
    link(tint.outputs[0],mix.inputs[2])
    link(mix.outputs[0],surface)

def steam(col,z):
    # 用立體雜訊與球形衰減生成薄霧，僅在 Blender 渲染時顯示。
    mat = bpy.data.materials.new('湯煙')
    if not mat.node_tree:
        mat.use_nodes = True
    nodes,link = mat.node_tree.nodes,mat.node_tree.links.new
    nodes.clear()
    def node(kind,x,y):
        n = nodes.new('ShaderNode'+kind)
        n.location = x,y
        return n
    coords = node('TexCoord',-1100,0).outputs['Generated']
    noise = node('TexNoise',-880,260)
    noise.inputs['Scale'].default_value = 4.3
    noise.inputs['Detail'].default_value = 3
    link(coords,noise.inputs['Vector'])
    distance = node('VectorMath',-880,-140)
    distance.operation = 'DISTANCE'
    distance.inputs[1].default_value = (.5,.5,.14)
    link(coords,distance.inputs[0])
    def falloff(src,a,b,y):
        ramp = node('MapRange',-650,y)
        ramp.inputs['From Min'].default_value = a
        ramp.inputs['From Max'].default_value = b
        link(src,ramp.inputs[0])
        return ramp.outputs[0]
    density = node('Math',-400,0)
    density.operation = 'MULTIPLY'
    link(falloff(noise.outputs[0],.38,.65,260),density.inputs[0])
    link(falloff(distance.outputs['Value'],.49,.08,-100),density.inputs[1])
    scatter = node('VolumeScatter',-190,0)
    scatter.inputs['Color'].default_value = (.95,1,1,1)
    link(density.outputs[0],scatter.inputs['Density'])
    link(scatter.outputs[0],node('OutputMaterial',40,0).inputs['Volume'])
    volumes = []
    for name,x,y,w,d,h in (('湯口',1.58,8.36,1.74,2,1.84),('池南',2.32,11.1,2,2.23,1.45)):
        p = Part(col,name+' ・ 湯煙',(x,y,z))
        # 霧體底面沉入水面，避免兩者共面時在斜視角出現矩形暗斑。
        box(spring,x,y,z+h/2-.04,w,d,h,0)
        obj = p.finish()
        obj.data.materials[0] = mat
        obj.display_type = 'WIRE'
        volumes.append(obj)
    return volumes

def pool_rock(k,x,y,z,w,d):
    # 保留兩處可坐的平石，對角用高石收邊，走道側的石塊往水面伸展。
    key = k.removeprefix('onsen_rock_')
    dx,dy,width,depth,rise = {
        'n1':(-.06, .02,1.24,1.24,1.33),
        'n3':( .00,-.02,1.15,1.08, .78),
        'e2':(-.04, .00,1.07,1.04, .76),
        'e4':(-.11, .03,1.24,1.16,1.21),
        'e6':( .06,-.03,1.04,1.08, .79),
        's1':( .00,-.05,1.25,1.31,1.43),
        's3':( .01, .01,1.12,1.06, .81),
        'w2':( .11, .01,1.32,1.18,1.48),
        'w5':( .06,-.03,1.25,1.17,1.23),
    }.get(key,(0,0,1,1,1))
    mat = pick(wet_stone)
    h = rnd(.22,.35)*rise
    ball(mat,x+dx,y+dy,z+.15,w*.56*width,d*.59*depth,h,.56 if rise<1 else .83,n=10,rock=True)

def pool_ripples(z):
    # 只在落水點、漂盤和冒泡處留下斷續的反光。
    spout,tray = props['1f_bamboo_spout'],props['1f_floating_tray']
    x = spout['x']+spout['w']/2+spout_tip[0]+stream_offset[0]
    y = spout['z']+spout['d']/2+spout_tip[1]+stream_offset[1]
    for a,b,radii in ((x,y,(.088,.172,.31,.49)),
                      (tray['x']+tray['w']/2,tray['z']+tray['d']/2,(.414,.52)),
                      (1.58,11.26,(.115,.21))):
        for i,r in enumerate(radii):
            for start,span in ((.18,2.17),(3.1,1.69)):
                phase = start+i*.85+b
                chain('ripple',[(a+r*cos(t),b+r*sin(t),z+.002)
                                for t in (phase+span*j/14 for j in range(15))],.008-i*.0015,5)
    for j in range(18):
        a,b = (x,y) if j<14 else (1.58,11.26)
        ball('ripple',a+rnd(-.104,.104),b+rnd(-.09,.09),z,rnd(.011,.035),n=7)
    # 少量紅葉呼應白牆另一側的楓樹。
    for a,b,r in ((3.07,8.69,.069),(2.89,8.82,.046),(2.71,10.97,.082),
                  (2.86,11.17,.053),(1.23,10.03,.061)):
        t = a*b
        vs = [(a,b,z+.014)]
        for u,v in ((0,-.18),(.68,-.41),(.34,0),(.94,.38),(.25,.29),
                    (0,1.15),(-.25,.29),(-.94,.38),(-.34,0),(-.68,-.41)):
            vs.append((a+r*(u*cos(t)-v*sin(t)),b+r*(u*sin(t)+v*cos(t)),z+.004))
        part.add('flame' if r>.06 else 'honey',vs,[(0,i+1,(i+1)%10+1) for i in range(10)])
        rod(beam,(a,b,z+.009),(a+.73*r*sin(t),b-.73*r*cos(t),z+.009),.003,n=5)

def garden_props(k,x,y,z,w,d,col):
    if k=='fence_w':
        start = y-d/2
        bamboo_wall(x,(start+center_depth)/2,z,center_depth-start,True)
        with local_random(k):
            bamboo_wall(x,(center_depth+D)/2,z,D-center_depth,True,short=True,join_start=True)
    elif k=='fence_e':
        with local_random(k):
            bamboo_wall(x,y,z,d,True,True)
    elif k=='fence_s':
        bamboo_wall(x,y,z,w,False,True)
    elif k in ('privacy_wall','east_low_wall'):
        h = elev['onsenPrivacyWallHeight'] if k=='privacy_wall' else .748
        box(wall,x,y,z+h/2,w,d,h)
        # 牆腳略凸出端面，避免溫泉側的石材與漆喰共面。
        box(stone[0],x,y,z+.059,w+.064,d+(.036 if k=='privacy_wall' else 0),.112)
        box(tile[3],x,y,z+h,w+.076,d+.05,.064)
        n = round(d/.17)
        for i in range(n):
            a = y-d/2+i*d/n
            rod(tile[i%3],(x,a,z+h+.035),(x,a+d/n-.004,z+h+.035),.105,n=10)
    elif k.startswith('onsen_step') or k=='kutsunugi':
        ball(pick(stone),x,y,z+.056,w*.5,d*.5,.104,.54,n=12,rock=True)
    elif k in ('onsen_rock_w5','onsen_rock_w6','onsen_rock_w7','onsen_rock_e5','onsen_rock_e6'):
        with local_random(k):
            pool_rock(k,x,y,z,w,d)
    elif k.startswith('onsen_rock'):
        pool_rock(k,x,y,z,w,d)
    elif k=='onsen_pool':
        # 水面與平面圖共用池岸座標，東側留出沿牆走道。
        points = props['1f_onsen_pool']['polygon']
        n = len(points)
        verts = [(a,b,t) for t in (z,z+water_level) for a,b in points]
        faces = [tuple(reversed(range(n))),tuple(range(n,2*n))]
        for i in range(n):
            j = (i+1)%n
            faces.append((i,j,j+n,i+n))
        part.add(spring,verts,faces)
        pool_ripples(z+water_level)
    elif k=='bamboo_spout':
        cyl(oak,x,y,z+.441,.09,.881)
        for h in (.55,.6,.8,.84):
            cyl(dark,x,y,z+h,.098,.022)
        tip = Vector((x,y,z))+Vector(spout_tip)
        start = (x-.089,y-.121,z+.89)
        rod(oak,start,tip,.082)
        for t in (.1,.14,.53,.91):
            rod(beam if t<.2 else wood[2],Vector(start).lerp(tip,t),
                Vector(start).lerp(tip,t+.022),.087)
        rod('coffee',tip,tip+Vector((.006,.009,-.001)),.061)
        dx,dy = stream_offset
        chain('ripple',[(tip.x+dx*t,tip.y+dy*t,tip.z-.05*t-(spout_tip[2]-water_level-.04)*t*t)
                        for t in (i/14 for i in range(15))],.039)
    elif k=='floating_tray':
        cyl(beam,x,y,z+.264,.368,.094,n=32)
        ring(oak,x,y,z+.321,.36,.36,.026)
        tea(x,y,z+.311)
    elif k in ('onsen_lantern','yard_lantern'):
        lantern(x,y,z,.381,col,'stone')
    elif k=='maple':
        ball(moss,x,y,z+.048,.902,.694,.116,n=14,rock=True)
        tree(x-.084,y,z+.056,.733)
        for j in range(22):
            a,b = x+rnd(-.891,1.363),y+rnd(-.757,1.553)
            ball(pick(['red','flame','honey']),a,b,z+.021,.044,.033,.012,n=7)
    elif k=='laundry':
        for a in (x-w/2,x+w/2):
            cyl('olive',a,y,z+.736,.041,1.47)
            cyl(stone[3],a,y,z+.064,.122,.134)
        rod(oak,(x-w*.571,y,z+1.341),(x+w*.571,y,z+1.341),.032)
        for i in range(3):
            a = x-.432+i*.434
            box(('cream','fog','white')[i],a,y,z+1.033,.32,.083,.71,.037)
            box('blue',a,y+.044,z+.777,.32,.009,.034)
            for s in (-1,1):
                box(beam,a+.106*s,y,z+1.396,.036,.109,.114)
    elif k=='moss_island':
        ball(moss,x,y,z+.041,w*.57,d*.58,.131,n=15,rock=True)
        ball(stone[3],x-.092,y,z+.221,.324,.261,.441,n=9,rock=True)
        ball(stone[0],x+.254,y+.071,z+.131,.233,.292,.266,n=9,rock=True)
        spray(x-.357,y+.107,z+.138,1.51)
        for j in range(4):
            ring(stone[2],x,y,z+.002,.978+j*.109,.819+j*.103,.013,n=36)
    elif k=='koi_pond':
        ball(pond,x,y,z+.026,w*.5,d*.5,.069,n=52)
        for i in range(29):
            t = tau*i/29
            a,b = x+w*.49*cos(t),y+d*.486*sin(t)
            if b<8.93:
                continue
            ball(pick([*stone,moss]),a,b,z+.056,rnd(.176,.33),rnd(.167,.271),rnd(.118,.261),n=9,rock=True)
            if i%4==0:
                spray(a,b,z+.098,1.42)
        for j,(a,b) in enumerate(((-.88,-.362),(-.5,.516),(.352,.166),(.894,-.473),(.135,-.535))):
            t = j*1.138
            u,v = x+a,y+b
            for i in range(5):
                off = i*.065
                ball('cherry' if i%3==j%2 else 'cream',u+off*cos(t),v+off*sin(t),z+.09,.079-i*.01,.068-i*.008,.03,n=8)
            for s in (-1,1):
                ball('coral',u+.32*cos(t+s*.119),v+.32*sin(t+s*.119),z+.09,.048,.039,.021,n=7)
            if j%2:
                ring(water,u,v,z+.096,.208,.166,.009,n=18)
        for i in range(8):
            a,b = x+.88+rnd(-.19,.283),y+.599+rnd(-.177,.209)
            cyl('leaf',a,b,z+.096,.123,.013,n=10)
    elif k=='bridge':
        def arch(f):
            return z+.172+.286*sin(f*pi)
        for i in range(15):
            f = (i+.5)/15
            box(wood[i%5],x+(f-.5)*w,y,arch(f),w/15-.004,d,.105)
        for s in (-1,1):
            b = y+s*(d/2-.014)
            for t in (-.041,.243,.477):
                chain(beam,[(x+(i/16-.5)*w,b,arch(i/16)+t) for i in range(17)],.039 if t>0 else .084)
            for j in range(6):
                a = x+(j/5-.5)*w
                box(post,a,b,arch(j/5)+.221,.086,.087,.644)
                ball(gold,a,b,arch(j/5)+.547,.057,n=9)
    elif k in ('fish_deck','side_deck'):
        courses(wood,x-w/2,y-d/2,z+.314,w,d,.101,.162)
        for s in (-1,1):
            box(beam,x,y+s*(d/2-.114),z+.203,w,.095,.152)
            for t in (-1,1):
                box(post,x+t*(w/2-.142),y+s*(d/2-.114),z+.105,.138,.133,.21)
    elif k=='path_stones':
        for i in range(6):
            ball(pick(stone[1:5]),x+.182*cos(i*3.03),y+(i-2.5)*d/6,z+.025,.541,.267,.075,.56,n=12,rock=True)
    elif k=='side_bonsai':
        cyl('teal',x,y,z+.138,.233,.273,.362)
        cyl(dark,x,y,z+.28,.335,.012)
        tree(x,y,z+.294,.397,True)
    elif k=='side_bamboo':
        bamboo_wall(W-.099,y,z,d,True)
        for i in range(4):
            bamboo(x-.144,y+(i-1.5)*.888,z,1.627+.51*cos(i*1.69))
    elif k=='bamboo_planter':
        box(beam,x,y,z+.232,w,d,.467,.032)
        box(dark,x,y,z+.471,w-.039,d-.047,.027)
        for j in range(3):
            bamboo(x,y+(j-1)*.744,z+.481,1.59)
    else:
        raise ValueError(k)

def landscape():
    p = Part(garden,'飛石、下草與砂紋',(8,9,G))
    for i in range(6):
        x = 5.613+i*.54
        y = 9.891+.59*sin(i*.491)
        ball(stone[2],x,y,G+.03,.253,.187,.053,.6,n=10,rock=True)
    for i in range(8):
        x,y = 5.705+i*.127,10.78
        chain(stone[2],[(x+3.77*j/29,y+.185*sin(j*.226+i*.043)+.061*i,G+.011)
                        for j in range(30)],.009,5)
    for j in range(9):
        chain(stone[2],[(9.85+.38*j+.07*sin(t*.56),6.59+t*.068,G+.016)
                        for t in range(16)],.012,5)
    # 由橋下引出淺溪，接上平面圖中的橢圓魚池。
    ball(pond,11.36,8.456,G+.027,.985,.855,.057,n=32)
    for j in range(11):
        a = pi*(.59+j/8)
        x,y = 11.36+1.014*cos(a),8.456+.854*sin(a)
        if y>8.597 or 7.65<y<8.48:
            continue
        ball(pick(stone),x,y,G+.067,.21,.17,.134,n=9,rock=True)
    for i in range(55):
        x = pick((rnd(.234,4.938),rnd(16.427,19.82)))
        y = rnd(5.718,9.974)
        if 1<x<4.45 and y>7 or 17.1<x<19.6 and 6.85<y<9.18:
            continue
        if x < onsen_edge:
            # 把原本穿過踏石的草叢移到籬下與池岸，留出入口和走道。
            if y < 7:
                x = .36 if x<1.7 else min(x,3.48)
                y = max(y,6.12) if x<1 else 5.69
            else:
                x = .285 if x<1 else 3.89
        spray(x,y,G+.016,rnd(.61,1.284))
        ball(moss,x,y,G+.021,.274,.21,.073,n=8,rock=True)
    for i in range(4):
        x,y = 6.04+i*.659,11.34
        box(wall,x,y,G+.249,.66,.176,.488)
        for j in range(4):
            rod(tile[1],(x-.33+j*.165,y,G+.512),(x-.168+j*.165,y,G+.512),.112,n=10)
    p.finish()

def moss_bank(x,y,z,w,d,h):
    ball(moss,x,y,z,w,d,h,.88,n=12,rock=True)
    for i in range(9):
        t = i*tau/9
        a,b = x+w*.73*cos(t),y+d*.73*sin(t)
        size = rnd(.07,.154)
        ball(pick(['leaf','olive',moss]),a,b,z+h*.46,size,size*.91,size*.76,n=9,rock=True)
        if i%3==0:
            # 下草長在外緣，避免草尖穿出靠水一側的景石。
            if y>12.5:
                b = max(b,13.09)
            elif 3.5<x<4 and y>7:
                a = max(a,3.97)
            spray(a,b,z+h*.59,rnd(.65,1.26))

def pool_edge():
    col = room_cols['1f_onsen_yard']
    z = G+.012
    p = Part(col,'湯前 ・ 沓脫石與飛石',(4.48,8.9,z))
    x = walk['x']+walk['w']/2
    box(stone[1],x,5.63,z+.077,.94,.43,.158,.032)
    for i in range(11):
        a,b = x+.105*sin(i*1.23),6.15+i*.567
        ball(pick(stone[1:5]),a,b,z+.006,rnd(.236,.297),rnd(.19,.225),.048,.73,n=12,rock=True)
    p.finish()

    p = Part(col,'湯口 ・ 若竹與苔庭',(.53,7,z))
    bamboo(.45,6.81,z,1.93)
    bamboo(.41,7.62,z,1.52)
    for a,b,w,d,h in ((.49,6.77,.31,.62,.24),(.49,7.97,.29,.47,.21),
                      (2.32,5.73,.49,.22,.14),(.43,9.75,.23,.42,.19)):
        moss_bank(a,b,z,w,d,h)
    p.finish()

    p = Part(col,'溫泉側 ・ 池畔草地',(2.6,12.6,z))
    for a,b,w,d,h in ((.57,11.98,.36,.64,.28),(.78,12.91,.57,.49,.31),
                      (1.41,13.12,.53,.31,.18),(2.43,13.15,.59,.26,.12),
                      (3.59,12.68,.54,.51,.29),(3.96,13.14,.44,.31,.21),
                      (4.74,13.29,.26,.18,.15),(3.87,11.16,.22,.44,.14),
                      (3.81,9.87,.24,.43,.21),(3.75,7.61,.28,.53,.23)):
        moss_bank(a,b,z,w,d,h)
    for a,b,w,h in ((.77,12.56,.32,.49),(1.76,12.99,.24,.16),
                    (3.28,12.91,.28,.25),(3.74,12.1,.29,.32),
                    (3.87,10.81,.18,.15),(3.72,7.25,.24,.19)):
        ball(pick(wet_stone),a,b,z+.042,w,w*.76,h,n=10,rock=True)
    for i in range(60):
        a,b = rnd(.39,4.1),rnd(13.08,13.49)
        ball(pick(stone),a,b,z+.01,rnd(.026,.084),rnd(.029,.064),.033,n=8,rock=True)
    p.finish()

    p = Part(col,'池畔 ・ 石燈籠旁的矮松',(3.62,13.04,z))
    tree(3.62,13.04,z,.48,True)
    p.finish()

    p = Part(col,'池畔 ・ 白花杜鵑',(.83,13,z))
    for x,y,h in ((.66,12.99,.36),(1.09,13.08,.23),(3.85,7.66,.23),(2.47,5.74,.16)):
        for i in range(14):
            t = i*2.4
            r = h*sqrt(i/14)
            a,b,c = x+r*cos(t),y+r*sin(t),z+h*1.71-r
            ball(pick(['leaf','pine','olive']),a,b,c,.14,.12,.11,n=8,rock=True)
            if i%3:
                for j in range(5):
                    u = t+j*tau/5
                    ball('cream',a+.034*cos(u),b+.034*sin(u),c+.111,.032,.03,.024,n=7)
                ball('sun',a,b,c+.123,.019,n=7)
    p.finish()

furnish(garden_props)
landscape()
with local_random('pool-edge'):
    pool_edge()
spring_shading()
mist = steam(room_cols['1f_onsen_yard'],G+.012+water_level)

main_camera = setup()
floor_camera = camera('壹階 ・ 庭園與室內',(10.1,-6.74,1.58),(.081,-1,1.31),23.4)
loft_camera = camera('貳階 ・ 露台與室內',(10.1,-2.65,U+1.02),(.207,-1,1.03),22.39)

onsen_camera = camera('露天溫泉 ・ 池畔',(2.6,-9.62,.42),(.19,-1,1.32),9.5)
stair_camera = camera('箱階段 ・ 從緣側上樓',(9.8,-3.15,1.95),(.32,-1,.68),6.85)

def export():
    # GLB 保留公尺制、物件名稱、自訂屬性與定位點。雜訊節點僅存在於原檔。
    if not props.keys() <= {ob.name for ob in scene.objects if ob.type=='MESH' or ob.name==walk['id']}:
        raise ValueError('道具有遺漏')
    bpy.ops.wm.save_as_mainfile(filepath=str(out/'pet-house.blend'),compress=True)
    guides.hide_viewport = False
    bpy.context.view_layer.update()
    for ob in scene.objects:
        ob.select_set(ob.type in ('MESH','EMPTY') and ob.name!='無縫背景' and ob not in mist)
    removed = []
    for m in palette.values():
        tree = m.node_tree
        for name in ('Base Color','Normal'):
            socket = tree.nodes.get('Principled BSDF').inputs[name]
            for link in list(socket.links):
                removed.append((tree,link.from_socket,socket))
                tree.links.remove(link)
    try:
        bpy.ops.export_scene.gltf(filepath=str(out/'pet-house.glb'),export_format='GLB',
            use_selection=True,export_extras=True,export_yup=True,export_cameras=False,
            export_lights=False,export_animations=False)
    finally:
        for tree,a,b in removed:
            tree.links.new(a,b)
        guides.hide_viewport = True
        bpy.ops.object.select_all(action='DESELECT')

if not args.draft:
    export()
gpu()
render('pet-house')
roofs.hide_render = True
upper.hide_render = True
scene.camera = onsen_camera
scene.render.resolution_x = min(args.width,1600)
scene.render.resolution_y = round(scene.render.resolution_x*.93)
render('pet-house-onsen')
scene.camera = stair_camera
render('pet-house-stairs')
scene.render.resolution_x = args.width
scene.camera = floor_camera
scene.render.resolution_y = round(args.width*.67)
render('pet-house-1f')
upper.hide_render = False
base.hide_render = lower.hide_render = garden.hide_render = True
# 二樓單層預覽只顯示洞口下方的梯段，避免下層梯腳從前緣突出。
# 此時原檔與 GLB 已輸出，僅裁切本次預覽用的複本。
import bmesh
flight = bpy.data.objects['1f_stairs'].copy()
flight.data = flight.data.copy()
scene.collection.objects.link(flight)
bm = bmesh.new()
bm.from_mesh(flight.data)
bmesh.ops.bisect_plane(bm, geom=list(bm.verts)+list(bm.edges)+list(bm.faces),
                       plane_co=(0,-hole['z']-hole['d']-flight.location.y,0),
                       plane_no=(0,1,0),clear_inner=True)
bm.to_mesh(flight.data)
bm.free()
scene.camera = loft_camera
scene.render.resolution_y = round(args.width*.423)
render('pet-house-2f')
