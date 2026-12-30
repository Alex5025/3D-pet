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
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools/pet-house'))
import koi
import arcade
import bamboo_stream
import bar_stool
import consoles
import garden_walk
import house_assets_a
import house_assets_b
import inlet_plants
import junctions_b
import koi_leaves
import laptop_display
import milk_fridge
import onsen_maple
import parasol
import pet_house_asset_sync
import poster_prints
import pot_meals
import sand_patterns
import screen_atlas
import side_bonsai
import spring_shrubs
import stone_lantern
import study_desk
import turntable
import towel_rack
import tv_display
import washer
import water_surfaces
import wind_chime
import yard_plants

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
scene.render.fps = 24
scene.frame_end = koi.PERIOD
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
upper_floor_thickness = .14
ceiling = U - upper_floor_thickness
back_wall_face = .07
floors = PLAN['floors']
props = {p['id']:p for f in floors.values() for p in f['props']}
hole = props['2f_stair_open']
stairs = props['1f_stairs']
walk = props['1f_onsen_walk']
water_level = .236  # 相對於溫泉草地
tray_deck = water_level+.075  # 浮盆中央承放漆盤的平面，比外緣低 36 mm
laundry_bar = 1.341  # 晾衣竹竿的中心高度
koi_creek = (11.36,8.456,.985,.855)  # 橋下淺溪的中心與兩軸半徑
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
pond = material('碧潭','379490',.18,.2,grain=(3,4,7))
palette[pond].diffuse_color[3] = .19
palette[pond].node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value = palette[pond].diffuse_color[3]
palette[pond].surface_render_method = 'BLENDED'
pond_bed = material('潭底','174E52',.65,grain=(3,4,7))
gold = material('真鍮','E0A551',.27,.55)
glaze = material('青釉','23716E',.29)
brew = material('焙茶','99601F',.17)
steel = material('錫','BEC7CB',.26,.66)
basin_glaze = material('洗手槽釉面','B7CACF',.42)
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
def box(m,x,y,z,w,d,h,b=.009,angle=0,*,opening=None):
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
    if opening is None:
        faces.extend([tuple(reversed(range(n))),tuple(range(len(verts)-n,len(verts)))])
    else:
        # 將同一開口向下延伸，穿過檯面與木框，在櫃體內封底。
        cx,cy,sw,sd,floor = opening
        assert n==8 and not angle and floor<z+e
        u,v,q = sw/2,sd/2,.028
        hole = [(-u+q,-v),(u-q,-v),(u,-v+q),(u,v-q),(u-q,v),(-u+q,v),(-u,v-q),(-u,-v+q)]
        top = len(verts)-n
        upper,lower = top+n,top+2*n
        for level in (z+e,max(z-e,floor)):
            verts.extend((cx+s,cy+t,level) for s,t in hole)
        for i in range(n):
            j = (i+1)%n
            faces.append((top+i,top+j,upper+j,upper+i))
            faces.append((upper+i,upper+j,lower+j,lower+i))
            if floor<=z-e:
                faces.append((j,i,lower+i,lower+j))
        if floor>z-e:
            faces.extend([tuple(reversed(range(n))),tuple(range(lower,lower+n))])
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

def rail(*args, **kwargs):
    junctions_b.rail(box,post,dark,beam,*args,**kwargs)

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
    half, gap = .096, .005
    def stone_edge(x,y,u,v,*,start_trim=0,end_trim=0):
        length = math.hypot(u-x,v-y)
        k = round(length/.46)
        # 端部延伸或收短半塊石寬。保留中段錯縫及每條邊的原始配色順序。
        for row in range(2):
            for i in range(k+row):
                a = (i-row*.5)/k if i else start_trim/length
                b = (i+1-row*.5)/k if i+1<k+row else 1-end_trim/length
                assert (b-a)*length > gap
                box(pick(stone),x+(u-x)*(a+b)/2,y+(v-y)*(a+b)/2,G*(row+.5)/2,
                    abs(u-x)*(b-a)-gap if u!=x else 2*half,
                    abs(v-y)*(b-a)-gap if v!=y else 2*half,G/2-.004,.018)
    # 外角橫向通長，玄關凹角改由縱向收頭。
    stone_edge(0,0,W,0,start_trim=-half,end_trim=-half)
    stone_edge(0,0,0,center_depth,start_trim=half,end_trim=half)
    stone_edge(0,center_depth,S,center_depth,start_trim=-half,end_trim=-half)
    stone_edge(S,center_depth,S,E,start_trim=half,end_trim=-half)
    stone_edge(S,E,W,E,start_trim=half,end_trim=-half)
    stone_edge(W,E,W,0,start_trim=half,end_trim=half)
    p.finish()
    # 在溫泉側另接一段台座，保留原有庭園和分隔牆。
    with local_random('onsen-base'):
        mid = (center_depth+D)/2
        p = Part(base,'溫泉延伸台座',(onsen_edge/2,mid,0))
        box(stone[3],onsen_edge/2,mid,G/2,onsen_edge,D-center_depth,G,.02)
        stone_edge(0,center_depth,0,D,start_trim=half,end_trim=half)
        stone_edge(0,D,onsen_edge,D,start_trim=-half,end_trim=-half)
        # 側邊末塊止於正面切石的外緣，兩排石面不重疊。
        stone_edge(onsen_edge,D,onsen_edge,center_depth,start_trim=half,end_trim=half-gap/2)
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
                    courses(wood,X,Y,z,A,B,upper_floor_thickness,.19)
            else:
                courses(wood,x,y,z,w,d,upper_floor_thickness if z==U else .08,.19)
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

# 各段實牆終點也是拉門第一根門柱的中心，兩處共用定位。
partition_ends = {
    L:{0:1.04,1.9:1.96,3.9:1.04,5.2:3.48,9.2:1.6,13.8:1.85,16.8:1.65,W:1.35},
    U:{3.9:4.1,8.1:2,13.3:2.45,16.8:1.6},
}

def timber():
    for col,z,h,a,b,edges in (
        (lower,L,U-L,0,W,[0,1.9,3.9,5.2,9.2,10.4,13.8,16.8,W]),
        (upper,U,R-U,3.9,16.8,[3.9,8.1,13.3,16.8])):
        p = Part(col,'軸組 ・ '+('下' if z==L else '上'),(a,0,z))
        # 牆柱止於樓板底，保留原來的門洞與拉門軌道高度。
        height = ceiling-z if z==L else h
        if z==L:
            # 白牆分段接到後柱兩側，露台伸出樓板的部分也能看清每根柱頭。
            for left,right in zip(edges,edges[1:]):
                box(wall,(left+right)/2,0,z+height/2,right-left-.14,2*back_wall_face,height)
        else:
            box(wall,(a+b)/2,0,z+height/2,b-a,2*back_wall_face,height)
        for k in (z+.09,z+height-.09,z+h-.6):
            box(beam,(a+b)/2,.082,k,b-a,.105,.12)
        for x in edges:
            for y in (0,5.33):
                if z==L and y and x in (1.9,10.4):
                    continue
                # 臨庭柱接到下層柱帽底部，留出兩層柱帽及承重樑的高度。
                post_h = h-.372-.065/2 if z==L and y else height
                box(post,x,y,z+post_h/2,.14,.15,post_h)
            if z==L and x==10.4:
                continue
            top = ceiling if z==L else z+h-.07
            bottom = z+h-.25
            # 縱樑從後柱正面接到臨庭承重樑背面。
            start,stop = (.075,5.27) if z==L else (0,5.4)
            box(beam,x,(start+stop)/2,(top+bottom)/2,.138,stop-start,top-bottom)
            box(beam,x,2.7,z+h-.59,.105,5.4,.102)
            if x in partition_ends[z]:
                end = partition_ends[z][x]
                wall_h = bottom-z if z==L else h-.18
                jamb_h = bottom-z if z==L else height
                box(wall,x,end/2,z+wall_h/2,.09,end,wall_h)
                box(post,x,end,z+jamb_h/2,.112,.12,jamb_h)
                box(beam,x,end/2,z+.1,.13,end,.13)
        if z==L:
            p.finish()
            p = Part(upper,'二樓承重樑',(W/2,5.36,U))
            junctions_b.bearing_beam(box,beam,wood[2],W,U,ceiling)
            for x in (0,3.9,5.2,9.2,13.8,16.8,W):
                box(beam,x,5.31,U-.3,.31,.26,.095)
                box(wood[2],x,5.31,U-.372,.218,.211,.065)
            p.finish()
            p = Part(lower,'一樓障子窗',(W/2,2.7,L))
            for x in (6.07,15.52):
                screen(x,.12,L+.12,1.35,2.13)
        else:
            for x in (0,16.8):
                u = 3.9 if not x else W
                for f in (0,5.34):
                    rail(x,f,u,f,U,elev['terraceRailingHeight'])
                outer = x if not x else u
                rail(outer,0,outer,5.34,U,elev['terraceRailingHeight'],shared_ends=(0,1))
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
            # 兩坡在 t=0 共用一根中柱。
            for t in ((0,.47) if side<0 else (.47,)):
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
    scene.display.shading.color_type = 'TEXTURE'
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
                space.shading.color_type = 'TEXTURE'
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

def cabinet(x,y,z,w,d,h,n=2,rows=1,side=False,*,opening=None):
    box(dark,x,y,z+h/2,w,d,h,.021,opening=opening)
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
    box(beam,x,y,z+h,w+.035,d+.03,.052,opening=opening)

def kitchen_sink(x,y,top):
    # 從外殼底部沿翻邊折回內壁。槽口到槽底 20 公分，底面微斜向排水口。
    basin = material('水槽不鏽鋼','ADBDC7',.38,.46)
    verts,faces = [],[]
    def connect(points):
        start = len(verts)
        verts.extend(points)
        n = len(verts)-start
        if not start:
            faces.append(tuple(reversed(range(n))))
            return
        for i in range(n):
            a,b = start+i,start+(i+1)%n
            faces.append((a-n,b-n,b,a))

    # 各層共用圓角分段，避免槽緣和內壁之間出現縫隙。
    for w,d,r,h in (
        (.660,.404,.052,-.218), (.697,.440,.052,-.010),
        (.697,.440,.052,0), (.773,.513,.050,0),
        (.781,.521,.054,.004), (.775,.515,.051,.010),
        (.697,.441,.062,.010), (.681,.425,.054,.004),
        (.675,.419,.051,-.006), (.650,.394,.052,-.160),
        (.642,.386,.051,-.175), (.622,.366,.048,-.186),
        (.594,.338,.044,-.190),
    ):
        connect((x+u*(w/2-r)+r*cos(a),y+v*(d/2-r)+r*sin(a),top+h)
                for k,(u,v) in enumerate(((1,-1),(1,1),(-1,1),(-1,-1)))
                for a in (pi/2*(k-1+j/5) for j in range(6)))

    # 排水口下沉，濾網略低於外圈。
    n = 24
    angles = [tau*(i-5.5)/n for i in range(n)]
    for r,h in ((.053,-.194),(.049,-.198),(.042,-.198),(.038,-.209)):
        connect((x+r*cos(a),y+r*sin(a),top+h) for a in angles)
    faces.append(tuple(range(len(verts)-n,len(verts))))
    part.add(basin,verts,faces)
    cyl(ink,x,y,top-.2065,.037,.005,n=n)
    cyl(steel,x,y,top-.2025,.031,.003,n=n)
    for i in range(8):
        a = tau*i/8
        cyl(ink,x+.021*cos(a),y+.021*sin(a),top-.201,.004,.001,n=8)
    basin_tap(x,y,top,kitchen=True)

def shelf(x,y,z,w,d,h,rows,side=False,*,inset=False):
    length,depth = (d,w) if side else (w,d)
    def piece(m,a,b,c,s,t,r):
        if side:
            box(m,x-b,y+a,z+c,t,s,r,.005)
        else:
            box(m,x+a,y+b,z+c,s,t,r,.005)
    # 唱片櫃的頂底板通長，背板與立板夾在中間，層板分左右兩跨。
    rear = .038 if inset else 0
    height = h-.06 if inset else h
    piece(beam,0,-depth/2+rear/2 if inset else -depth*.48,h/2,length,.038,height)
    for a in (-1,0,1):
        piece(beam,a*(length/2-.028),rear/2,h/2,.055,depth-rear,height)
    for j in range(rows+1):
        if inset and 0<j<rows:
            pitch = length/2-.028
            for sign in (-1,1):
                piece(beam,sign*pitch/2,rear/2,h*j/rows,pitch-.055,depth-rear,.06)
        else:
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

def table_item(group,name,label,origin):
    return Part(group,name,origin,{'id':name,'label':label})

# 由底到頂連接截面，保留各層的共用邊界。顏色可沿圓周變化。
def loft(rows,smooth=True,*,top_faces=None):
    n = len(rows[0][1])
    verts = [v for _,row in rows for v in row]
    faces = [tuple(reversed(range(n)))]
    mats = [rows[0][0]]
    for k,(m,_) in enumerate(rows[1:]):
        for i in range(n):
            a,b = k*n+i,k*n+(i+1)%n
            faces.append((a,b,b+n,a+n))
            mats.append(m if isinstance(m,str) else m[i])
    for mat,indices in top_faces or [(rows[-1][0],range(n))]:
        faces.append(tuple(len(verts)-n+i for i in indices))
        mats.append(mat)
    part.add(mats[0],verts,faces,smooth)
    part.indices[-len(faces):] = [part.mats.setdefault(m,len(part.mats)) for m in mats]

def vessel(cx,cy,base,profile):
    loft([(m,[(cx+r*cos(tau*i/40),cy+r*sin(tau*i/40),base+h) for i in range(40)])
          for r,h,m in profile])

def island_props(col,x,y,top):
    # 兩組道具只用集合整理。移動中島、砧板或碗時，其他物件留在原位。
    prep = collection('中島 ・ 砧板與小黃瓜',col)

    bx = x-.41
    board = table_item(prep,'1f_cutting_board','檜木砧板',(bx,y,top))
    rows = []
    for inset,h,m in ((.006,0,wood[3]),(0,.006,wood[3]),(0,.028,wood[3]),(.006,.034,oak),
                      (.019,.034,oak),(.022,.031,wood[2]),(.026,.031,wood[2]),(.029,.034,oak)):
        r = .052-inset
        rows.append((m,[(bx+u+r*cos(a),y+v+r*sin(a),top+h)
                        for k,(u,v) in enumerate(((.293,.153),(-.293,.153),(-.293,-.153),(.293,-.153)))
                        for a in (pi/2*(k+j/8) for j in range(9))]))
    loft(rows,False)
    board.finish()

    z = top+.034
    skin = material('小黃瓜皮','125733',.41)
    ridge = material('瓜皮縱紋','297438',.43)
    rim = material('瓜皮內緣','93C65C',.45)
    flesh = material('小黃瓜肉','D9F3A4',.32)
    core = material('小黃瓜籽瓤','AED567',.29)
    angles = [tau*i/32 for i in range(32)]
    stripes = [ridge if i%4==0 else skin for i in range(32)]
    # 同一個斜切面用在瓜身和薄片上，三瓣籽瓤內各放一對扁籽。
    for index,(u,v,angle,tilt) in enumerate(((-.012,.044,.47,0),(-.249,-.013,-.15,0),
                                            (-.182,-.035,-.28,.26),(-.117,-.058,-.39,.26),
                                            (-.127,.084,1.19,0))):
        cx,cy = bx+u,y+v
        c,s = cos(angle),sin(angle)
        if index:
            piece = table_item(prep,f'1f_cucumber_slice_{index}',f'小黃瓜切片 {index}',(cx,cy,z))
            def cut(h,a,b):
                # 相鄰薄片斜靠，低端仍接觸砧板。
                offset = cos(tilt)*a+sin(tilt)*(h+.016)
                height = (.047*.96-a)*sin(tilt)+(h+.016)*cos(tilt)
                return cx+c*offset-s*b*1.16,cy+s*offset+c*b*1.16,z+height
            profile = [(-.016,.96,skin),(-.014,1,stripes),(-.002,1,stripes),(0,.98,skin)]
        else:
            piece = table_item(prep,'1f_cucumber','小黃瓜',(cx+.135*c,cy-.135*s,z))
            def cut(h,a,b):
                length = -h+.58*b*max(0,1+h/.14)
                a += .02*sin(-pi*h/.29)
                return cx+c*length-s*a,cy-s*length-c*a,z+.047+b
            profile = [(-.293,.11,'olive'),(-.281,.15,'olive'),(-.278,.41,skin),
                       (-.266,.72,skin),(-.245,.87,stripes),(-.19,.91,stripes),
                       (-.13,.96,stripes),(-.071,1,stripes),(-.002,1,stripes),(0,.98,skin)]
        rows = []
        for h,r,m in profile+[(0,.93,ridge),(0,.83,rim),(0,.55,flesh),(0,.51,core)]:
            points = []
            for t in angles:
                radius = .047*r*(1+.22*cos(3*t) if r<.6 and h==0 else 1+.014*sin(8*t))
                points.append(cut(h,radius*cos(t),radius*sin(t)))
            rows.append((m,points))
        loft(rows)
        for j in range(3):
            for side in (-1,1):
                t = j*tau/3+side*.28
                seed = []
                for k in range(10):
                    a,b = .016+.0069*cos(k*tau/10),.0028*sin(k*tau/10)
                    seed.append(cut(.0004,a*cos(t)-b*sin(t),a*sin(t)+b*cos(t)))
                seed.extend(cut(h,.016*cos(t),.016*sin(t)) for h in (.0011,-.001))
                part.add('cream',seed,[(10,k,(k+1)%10) for k in range(10)]+
                         [(11,(k+1)%10,k) for k in range(10)],True)
        piece.finish()

    mandarin_bowl(collection('中島 ・ 陶碗與蜜柑',col),'1f_',x+.655,y,top)

def mandarin_bowl(bowl,prefix,cx,y,top):
    dish = table_item(bowl,prefix+'fruit_bowl','染付瓷碗',(cx,y,top))
    angles = [tau*i/48 for i in range(48)]
    profile = [(.102,0),(.108,.004),(.108,.013),(.138,.018),(.169,.029),(.196,.048),
               (.213,.07),(.22,.083),(.222,.089),(.226,.099),(.224,.104),(.218,.104),
               (.215,.1),(.211,.089),(.209,.084),(.195,.064),(.167,.042),(.144,.033),(.119,.031)]
    loft([('indigo' if i in (8,10,11,14) else 'white',
           [(cx+r*cos(t),y+r*sin(t),top+h) for t in angles]) for i,(r,h) in enumerate(profile)])
    dish.finish()

    peel = '蜜柑'
    if peel not in palette:
        material(peel,'EE7512',.48,grain=(290,290,290))
        nodes = palette[peel].node_tree.nodes
        nodes['Bump'].inputs['Distance'].default_value = .00015
        for stop,color in zip(nodes['Color Ramp'].color_ramp.elements,('D95C0F','FB941B')):
            stop.color = (*rgb(color),1)
    for i in range(6):
        t = i*tau/5+.31
        a,b,h,r = (cx+.114*cos(t),y+.114*sin(t),top+.09045,.066) if i<5 else (cx,y,top+.1714,.075)
        orange = table_item(bowl,f'{prefix}mandarin_{i+1}',f'蜜柑 {i+1}',(a,b,h))
        loft([(peel,[(a+r*u*cos(q),b+r*u*sin(q),h+r*v) for q in angles[::2]])
              for u,v in ((.13,-.8),(.33,-.88),(.63,-.756),(.89,-.48),(1,-.08),
                          (.974,.27),(.84,.55),(.6,.766),(.27,.86),(.115,.787))])
        stem = h+r*.79
        rod('olive',(a,b,stem-.004),(a+.004,b,stem+.016),.007,.004)
        for j in range(5):
            q = j*tau/5+t
            rod('leaf',(a,b,stem+.004),(a+.018*cos(q),b+.018*sin(q),stem+.007),.006,.0008,6)
        if i==5:
            loft([('leaf',[(a-u,b+width*cos(q),stem+rise-.003*sin(q)) for q in angles[::6]])
                  for u,width,rise in ((0,.002,.01),(.022,.016,.026),(.049,.021,.033),
                                       (.075,.014,.034),(.095,.001,.025))])
        orange.finish()

def kotatsu(x,y,z,w,d):
    # 桌被由木板下方垂至榻榻米，摺痕與兩道織邊沿用同一圈頂點。
    cloth = material('暖桌朱紅織物','BC3034',.83)
    trim = material('暖桌深紅織邊','862333',.78)
    rows = []
    for h,inset,depth,m in (
        (0,.057,.8,trim),(.009,.022,1,trim),(.026,0,1,trim),(.045,.002,1,trim),
        (.052,.004,1,'tan'),(.074,.01,1,cloth),(.08,.012,1,'tan'),
        (.108,.018,1,cloth),(.18,.048,.96,cloth),(.29,.082,.86,cloth),
        (.37,.105,.69,cloth),(.414,.138,.33,cloth),(.4315,.19,0,cloth),
    ):
        row = []
        for i in range(224):
            t = tau*i/224
            u,v = cos(t),sin(t)
            norm = (u**10+v**10)**.1
            fold = .5+.5*cos(16*t+.72*sin(7*t)+1.35*h)
            tuck = depth*(.049*fold**2+.013*(1+sin(11*t)))
            drop = min(1,h/.04)*depth*.01*sin(9*t+.5)
            row.append((x+u*(w/2-inset-tuck)/norm,y+v*(d/2-inset-tuck)/norm,z+h+drop))
        rows.append((m,row))
    loft(rows)
    box(beam,x,y,z+.489,1.46,1.24,.115,.034)

def tea_tray(tea_set,prefix,tx,ty,top):
    tray = table_item(tea_set,prefix+'tray','木茶盤',(tx,ty,top))
    vessel(tx,ty,top,[(.228,0,dark),(.246,.005,beam),(.267,.016,beam),(.279,.039,beam),
                      (.279,.044,gold),(.276,.048,dark),(.268,.048,dark),(.264,.045,beam),
                      (.254,.028,beam),(.243,.022,wood[1]),(.235,.022,wood[1])])
    tray.finish()
    return top+.022

def tea_service(tea_set,prefix,tx,ty,top):
    # 觀星露台的圓盤。前側留白做月牙和星點，壺、杯與茶托都能單獨拿起。
    walnut = material('月見胡桃木','653A2B',.42,grain=(3,48,21))
    lacquer = material('月見深栗漆','472127',.28)
    ivory = material('月見白瓷','FFFAE8',.21)
    jade = material('月見孔雀青釉','197C7B',.21)
    deep = material('月見深青釉','164D54',.25)
    cane = material('月見提梁藤皮','DAA365',.52)
    honey = material('琥珀茶緣','D48C32',.20)
    for liquid in (brew,honey):
        palette[liquid].node_tree.nodes['Principled BSDF'].inputs['IOR'].default_value = 1.333
    tray = table_item(tea_set,prefix+'tray','月影嵌金圓茶盤',(tx,ty,top))
    angles = [tau*i/96 for i in range(96)]
    loft([(m,[(tx+r*cos(t),ty+r*sin(t),top+h) for t in angles]) for r,h,m in (
        (.235,0,walnut),(.245,.003,walnut),(.254,.009,lacquer),(.269,.012,lacquer),
        (.287,.024,lacquer),(.296,.037,lacquer),(.298,.043,gold),(.298,.047,lacquer),
        (.296,.05,lacquer),(.29,.051,gold),(.286,.05,lacquer),(.281,.045,lacquer),
        (.276,.034,lacquer),(.268,.027,lacquer),(.258,.024,walnut),(.25,.024,walnut),
        (.248,.024,gold),(.238,.024,walnut),
    )])
    z = top+.024
    def gilt(a,b,shape):
        loft([(gold,[(tx+a+u,ty+b+v,z+h) for u,v in shape]) for h in (-.0003,.00055)],False)
    # 兩段相交的圓弧共用尖端，避免月牙內圈和盤底重疊。
    mid = (1+.42**2-.945**2)/.84
    start,end = math.acos(mid),math.acos((mid-.42)/.945)
    moon = []
    for i in range(33):
        t = start+(tau-2*start)*i/32
        moon.append((.032*cos(t),.032*sin(t)))
    for i in range(1,28):
        t = tau-end-(tau-2*end)*i/28
        moon.append((.032*(.42+.945*cos(t)),.032*.945*sin(t)))
    gilt(-.119,.155,moon)
    for a,b,r in ((-.103,.15,.008),(-.076,.129,.005),(-.052,.145,.0035),(-.06,.18,.006)):
        gilt(a,b,[(q*r*cos(i*pi/4),q*r*sin(i*pi/4)) for i,q in enumerate((.8,.31,1.28,.31)*2)])
    tray.finish()

    px,py = tx-.102,ty-.031
    pot = table_item(tea_set,prefix+'teapot','月見青釉藤提壺',(px,py,z))
    # 壺腹的細瓜稜在肩部收平，蓋沿內縮一道暗縫，頂端為木摘鈕。
    rows = []
    for radius,h,groove,m in (
        (.057,0,0,deep),(.062,.003,0,deep),(.063,.01,0,deep),(.068,.013,0,gold),
        (.082,.017,.0004,jade),(.098,.025,.0018,jade),(.113,.039,.003,jade),
        (.122,.056,.0036,jade),(.125,.076,.004,jade),(.123,.093,.0038,jade),
        (.116,.110,.003,jade),(.103,.124,.002,jade),(.086,.134,.0007,jade),
        (.074,.138,0,jade),(.072,.142,0,deep),(.072,.146,0,deep),(.069,.147,0,gold),
        (.065,.1475,0,deep),(.065,.15,0,deep),(.069,.151,0,gold),(.07,.154,0,gold),
        (.068,.157,0,jade),(.056,.164,0,jade),(.039,.169,0,jade),(.02,.172,0,jade),
        (.014,.173,0,deep),(.012,.176,0,gold),(.01,.181,0,walnut),(.017,.185,0,walnut),
        (.02,.19,0,walnut),(.019,.194,0,walnut),(.014,.198,0,walnut),(.006,.199,0,walnut),
    ):
        ring = []
        for t in angles:
            r = radius-groove*(.5+.5*cos(16*t))**2
            ring.append((px+r*cos(t),py+r*sin(t),z+h))
        rows.append((m,ring))
    loft(rows)
    ball(ink,px+.034,py+.018,z+.169,.0035,.0035,.0016,n=16)

    # 每圈截面跟著壺嘴曲線轉向，末端薄唇向內折回，保留深色內壁。
    c,s = cos(.27),sin(.27)
    rows = []
    for length,h,r,pitch,m in (
        (.085,.06,.045,.14,jade),(.111,.064,.039,.23,jade),(.132,.072,.03,.53,jade),
        (.147,.084,.0235,.87,jade),(.158,.101,.0185,1.09,jade),(.166,.121,.0164,1.19,jade),
        (.173,.138,.0158,1.09,jade),(.181,.15,.0175,.88,jade),(.191,.159,.021,.68,jade),
        (.193,.161,.021,.68,gold),(.194,.162,.019,.68,gold),(.194,.162,.016,.68,ivory),
        (.191,.159,.014,.68,deep),(.181,.149,.012,.88,deep),(.173,.137,.011,1.09,ink),
        (.165,.118,.011,1.19,ink),
    ):
        ring = []
        for t in angles[::3]:
            u,v = length-r*sin(pitch)*sin(t),r*cos(t)
            ring.append((px+c*u-s*v,py+s*u+c*v,z+h+r*cos(pitch)*sin(t)))
        rows.append((m,ring))
    loft(rows)

    # 提梁側轉避開出水口，黃銅耳座嵌入壺肩，藤皮逐圈包住上方握把。
    c,s = cos(-.47),sin(-.47)
    for sign in (-1,1):
        a,b = px+sign*.106*c,py+sign*.106*s
        vessel(a,b,z,[(.014,.093,deep),(.018,.107,jade),(.017,.115,jade),
                      (.014,.119,gold),(.013,.124,gold),(.01,.125,deep)])
    rows = []
    for i in range(97):
        a = pi*i/96
        k = min(i,96-i)
        r,m = .008,walnut
        if k in (1,2,23,24,25):
            r,m = .0115,gold
        elif k>25:
            r,m = (.0105,beam) if i%3==0 else (.012,cane)
        ring = []
        for t in angles[::8]:
            u,v = (.106+r*cos(t))*cos(a),r*sin(t)-.016*sin(a)
            ring.append((px+c*u-s*v,py+s*u+c*v,z+.113+(.169+r*cos(t))*sin(a)))
        rows.append((m,ring))
    loft(rows)
    pot.finish()

    for i,(u,v) in enumerate(((.137,-.123),(.095,.138)),1):
        a,b = tx+u,ty+v
        saucer = table_item(tea_set,prefix+f'saucer_{i}',f'月見木茶托 {i}',(a,b,z))
        vessel(a,b,z,[(.042,0,lacquer),(.048,.002,lacquer),(.055,.006,walnut),
                      (.073,.011,walnut),(.082,.017,lacquer),(.083,.02,gold),
                      (.08,.022,lacquer),(.074,.021,walnut),(.058,.014,walnut),
                      (.046,.011,walnut),(.04,.011,walnut)])
        saucer.finish()
        h = z+.011
        cup = table_item(tea_set,prefix+f'cup_{i}',f'月見青釉焙茶杯 {i}',(a,b,h))
        vessel(a,b,h,[(.028,0,deep),(.032,.003,deep),(.032,.009,jade),
                      (.038,.012,jade),(.048,.019,jade),(.055,.028,jade),
                      (.058,.038,jade),(.059,.041,gold),(.06,.045,ivory),
                      (.061,.062,ivory),(.062,.074,ivory),(.064,.081,jade),
                      (.064,.083,gold),(.062,.085,ivory),(.06,.084,ivory),
                      (.058,.081,ivory),(.0565,.071,ivory),(.056,.068,ivory),
                      (.054,.0665,honey),(.051,.066,honey),(.046,.066,brew),(.035,.066,brew)])
        cup.finish()

def terrace_airpot(x,y,z):
    enamel = material('保溫瓶米白琺瑯','FBF1D5',.25)
    trim = material('保溫瓶深松綠','214E48',.33)
    gauge = material('水位窗','80C2BB',.19)
    vessel(x,y,z,[
        (.087,0,dark),(.099,.004,trim),(.104,.012,trim),(.104,.025,trim),
        (.102,.028,gold),(.104,.032,enamel),(.106,.04,enamel),(.106,.313,enamel),
        (.104,.329,enamel),(.1,.339,enamel),(.096,.343,steel),(.096,.348,steel),
        (.103,.351,trim),(.107,.357,trim),(.107,.381,trim),(.105,.388,trim),
        (.103,.391,gold),(.103,.396,trim),(.098,.402,trim),(.085,.408,trim),
        (.074,.409,trim),(.073,.405,dark),(.068,.405,dark),(.068,.416,beam),
        (.064,.423,beam),(.056,.426,wood[2]),(.049,.427,wood[2]),(.047,.4275,gold),
        (.044,.428,wood[2]),(.012,.429,wood[2]),
    ])
    # 壓水嘴距竹條 29 公分，方几上的茶壺連提梁可放到出水口下方。
    c,s = .52,sqrt(1-.52**2)
    def pos(u,v,h):
        return x+c*u-s*v,y+s*u+c*v,z+h
    rows = []
    for u,w,r in ((.079,.043,.021),(.104,.04,.021),(.142,.031,.018),(.211,.024,.016),
                  (.237,.024,.016),(.247,.021,.014),(.253,.014,.011),(.255,.008,.008)):
        rows.append((trim,[pos(u,w*cos(t),.368+r*sin(t)) for t in (tau*i/24 for i in range(24))]))
    loft(rows)
    a,b,_ = pos(.231,0,0)
    vessel(a,b,z,[(.009,.335,dark),(.009,.327,ink),(.014,.327,steel),
                  (.015,.341,steel),(.019,.344,trim),(.02,.35,trim),(.017,.367,trim)])
    # 水位窗朝向泡茶站位，刻度和水位與瓶身一同移動。
    ball(trim,x,y+.105,z+.176,.016,.005,.124,.41)
    ball(gauge,x,y+.109,z+.176,.011,.003,.117,.47)
    for i in range(9):
        box(enamel,x+.003,y+.112,z+.08+.024*i,.014 if i%2==0 else .008,.0015,.003,.0005)
    # 收在瓶身後方的提把，兩端套入黃銅軸心。
    for side in (-1,1):
        rod(trim,pos(0,side*.097,.329),pos(0,side*.12,.329),.024,n=24)
        rod(gold,pos(0,side*.118,.329),pos(0,side*.125,.329),.012,n=20)
    rows = []
    for i in range(33):
        t = pi*i/32
        r,m = (.014,beam) if 9<=i<=23 else (.01,trim)
        row = []
        for j in range(12):
            v = j*tau/12
            radius = .116+r*cos(v)
            row.append(pos(-radius*sin(t),radius*cos(t),.329-r*sin(v)))
        rows.append((m,row))
    loft(rows)

def tea_prep(group,prefix,x,y,z):
    # 櫃前留給操作，取水、備茶與量茶用具均可單獨移走。
    def item(key,label,u,v):
        a,b = x+u,y+v
        return table_item(group,prefix+key,label,(a,b,z)),a,b

    pump,a,b = item('airpot','按壓式保溫熱水瓶',-.368,-.141)
    terrace_airpot(a,b,z)
    pump.finish()

    tray,a,b = item('tray','竹格瀝水茶盤',-.107,.112)
    # 胡桃木接水盤內嵌竹條，槽縫下方保留深色盤底。
    rows = []
    for r,h,m in ((.025,0,dark),(.034,.005,beam),(.037,.013,beam),(.037,.032,beam),
                  (.037,.035,gold),(.035,.04,dark),(.027,.04,dark),(.023,.037,dark),
                  (.023,.017,dark),(.02,.013,dark),(.016,.013,dark)):
        rows.append((m,[(a+u+r*cos(t),b+v+r*sin(t),z+h)
                        for k,(u,v) in enumerate(((.236,.108),(-.236,.108),(-.236,-.108),(.236,-.108)))
                        for t in (pi/2*(k+i/8) for i in range(9))]))
    loft(rows)
    for i in range(-4,5):
        box(oak,a,b+.028*i,z+.025,.494 if abs(i)==4 else .508,.023,.024,.002)
    tray.finish()

    towel,a,b = item('cloth','摺疊茶巾',-.073,-.153)
    linen = material('茶巾棉紗','FFF6DE',.94,grain=(185,180,160))
    palette[linen].node_tree.nodes['Bump'].inputs['Distance'].default_value = .00035
    for i in range(3):
        rows = []
        for u,r,m in ((-.131,.72,linen),(-.128,.95,linen),(-.122,1,linen),(-.112,1,linen),
                      (-.108,1,glaze),(-.102,1,linen),(-.094,1,glaze),(-.085,1,linen),
                      (.108,1,linen),(.12,.94,linen),(.124,.74,linen)):
            row = []
            for j in range(32):
                t = tau*j/32
                v = math.copysign(abs(cos(t))**.32,cos(t))
                h = math.copysign(abs(sin(t))**.66,sin(t))
                row.append((a+u+i*.003,b+.068*r*v+.003*sin(i+u*19),
                            z+.007+.013*i+.007*r*h+.001*i*sin(u*38+v)))
            rows.append((m,row))
        loft(rows)
    towel.finish()

    # 常用的茶筒打開，旁邊放筒蓋。後方另備一筒密封茶葉。
    lacquer = material('茶筒松葉漆','235C55',.3)
    reserve,a,b = item('caddy','松葉色儲茶筒',.377,-.133)
    vessel(a,b,z,[
        (.072,0,dark),(.08,.004,lacquer),(.082,.01,gold),(.082,.015,lacquer),
        (.082,.021,gold),(.082,.136,lacquer),(.082,.14,gold),(.081,.144,dark),
        (.084,.146,gold),(.085,.15,gold),(.085,.183,lacquer),(.083,.188,lacquer),
        (.079,.19,gold),(.073,.19,lacquer),(.071,.19,gold),(.064,.19,lacquer),
    ])
    # 金色雙葉紋貼合圓筒表面。
    for side in (-1,1):
        rows = []
        for i in range(13):
            t = i/12
            width = .001+.012*sin(pi*t)
            row = []
            for j in range(8):
                u = tau*j/8
                angle = .13+side*(.012+.34*t)+width*cos(u)/.082
                radius = .0822+.0008*sin(u)
                row.append((a+radius*sin(angle),b+radius*cos(angle),z+.046+(.055+.015*side)*t))
            rows.append((gold,row))
        loft(rows)
    reserve.finish()

    tin,a,b = item('tea_tin','開蓋煎茶筒',.265,.038)
    deep = material('乾茶葉底','344329',.85)
    vessel(a,b,z,[
        (.068,0,dark),(.075,.004,beam),(.077,.01,gold),(.077,.017,wood[5]),
        (.077,.021,beam),(.077,.102,wood[5]),(.077,.107,beam),(.077,.115,wood[5]),
        (.076,.119,gold),(.07,.121,gold),(.07,.136,gold),(.068,.139,gold),
        (.064,.139,gold),(.063,.135,beam),(.063,.114,beam),(.062,.112,deep),(.055,.112,deep),
    ])
    with local_random('terrace-sencha'):
        for i in range(155):
            t,r = rnd(0,tau),.051*sqrt(rnd(0,1))
            u,v = a+r*cos(t),b+r*sin(t)
            angle = rnd(0,tau)
            du,dv = .009*cos(angle),.009*sin(angle)
            rod(pick([deep,'pine','olive','leaf']),(u-du,v-dv,z+.11),
                (u+du,v+dv,z+rnd(.114,.121)),.0026,.0009,n=4)
    tin.finish()
    lid,a,b = item('tea_tin_lid','煎茶筒蓋',.167,-.153)
    vessel(a,b,z,[(.072,.017,beam),(.072,0,beam),(.077,0,gold),(.078,.004,gold),
                  (.078,.023,wood[5]),(.075,.029,wood[5]),(.07,.031,beam),(.065,.032,wood[5]),
                  (.054,.032,wood[5]),(.052,.032,gold),(.046,.032,wood[5])])
    lid.finish()

    scoop,a,b = item('scoop','竹茶匙',.347,.193)
    # 竹匙前端寬而內凹，向後漸收成微翹的握柄。
    rows = []
    for u,w,h,r,curve in (
        (-.139,.007,.024,.002,.002),(-.134,.021,.016,.003,.006),
        (-.12,.035,.008,.003,.013),(-.102,.04,.004,.003,.017),
        (-.079,.04,.003,.003,.018),(-.057,.036,.004,.003,.017),
        (-.037,.026,.009,.004,.012),(-.024,.015,.014,.005,.004),
        (-.012,.011,.018,.005,.001),(.034,.01,.019,.005,0),
        (.104,.013,.011,.005,0),(.13,.014,.006,.006,0),(.137,.01,.006,.005,0),
        (.14,.004,.006,.003,0),
    ):
        row = []
        for j in range(28):
            t = tau*j/28
            v = w*cos(t)
            row.append((a+u*cos(.18)-v*sin(.18),b+u*sin(.18)+v*cos(.18),
                        z+h+r*sin(t)+curve*cos(t)**2))
        rows.append((oak,row))
    loft(rows)
    scoop.finish()

def terrace_tea(group,prefix,x,y,top):
    # 短邊留出端盤的位置，內底平坦，杯托與壺足各自落在盤面。
    tray = table_item(group,prefix+'tray','圓角檜木茶盤',(x,y,top))
    rows = []
    for inset,h,m in ((.022,0,dark),(.018,.003,dark),(.006,.017,beam),
                      (0,.033,beam),(0,.037,gold),(.002,.04,dark),(.008,.041,dark),
                      (.012,.038,beam),(.017,.026,beam),(.022,.021,wood[3]),
                      (.03,.019,wood[3]),(.037,.019,wood[3])):
        r = .082-inset
        rows.append((m,[(x+u+r*cos(t),y+v+r*sin(t),top+h)
                        for i,(u,v) in enumerate(((.23,.159),(-.23,.159),(-.23,-.159),(.23,-.159)))
                        for t in (pi/2*(i+j/12) for j in range(13))]))
    loft(rows)
    tray.finish()
    z = top+.019
    px,py = x-.024,y-.067
    pot = table_item(group,prefix+'teapot','青瓷菊瓣提梁壺',(px,py,z))
    jade = material('青瓷菊瓣釉','318D87',.24)
    # 壺腹的菊瓣在肩部漸收，壺蓋與圈足維持正圓。
    rows = []
    petals = [(cos(t),sin(t),(.5+.5*cos(20*t))**2) for t in (tau*i/100 for i in range(100))]
    for r,h,depth,m in (
        (.059,0,0,glaze),(.063,.004,0,glaze),(.063,.011,0,glaze),
        (.078,.016,.001,jade),(.097,.028,.002,jade),(.109,.045,.0034,jade),
        (.115,.066,.004,jade),(.114,.084,.004,jade),(.109,.101,.0038,jade),
        (.098,.117,.003,jade),(.083,.128,.0016,jade),(.069,.133,0,jade),
        (.067,.136,0,glaze),(.067,.14,0,glaze),(.063,.141,0,dark),
        (.065,.143,0,gold),(.065,.146,0,gold),(.062,.149,0,jade),
        (.049,.155,0,jade),(.029,.159,0,jade),(.015,.16,0,jade),
        (.012,.163,0,gold),(.01,.168,0,dark),(.017,.175,0,beam),
        (.018,.18,0,beam),(.015,.186,0,beam),(.008,.188,0,beam),
    ):
        rows.append((m,[(px+(r-depth*f)*u,py+(r-depth*f)*v,z+h) for u,v,f in petals]))
    loft(rows)
    ball(ink,px+.036,py+.018,z+.157,.0034,.0034,.0014)

    # 上揚的壺嘴折回深色內壁，與提梁錯開。
    rows = []
    c,s = cos(.44),sin(.44)
    for length,h,r,pitch,m in (
        (.082,.057,.044,.18,jade),(.109,.064,.038,.27,jade),(.13,.074,.029,.62,jade),
        (.143,.087,.023,.91,jade),(.153,.106,.019,1.15,jade),(.161,.129,.017,1.18,jade),
        (.17,.145,.017,.94,jade),(.18,.155,.021,.72,jade),(.182,.157,.021,.72,glaze),
        (.182,.157,.016,.72,glaze),(.179,.154,.014,.72,glaze),(.167,.142,.012,.94,ink),
        (.157,.125,.011,1.18,ink),
    ):
        row = []
        for i in range(28):
            t = tau*i/28
            u,v = length-r*sin(pitch)*sin(t),r*cos(t)
            row.append((px+c*u-s*v,py+s*u+c*v,z+h+r*cos(pitch)*sin(t)))
        rows.append((m,row))
    loft(rows)

    # 提梁略向後傾，留下取蓋空間。藤繞的握把兩端以黃銅束環收尾。
    rows = []
    cane = material('提梁藤繞','BF8351',.55)
    c,s = cos(-.22),sin(-.22)
    for i in range(81):
        a = pi*i/80
        k = min(i,80-i)
        r,m = .008,dark
        if k in (2,3,4,20,21):
            r,m = .011,gold
        elif k>21:
            r,m = (.011,cane) if i%3==0 else (.012,oak)
        row = []
        for j in range(12):
            t = tau*j/12
            u,v = (.099+r*cos(t))*cos(a),r*sin(t)-.032*sin(a)
            row.append((px+c*u-s*v,py+s*u+c*v,z+.089+(.18+r*cos(t))*sin(a)))
        rows.append((m,row))
    loft(rows)
    pot.finish()

    porcelain = material('露台象牙白瓷','FFF6DE',.21)
    tea = material('露台煎茶','92AD32',.14)
    # 兩張躺椅各配一杯。茶湯跟著杯身移動，茶托可以留在原位。
    for i,side in enumerate((-1,1),1):
        a,b = x+side*.161,y+.101
        saucer = table_item(group,prefix+f'saucer_{i}',f'胡桃木茶托 {i}',(a,b,z))
        vessel(a,b,z,[(.048,0,dark),(.054,.002,dark),(.073,.01,beam),(.083,.019,beam),
                      (.085,.023,dark),(.084,.025,gold),(.08,.025,dark),(.068,.018,dark),
                      (.052,.012,beam),(.045,.01,beam),(.04,.01,beam)])
        saucer.finish()
        cup = table_item(group,prefix+f'cup_{i}',f'青緣煎茶杯 {i}',(a,b,z+.01))
        vessel(a,b,z+.01,[
            (.03,0,glaze),(.034,.003,glaze),(.034,.009,jade),(.04,.013,porcelain),
            (.05,.021,porcelain),(.056,.031,porcelain),(.06,.044,porcelain),
            (.062,.06,porcelain),(.0625,.064,jade),(.063,.069,porcelain),
            (.064,.071,glaze),(.065,.077,porcelain),(.065,.08,glaze),
            (.063,.082,glaze),(.06,.081,porcelain),(.059,.078,porcelain),
            (.057,.068,porcelain),(.056,.066,tea),(.052,.065,tea),(.045,.065,tea),
        ])
        cup.finish()

def sencha_service(group,prefix,x,y,top):
    z = tea_tray(group,prefix,x,y,top)
    clay = material('常滑朱泥','A64326',.53)
    groove = material('朱泥刻線','6C2919',.52)
    sencha = material('煎綠茶','689D21',.17)
    px,py = x-.064,y-.037
    pot = table_item(group,prefix+'teapot','朱泥橫手急須',(px,py,z))
    vessel(px,py,z,[
        (.066,0,groove),(.07,.005,clay),(.07,.011,clay),(.086,.016,clay),(.106,.03,clay),
        (.116,.05,clay),(.118,.069,clay),(.115,.087,clay),(.113,.091,groove),
        (.112,.095,clay),(.11,.098,groove),(.104,.11,clay),(.089,.124,clay),
        (.079,.129,clay),(.079,.135,clay),(.073,.136,groove),(.073,.14,clay),
        (.057,.146,clay),(.025,.151,clay),(.012,.152,clay),(.011,.162,clay),
        (.02,.169,clay),(.02,.174,clay),(.015,.178,clay),(.007,.179,clay),
    ])
    ball(groove,px+.046,py-.016,z+.147,.0038,.0038,.0014)

    # 壺嘴與側把相隔九十度。側把尾端折回深色內壁，呈現中空的陶把。
    def tube(angle,profile):
        c,s = cos(angle),sin(angle)
        rows = []
        for length,h,r,pitch,m in profile:
            row = []
            for i in range(24):
                t = tau*i/24
                u,v = length-r*sin(pitch)*sin(t),r*cos(t)
                row.append((px+c*u-s*v,py+s*u+c*v,z+h+r*cos(pitch)*sin(t)))
            rows.append((m,row))
        loft(rows)
    tube(.79,[(.082,.059,.047,.27,clay),(.117,.074,.036,.51,clay),
              (.139,.093,.026,.86,clay),(.152,.118,.019,1.01,clay),
              (.165,.135,.021,.82,clay),(.165,.135,.014,.82,clay),(.15,.115,.013,.82,groove)])
    tube(.79+pi/2,[(.093,.071,.037,.2,clay),(.121,.078,.031,.26,clay),
                  (.14,.084,.026,.29,clay),(.193,.1,.03,.29,clay),
                  (.223,.109,.034,.29,clay),(.229,.111,.032,.29,clay),
                  (.229,.111,.024,.29,clay),(.222,.109,.023,.29,groove),(.18,.096,.019,.29,groove)])
    pot.finish()

    for i,(u,v) in enumerate(((.116,-.115),(.144,.087)),1):
        a,b = x+u,y+v
        cup = table_item(group,prefix+f'cup_{i}',f'煎茶杯 {i}',(a,b,z))
        vessel(a,b,z,[(.032,0,'cream'),(.036,.005,glaze),(.036,.011,'cream'),
                      (.052,.023,'cream'),(.061,.041,'cream'),(.066,.067,'cream'),
                      (.067,.071,glaze),(.068,.079,'cream'),(.067,.082,glaze),
                      (.062,.082,'cream'),(.06,.071,'cream'),(.058,.069,sencha),(.053,.068,sencha)])
        cup.finish()

def floating_basin(x,y,top):
    # 檜木直板，銅箍的捲邊和槽口同盆壁共用頂點，吃水深度維持 19 mm。
    boards = [material('浮盆檜木'+str(i),color,.46,grain=(32,32,1.4))
              for i,color in enumerate(('D89B5C','EBB978','E4AC68','F2C889'))]
    join = material('檜木板縫','985A32',.55)
    copper = material('燻銅箍','693F30',.35,.58)
    sheen = material('銅箍捲邊','DA9850',.31,.62)
    colors = (1,0,2,3,1,2,0,1,2,3,2,1,3,2,1,0,2,1,3,2)
    angles,side,lip = [],[],[]
    for i,c in enumerate(colors):
        nxt = colors[(i+1)%len(colors)]
        angles.extend(tau*(i+t)/len(colors) for t in (0,.487,.513))
        side.extend((boards[c],join,boards[nxt]))
        lip.extend((boards[2+c%2],boards[0],boards[2+nxt%2]))
    profile = [(.323,-.094,beam),(.352,-.091,beam),(.362,-.082,boards[0])]
    for r,h in ((.368,-.061),(.378,-.015)):
        profile.extend(((r,h,side),(r+.004,h+.002,sheen),(r+.005,h+.012,copper),
                        (r+.003,h+.014,sheen)))
    profile.extend(((.384,.027,side),(.381,.033,lip),(.375,.036,lip),
                    (.353,.036,lip),(.348,.033,lip),(.345,.027,side),
                    (.341,.007,side),(.335,.002,side),(.323,0,boards[0])))
    # 沿同一圈頂點封成平行的底板，漆盤底下保持水平，不疊加第二層面。
    cuts = (0,6,9,12,15,18,21,24,30)
    deck = []
    for i,(a,b) in enumerate(zip(cuts,cuts[1:])):
        ids = [*range(a,b+1),*range(max(31,60-b),min(60,61-a))]
        deck.append((boards[(2,1,3,2,1,2,3,1)[i]],ids))
    loft([(m,[(x+r*cos(t),y+r*sin(t),top+h) for t in angles]) for r,h,m in profile],
         False,top_faces=deck)

def lacquer_tray(x,y,top):
    lacquer = material('黑漆酒盤','20191F',.235)
    red = material('漆盤朱塗','C23620',.245)
    gilt = material('楓流水蒔繪','F1BE62',.36,.48)
    # 圈足、弧腹、朱漆捲邊與兩道金線。器物的承放面維持原高 22 mm。
    vessel(x,y,top,[
        (.184,0,lacquer),(.194,.002,lacquer),(.196,.006,lacquer),
        (.222,.008,lacquer),(.245,.015,lacquer),(.259,.026,lacquer),(.264,.034,red),
        (.265,.039,red),(.264,.041,gilt),(.261,.043,red),(.255,.043,red),
        (.251,.041,red),(.249,.038,lacquer),(.244,.031,lacquer),(.236,.025,lacquer),
        (.228,.022,lacquer),(.219,.022,lacquer),(.2165,.022,gilt),(.211,.022,lacquer)])

    # 蒔繪置於前方留白，全部留在漆盤網格內，杯子拿起後紋樣仍留在盤面。
    def inlay(mat,outline):
        loft([(mat,[(x+a,y+b,top+h) for a,b in outline]) for h in (.02205,.02268)],False)
    for i in range(3):
        path = []
        for j in range(17):
            t = j/16
            a = -.191+.215*t
            b = .042+.138*t+.017*sin(t*tau)+.011*sin(t*pi)+i*.009
            path.append((a,b,.0003+.0013*sin(pi*t)))
        inlay(gilt,[(a,b-w) for a,b,w in path]+[(a,b+w) for a,b,w in reversed(path)])
    for a,b,r,t,mat in ((-.113,.065,.036,-.33,gilt),(-.034,.1,.026,.52,red),
                        (-.061,.171,.018,-.27,gilt)):
        outline = ((0,-.13),(.59,-.36),(.31,.03),(.99,.25),(.41,.30),(.73,.84),
                   (.21,.49),(0,1.19),(-.21,.49),(-.73,.84),(-.41,.30),(-.99,.25),
                   (-.31,.03),(-.59,-.36))
        inlay(mat,[(a+r*(u*cos(t)-v*sin(t)),b+r*(u*sin(t)+v*cos(t))) for u,v in outline])
        inlay(mat,[(a+r*(u*cos(t)-v*sin(t)),b+r*(u*sin(t)+v*cos(t)))
                   for u,v in ((.05,-.75),(.039,-.16),(-.042,-.16))])
    for a,b,r in ((-.155,.035,.003),(-.166,.025,.0018),(-.077,.076,.0023),
                  (-.066,.08,.0015),(-.09,.159,.002),(-.037,.189,.0026)):
        inlay(gilt,[(a+r*cos(i*pi/3),b+r*sin(i*pi/3)) for i in range(6)])

def sake_cup_control(cup,index):
    # 先抬過盤緣，再分別移向池畔與池心。位移加在原座標上，仍可手動移動整只杯子。
    cup['take_out'] = 0.
    cup.id_properties_ui('take_out').update(min=0.,max=1.,description='拿起酒盃，調回 0 放回盤中')
    dx,dy = ((.333,-.108),(-.112,-.316))[index-1]
    for axis,expr in enumerate((f'{dx}*smoothstep(.2,1,t)',f'{dy}*smoothstep(.2,1,t)',
                                '.092*smoothstep(0,.38,t)+.108*smoothstep(.2,1,t)')):
        driver = cup.driver_add('delta_location',axis).driver
        control = driver.variables.new()
        control.type = 'SINGLE_PROP'
        control.name = 't'
        control.targets[0].id = cup
        control.targets[0].data_path = '["take_out"]'
        driver.expression = expr

def export_cup_actions():
    # 從原檔的控制器取樣，GLB 只需分別播放或倒放兩段位移。
    cups = [scene.objects[f'1f_floating_tray_cup_{i}'] for i in (1,2)]
    paths = {cup:[] for cup in cups}
    for step in range(21):
        for cup in cups:
            cup['take_out'] = step/20
            cup.update_tag()
        bpy.context.view_layer.update()
        for cup in cups:
            paths[cup].append(cup.matrix_world.translation.copy())
    for cup,positions in paths.items():
        for axis in range(3):
            cup.driver_remove('delta_location',axis)
        cup['take_out'] = 0.
        cup.delta_location = (0,0,0)
        for frame,position in enumerate(positions,1):
            cup.location = position
            cup.keyframe_insert('location',frame=frame)
        anim = cup.animation_data
        action = anim.action
        action.name = cup.name+'_take'
        anim.action = None
        track = anim.nla_tracks.new()
        track.name = action.name
        track.strips.new(track.name,1,action)
        track.mute = True
        cup.location = positions[0]

def sake_service(group,prefix,x,y,top):
    porcelain = material('白瓷酒器','F4F6F6',.23)
    blue = material('酒器吳須藍','1B3B83',.26)
    sake = material('清酒','E4EBCF',.09)
    edge = material('酒面折光','B9D4DE',.13)
    palette[sake].diffuse_color[3] = .12
    palette[sake].node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value = .12
    palette[sake].surface_render_method = 'BLENDED'
    tray = table_item(group,prefix+'inner_tray','楓流水蒔繪朱緣黑漆盤',(x,y,top))
    lacquer_tray(x,y,top)
    tray.finish()

    # 德利的水滴形瓶腹收至細頸，只在圈足和外翻的壺口保留細藍線。
    z = top+.022
    px,py = x-.081,y-.036
    flask = table_item(group,prefix+'sake_flask','清酒德利',(px,py,z))
    vessel(px,py,z,[
        (.051,0,porcelain),(.057,.002,porcelain),(.058,.007,porcelain),
        (.061,.010,porcelain),(.063,.013,blue),(.065,.017,porcelain),
        (.066,.019,blue),(.071,.029,porcelain),(.077,.048,porcelain),
        (.080,.068,porcelain),(.081,.091,porcelain),(.080,.114,porcelain),
        (.077,.140,porcelain),(.072,.166,porcelain),(.065,.193,porcelain),
        (.056,.219,porcelain),(.046,.243,porcelain),(.038,.259,porcelain),
        (.034,.270,porcelain),(.033,.278,porcelain),(.034,.285,porcelain),
        (.038,.292,porcelain),(.045,.301,porcelain),(.050,.311,porcelain),
        (.053,.322,porcelain),(.054,.331,porcelain),(.053,.336,porcelain),
        (.051,.339,blue),(.048,.340,porcelain),(.046,.339,porcelain),
        (.045,.336,porcelain),(.045,.329,porcelain),(.043,.318,porcelain),
        (.039,.309,porcelain),(.031,.298,porcelain),(.027,.289,porcelain),
        (.026,.278,porcelain),(.028,.265,porcelain),(.039,.240,porcelain),
        (.049,.216,porcelain),(.058,.190,porcelain),(.065,.164,porcelain),
        (.070,.139,porcelain),(.073,.113,porcelain),(.074,.091,porcelain),
        (.073,.069,porcelain),(.070,.050,porcelain),(.064,.032,porcelain),
        (.056,.021,porcelain),(.048,.017,porcelain),(.038,.016,porcelain),
    ])
    flask.finish()

    # 蛇目盃內底的兩道藍環透過酒面可見。酒面與杯身共用同一物件。
    for i,(u,v) in enumerate(((.109,-.089),(.077,.102)),1):
        a,b = x+u,y+v
        stripe = blue if i==1 else material('酒盃朱線','C33923',.27)
        cup = table_item(group,prefix+f'cup_{i}',('藍緣蛇目盃' if i==1 else '朱緣蛇目盃'),(a,b,z))
        vessel(a,b,z,[
            (.025,0,porcelain),(.029,.004,porcelain),(.029,.011,porcelain),(.043,.017,porcelain),
            (.051,.028,porcelain),(.057,.049,porcelain),(.058,.053,stripe),(.06,.062,porcelain),
            (.06,.066,stripe),(.055,.067,porcelain),(.053,.063,porcelain),(.047,.037,porcelain),
            (.041,.026,porcelain),(.035,.022,porcelain),(.031,.021,porcelain),
            (.026,.021,blue),(.017,.021,porcelain),(.012,.021,blue),(.008,.021,porcelain),
        ])
        # 杯沿的弧形液面保留一小段高光，中央透明以露出杯底藍環。
        rim = ['white' if j in (23,24,25,26,29) else edge for j in range(40)]
        vessel(a,b,z,[(.049,.052,sake),(.051,.054,sake),(.051,.0555,sake),
                      (.0485,.054,rim),(.046,.0538,sake)])
        sake_cup_control(cup.finish(),i)

def watermelon(x,y,z):
    # 瓷盤中心留平，兩片的瓜皮最低點都落在盤面。
    n = 64
    profile = [(.17,.0045),(.2,.008),(.247,.026),(.284,.046),(.29,.051),
               (.291,.055),(.288,.059),(.281,.06),(.25,.046),(.212,.033),(.185,.031)]
    verts = [(x+r*cos(t),y+r*sin(t)*.84,z+h) for r,h in profile for t in (tau*i/n for i in range(n))]
    faces = [tuple(reversed(range(n))),tuple(range(len(verts)-n,len(verts)))]
    for i in range(len(verts)-n):
        j = i+1 if (i+1)%n else i+1-n
        faces.append((i,j,j+n,i+n))
    part.add('cream',verts,faces,True)

    flesh = material('西瓜紅肉','E81F38',.37,grain=(245,245,245))
    nodes = palette[flesh].node_tree.nodes
    nodes['Bump'].inputs['Distance'].default_value = .00013
    for stop,color in zip(nodes['Color Ramp'].color_ramp.elements,('CE1930','FC3240')):
        stop.color = (*rgb(color),1)
    skin = material('西瓜翠皮','19773B',.47)
    stripe = material('西瓜縞紋','165036',.46)
    layers = [(flesh,.030),('coral',.025),('cream',.014),('sage',.007),(skin,0)]
    for side in (-1,1):
        radius,span = (.207,.86) if side>0 else (.212,.996)
        angle = .245 if side>0 else -.072
        half = .038
        def point(u,v,h):
            return (x-side*.049+u*cos(angle)-v*sin(angle),
                    y+side*.085+u*sin(angle)+v*cos(angle),z+.031+radius+h)

        # 各層共用同一組切面邊界，沿球面包住瓜底，避免空心或分層穿插。
        n = 40
        verts,faces,mats = [],[],[]
        def face(m,*indices):
            faces.append(indices)
            mats.append(m)
        prev = None
        steps = 6
        for j in range(steps+1):
            v = half*(2*j/steps-1)
            tip = len(verts)
            verts.append(point(0,v,0))
            rings = []
            for m,inset in layers:
                r = sqrt((radius-inset)**2-v*v)
                ring = []
                for i in (range(n+1) if not inset or j in (0,steps) else (0,n)):
                    ring.append(len(verts))
                    t = span*(2*i/n-1)
                    verts.append(point(r*sin(t),v,-r*cos(t)))
                inner = rings[-1] if rings else None
                if j in (0,steps):
                    for i in range(n):
                        f = (inner[i],ring[i],ring[i+1],inner[i+1]) if inner else (tip,ring[i],ring[i+1])
                        face(m,*(f if j==0 else f[::-1]))
                rings.append(ring)
            if prev:
                old_tip,old_rings = prev
                for end in (0,-1):
                    a,b = old_tip,tip
                    for (m,_),old,new in zip(layers,old_rings,rings):
                        f = (a,b,new[end],old[end])
                        face(m,*(f if end==0 else f[::-1]))
                        a,b = old[end],new[end]
                a,b = old_rings[-1],rings[-1]
                for i in range(n):
                    m = stripe if (i+j//4)%8 in (0,1,2) else skin
                    face(m,a[i],b[i],b[i+1],a[i+1])
            prev = tip,rings
        # 以面指定材質，保持紅肉、白瓤與綠皮之間的頂點相連。
        part.add(flesh,verts,faces)
        part.indices[-len(mats):] = [part.mats.setdefault(m,len(part.mats)) for m in mats]

        # 薄水滴形瓜籽，外緣埋進切面，尖端朝向瓜心。
        def pip(center,across,up,size):
            p,u,v = map(Vector,(center,across,up))
            normal = u.cross(v)
            seed = []
            for k in range(12):
                t = tau*k/12
                offset = v*sin(t)+u*.57*cos(t)*(1-.28*sin(t))
                seed.append(point(*(p+size*offset)))
            seed += [point(*(p+c*normal)) for c in (.0018,-.0018)]
            part.add(ink,seed,[(12,k,(k+1)%12) for k in range(12)]+
                     [(13,(k+1)%12,k) for k in range(12)],True)

        for s in (-1,1):
            for i in range(9):
                t = span*((i-4)*.195+.038*sin(7*i+side+s))
                r = radius*(.55+.06*cos(4*i+side*s))
                a = t+.35*sin(5*i+s)
                pip((r*sin(t),s*half,-r*cos(t)),(cos(a),0,sin(a)),(-sin(a),0,cos(a)),
                    .0076+.001*cos(2*i+side))
            t = s*span
            for i in (-1,0,1):
                r = .112+.016*sin(4*i+side+2*s)
                pip((r*sin(t),i*.021+.004*sin(side+2*i),-r*cos(t)),(0,1,0),(-sin(t),0,cos(t)),.0066)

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

sliding_panels = []

def sliding_panel(group,frame,sign,center,depth,sill,width,height,travel,style):
    # 局部 X 沿滑軌。左右扇前後錯開，拉手也在各自軌道的淨空內。
    side = 'left' if sign>0 else 'right'
    name = frame.name+'_'+side
    panel = Part(group,name,(0,0,0),{'id':name,'label':frame['label']+('左扇' if sign>0 else '右扇'),
                                    'kind':'sliding_panel'})
    jamb = .064
    foot = .108 if style=='glass' else .154
    cap = .063
    w,h = width-2*jamb,height-foot-cap
    mid = foot+h/2
    for s in (-1,1):
        box(beam,s*(width-jamb)/2,0,height/2,jamb,.034,height,.001)
    box(beam,0,0,foot/2,w,.034,foot,.001)
    box(beam,0,0,height-cap/2,w,.034,cap,.001)
    box(mirror if style=='glass' else paper,0,0,mid,w,.009,h,0)
    if style=='paper':
        cols,rows = max(2,round(w/.242)),round(h/.254)
        for i in range(1,cols):
            box(beam,w*(i/cols-.5),0,mid,.018,.024,h,0)
        for j in range(1,rows):
            box(beam,0,0,foot+h*j/rows,w,.026,.018,0)
    # 雙面嵌入式引手，表面只高出門梃 2 mm。
    for s in (-1,1):
        u = -sign*(width-jamb)/2
        for mat,r,a,b in ((gold,.023,.017,.018),(dark,.019,.018,.019)):
            rod(mat,(u,s*a,height*.47),(u,s*b,height*.47),r,n=12)
    ob = panel.finish()
    ob.parent = frame
    ob.location = center,-depth,sill+.002
    ob['travel'] = sign*travel
    driver = ob.driver_add('delta_location',0).driver
    var = driver.variables.new()
    var.name = 'amount'
    var.type = 'SINGLE_PROP'
    var.targets[0].id = frame
    var.targets[0].data_path = '["slide"]'
    driver.expression = f'{sign*travel:.7f}*min(1,max(0,{sign}*amount))'
    sliding_panels.append(ob)

def sliding_bay(group,name,label,x,start,end,z,style='paper',*,window=False,pocket=False,back=False):
    # 以柱內緣為基準。原平面圖的門保留原點與 ID，柱距決定實際面寬。
    item = props.get(name,{'id':name,'label':label,'kind':'window' if window else 'door'})
    center = (start+end)/2
    anchor = item['z']+item['d']/2 if 'z' in item else center
    c = anchor-center if not back else 0
    width = end-start
    h = U-L if z==L else R-U
    sill = .514 if window else .058 if x==9.2 else .031
    head = h-.728
    p = Part(group,name,(0,0,0),item)
    # 小壁上下藏入兩道橫梁，梁外仍看得到木邊。後牆的襖門已有整面漆喰。
    if not back:
        box(wall,c,0,h-.4,width,.088,.312,0)
        if z==U:
            box(wall,c,0,h-.036,width,.088,.072,0)
    if window:
        box(wall,c,0,(sill-.059)/2,width,.088,sill-.059,0)
    bottom = sill-.06 if window else 0.
    box(beam,c,0,(sill+bottom)/2,width,.126,sill-bottom,0)
    box(beam,c,0,head+.046,width,.126,.092,0)
    # 上下導槽及兩側止口遮住 2 mm 運動間隙，不讓門扇穿進固定框。
    for s in (-1,1):
        for level in (sill,head):
            box(post,c,s*.053,level,width,.018,.032,0)
        for edge in (-1,1):
            box(post,c+edge*(width/2-.009),s*.053,(head+sill)/2,.018,.018,head-sill-.032,0)
    for level in (sill,head):
        box(dark,c,0,level,width,.006,.018,0)
    if back:
        for edge in (-1,1):
            box(post,c+edge*(width/2+.023),0,(head+.09)/2,.046,.125,head+.09,0)
    if pocket:
        # 西露台開口較窄，單扇沿露台側的實牆外滑，保留整個門洞。
        for level in (sill,head):
            box(beam,c+width/2,-.096,level+(.04 if level==head else -.015),
                width*2+.06,.074,.08 if level==head else .03,0)
            box(post,c+width/2,-.126,level,width*2+.06,.011,.033,0)
        box(post,c-width/2+.006,-.126,(head+sill)/2,.021,.011,head-sill-.033,0)
    ob = p.finish()
    ob.location = (center,-x,z) if back else (x,-anchor,z)
    ob.rotation_euler.z = 0 if back else pi/2
    ob['slide'] = 0.
    ob.id_properties_ui('slide').update(min=0. if pocket else -1.,max=1.,
        description='0 關閉，1 向右推開' if pocket else '−1 向左推開，0 關閉，1 向右推開')
    if pocket:
        sliding_panel(group,ob,1,c+.012,-.096,sill,width+.02,head-sill-.004,width-.037,style)
    else:
        # 關門時兩扇的中梃交疊 46 mm，開門時疊合在另一扇前後。
        leaf = (width-.004+.046)/2
        travel = width-.004-leaf
        for sign in (1,-1):
            sliding_panel(group,ob,sign,c-sign*travel/2,sign*.022,sill,leaf,head-sill-.004,travel,style)

def sliding_doors():
    for parent,z,spans in (
        (lower,L,((1.9,'bath_slide_door','浴場'),(3.9,'changing_shoji_door','更衣室'),
                  (5.2,'tea_shoji_door','茶室'),(9.2,'stairs_shoji','箱階段'),
                  (13.8,'kitchen_shoji','廚房與玄關'),(16.8,'music_shoji','音樂室'),
                  (W,'music_window','音樂室外窗'))),
        (upper,U,((3.9,'terrace_shoji','西露台'),(8.1,'game_shoji','遊戲室'),
                  (13.3,'study_shoji','書房與寢室'),(16.8,'stargaze_shoji','觀星露台')))):
        prefix = '1f_' if z==L else '2f_'
        group = collection(('一樓' if z==L else '二樓')+' ・ 拉門與門框',parent)
        h = U-L if z==L else R-U
        post_height = h-.25 if z==L else h
        front = 5.33-.075
        for x,key,label in spans:
            name = prefix+key
            start,end = partition_ends[z][x]+.06,front
            if key in ('bath_slide_door','changing_shoji_door'):
                item = props[name]
                joint = item['z']+item['d']
                post_part = Part(group,name+'_post',(x,joint,z))
                box(post,x,joint,z+post_height/2,.117,.096,post_height,0)
                if key=='bath_slide_door':
                    # 浴場南端仍是池畔通道，白牆只補在橫梁之間。
                    a,b = joint+.048,5.4
                    box(wall,x,(a+b)/2,z+h-.4,.088,b-a,.312,0)
                post_part.finish()
                end = joint-.048
                if key=='bath_slide_door':
                    curtain = Part(group,name+'_noren',(x,item['z']+item['d']/2,z))
                    noren(x-.106,curtain.center[1],z,item['d'],True)
                    curtain.finish()
                else:
                    sliding_bay(group,'1f_changing_shoji','更衣室南側',x,joint+.048,front,z)
            if end-start>2.8:
                mid = (start+end)/2
                divider = Part(group,name+'_post',(x,mid,z))
                box(post,x,mid,z+post_height/2,.117,.072,post_height,0)
                divider.finish()
                sliding_bay(group,name+'_south',label+'南側',x,mid+.036,end,z,window=x==W)
                end = mid-.036
                label += '北側'
            sliding_bay(group,name,label,x,start,end,z,'glass' if key=='bath_slide_door' else 'paper',
                        window=x==W,pocket=key=='terrace_shoji')
        if z==U:
            sliding_bay(group,'2f_bedroom_fusuma','寢室襖門',.178,13.42,15.423,z,'plain',back=True)

def export_sliding_doors():
    # GLB 每一扇只有一段局部位移，反向播放即關門；框、門楣和相鄰門片不動。
    for panel in sliding_panels:
        start = panel.location.x
        panel.driver_remove('delta_location',0)
        panel.delta_location.x = 0.
        for frame,offset in ((1,0.),(21,panel['travel'])):
            panel.location.x = start+offset
            panel.keyframe_insert('location',index=0,frame=frame)
        anim = panel.animation_data
        action = anim.action
        action.name = panel.parent.name+('_slide_right' if panel['travel']>0 else '_slide_left')
        anim.action = None
        track = anim.nla_tracks.new()
        track.name = action.name
        track.strips.new(track.name,1,action)
        track.mute = True
        panel.location.x = start

def wooden_tub(x,y,z,w,h):
    # 每片桶板和窄接縫共用一組截面，桶箍沿外壁凸起，不穿入桶內。
    r = .47*w
    angles = [tau*i/20+a for i in range(20) for a in (-.004,.004)]
    boards = [m for i in range(20) for m in (wood[5],wood[3] if i%3==1 else oak)]
    rows = []
    def section(level,offset,mat):
        radius = r*(.81+.19*level/h)+offset
        rows.append((mat,[(x+radius*cos(a),y+radius*sin(a),z+level) for a in angles]))

    section(0,-.005,oak)
    section(.005,0,boards)
    for t in (.2*h,.79*h):
        section(t-.014,0,boards)
        section(t-.011,.010,beam)
        section(t-.008,.013,beam)
        section(t+.008,.013,beam)
        section(t+.011,.010,beam)
        section(t+.014,0,beam)
    # 越過桶口後沿內壁回到底部。木桶與衣籃都保留 3 公分厚的底板。
    section(h-.005,0,boards)
    section(h,-.005,boards)
    section(h,-.018,boards)
    section(h-.005,-.023,boards)
    section(.042,-.023,boards)
    section(.034,-.026,boards)
    section(.030,-.032,oak)
    loft(rows,False)

def buffer_fridge(col,item,x,y,z,w,d):
    # 玻璃門與瓶子以櫃身為父物件，移動整櫃時仍保留各自的原點。
    name = item['id']
    cabinet = Part(col,name,(x,y,z),item)
    enamel = material('冰箱琺瑯','E9EFE6',.31,.09)
    trim = material('冰箱飾條','517589',.33,.42)
    lining = material('冰箱內膽','BCD9D7',.48,light=.21)
    cold = material('冰箱燈管','E3FAFF',.32,light=1.55)
    front = d/2-.012
    # 底座與燈箱之間留出中空的冷藏室。
    box(ink,x,y,z+.033,w-.065,d-.086,.066,.008)
    for level,h in ((.242,.356),(1.614,.212)):
        box(enamel,x,y-.007,z+level,w,d-.014,h,.019)
    box(trim,x,y-.007,z+.411,w,d-.014,.019,.004)
    box(trim,x,y-.007,z+1.516,w,d-.014,.017,.004)
    box(lining,x,y-d/2+.018,z+.964,w-.08,.036,1.088,0)
    inner = d-.061
    for side in (-1,1):
        box(enamel,x+side*(w/2-.021),y-.023,z+.964,.042,d-.046,1.088,.007)
        box(cold,x+side*(w/2-.047),y+.174,z+.963,.012,.015,1.046,0)
    for level in milk_fridge.LEVELS:
        box(steel,x,y-.032,z+level-.012,w-.084,inner-.026,.024,0)
        box(enamel,x,y+front-.073,z+level-.027,w-.084,.026,.054,.003)
    box(cold,x,y+.063,z+1.499,w-.122,.212,.016,0)
    body = cabinet.finish()
    lamp = point(0,.108,1.459,1.25,.2,(.72,.9,1),col)
    lamp.parent = body

    glass = material('冷藏櫃玻璃','C5E8EE',.17)
    pane = palette[glass]
    pane.diffuse_color[3] = .09
    pane.node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value = .09
    pane.surface_render_method = 'BLENDED'
    hinge = w/2-.012
    door_name = name+'_door'
    grip = material('冷藏櫃握把','203F50',.28,.25)
    door = Part(col,door_name,(-hinge,front-.014,.964),
                {'id':door_name,'label':'牛奶冰箱玻璃門','kind':'door'})
    for side in (-1,1):
        box(steel,side*(hinge-.017),front-.024,.964,.034,.02,1.074,.004)
        box(steel,0,front-.024,.964+side*.521,w-.092,.02,.032,.004)
        box(trim,hinge-.019,front-.01,.982+side*.133,.025,.013,.025,0)
    box(grip,hinge-.019,front+.003,.982,.031,.018,.291,.005)
    a,b = hinge-.034,front-.024
    door.add(glass,[(-a,b,.459),(a,b,.459),(a,b,1.469),(-a,b,1.469)],[(3,2,1,0)])
    door_obj = door.finish()
    door_obj.parent = body
    print_mat = milk_fridge.artwork()
    milk_fridge.signage(body,print_mat,front)
    milk_fridge.stock(body,door_obj,print_mat,props['1f_buffer_bench'])

def basket_clothes(col,basket,w):
    # 以籃底為局部座標，整疊衣物共用一個顯示開關。
    name = basket.name+'_clothes'
    clothes = Part(col,name,(0,0,.03),{'id':name,'label':'籃內衣物','kind':'clothes'})
    r = .47*w
    loft([('fog',[(r*f*cos(a),r*f*sin(a),z) for a in (tau*i/24 for i in range(24))])
          for f,z in ((.64,.03),(.73,.08),(.84,.43),(.83,.46),(.77,.48))])

    # 沿前後方向連接摺好的布料截面，兩側順著籃口收窄。
    fold = [(-.98,.68),(-.87,.9),(-.55,1),(-.12,.93),(.4,.98),(.83,.88),
            (1,.65),(.94,.26),(.7,.04),(.28,0),(-.72,.04),(-.98,.16),
            (-1,.31),(-.85,.44),(-.54,.46),(-.86,.5)]
    for side,mat,trim,height in ((-1,'cream','tan',.197),(1,'blue','cream',.17)):
        rows = []
        for t,scale,m in ((-.78,.63,mat),(-.72,.92,mat),(-.56,1,mat),(-.27,1,mat),
                          (0,1,mat),(.25,1,mat),(.43,1,mat),(.46,1,trim),
                          (.5,1,mat),(.57,1,trim),(.69,.94,mat),(.76,.69,mat)):
            y = r*(t-.06*side)
            edge = side*sqrt((r*.86)**2-y*y)
            seam = r*(.065+.045*sin(5*t)+.008*side)
            mid = (edge+seam)/2
            width = abs(edge-seam)/2
            h = height*(1-.32*t*t+.05*sin(8*t+side))
            rows.append((m,[(mid+u*width*scale,y,.48+h*(.5+(v-.5)*scale)) for u,v in fold]))
        loft(rows)
    clothes.finish().parent = basket

def washbasin(x,y,top,w,d):
    # 後緣各層齊牆，只在牆角留 2 mm 截角。前緣與橢圓槽口保留原定位。
    rows = []
    height = .14
    bevel = height/2*.44
    rear = back_wall_face-y
    corner = .002
    for inset,h in ((bevel,-height),(0,bevel-height),(0,-bevel),(bevel,0)):
        a,b = w/2-inset,d/2-inset
        q = bevel*.35 if inset else bevel
        corners = [(-a+corner,rear),(a-corner,rear),(a,rear+corner),(a,b-q),
                   (a-q,b),(-a+q,b),(-a,b-q),(-a,rear+corner)]
        points = []
        for i,n in enumerate((12,1,6,1,12,1,6,1)):
            u,v = corners[i]
            p,t = corners[(i+1)%8]
            points.extend((x+u+(p-u)*j/n,y+v+(t-v)*j/n,top+h) for j in range(n))
        rows.append(('cream',points))

    # 槽壁向內下彎，底部的排水口低於釉面，讓低角度也能看出凹面。
    angles = [tau*(i-16)/40 for i in range(40)]
    for a,b,depth,m in (
        (.221,.135,0,'cream'),(.215,.129,.002,'cream'),
        (.207,.121,.007,basin_glaze),(.194,.108,.024,basin_glaze),
        (.173,.091,.041,basin_glaze),(.142,.073,.052,basin_glaze),
        (.100,.055,.057,basin_glaze),(.023,.023,.060,basin_glaze),
        (.020,.020,.061,steel),(.014,.014,.061,steel),(.012,.012,.066,ink),
    ):
        rows.append((m,[(x+a*cos(t),y+.041+b*sin(t),top-depth) for t in angles]))
    first = len(part.faces)
    loft(rows,False)
    for i in range(first,len(part.faces)):
        part.smooth[i] = part.indices[i]==part.mats[basin_glaze]

def basin_tap(x,y,top,*,kitchen=False):
    # 讓截面沿管軸轉向，彎頭與直管共用頂點，接合處不留端蓋。
    rows = []
    angles = [tau*i/12 for i in range(12)]
    def section(depth,height,tilt,radius):
        rows.append((steel,[(x+radius*cos(a),y+depth+radius*sin(a)*cos(tilt),
                             top+height-radius*sin(a)*sin(tilt)) for a in angles]))

    if kitchen:
        # 底座不跨上水槽翻邊，長管的出水口仍在排水口正上方。
        stem, rise, bend, tip = -.301, .3525, .078, .050
        tube, nozzle = .026, .022
        foot = ((0,.036),(.002,.038),(.010,.038),(.014,.034),(.014,.030),
                (.018,.027),(.026,.026))
        lip = ((.014,.022),(.018,.022),(.020,.020),(.020,.016),(.016,.015))
    else:
        stem, rise, bend, tip = -.131, .19, .046, .027
        tube, nozzle = .020, .018
        foot = ((0,.030),(.002,.032),(.006,.032),(.008,.030),(.008,.023),
                (.011,.021),(.018,.020))
        lip = ((.005,.018),(.007,.0165),(.007,.013),(.004,.012))
    for h,r in foot:
        section(stem,h,0,r)
    steps = 9
    for i in range(steps+1):
        t = pi/2*i/steps
        section(stem+bend*(1-cos(t)),rise-bend*(1-sin(t)),t,tube)
    # 出水口仍對準原來的落水點，末端略收，內縮一圈作為濾網。
    steps = 6
    for i in range(steps+1):
        t = pi/2*i/steps
        section(tip*(sin(t)-1),rise-tip*(1-cos(t)),pi/2+t,nozzle)
    for drop,r in lip:
        section(0,rise-tip-drop,pi,r)
    first = len(part.faces)
    loft(rows,top_faces=[(ink,range(len(angles)))])
    part.smooth[first] = part.smooth[-1] = False

def tatami_linen(tone):
    import numpy as np

    # 交錯的兩片菱紋和兩片細織布共用經緯線，布紋沿座面彎到縫邊。
    name,colors,seed = {
        'zabuton_l': ('苔綠',('858C60','798059','8D956B','6C784C'),125),
        'zabuton_r': ('茶褐',('B38D6B','9A7865','B29984','947569'),126),
        'music_pad': ('若竹',('789C82','638570','86A48D','547B67'),127),
        'engawa_pad': ('茜紅',('B34A42','993739','C25E50','933338'),128),
    }[tone]
    size = 768
    v,u = (np.mgrid[:size,:size].astype(np.float32)+.5)/size
    quadrant = (u>=.5).astype(np.int32)+2*(v>=.5)
    tint = np.array([tuple(bytes.fromhex(c)) for c in colors],dtype=np.float32)
    cloth = tint[quadrant]
    a,b = u*2%1,v*2%1
    diamond = np.maximum(abs((a+b+.5)%1-.5),abs((a-b+.5)%1-.5))
    band = np.clip((.24-abs((diamond*6+.5)%1-.5))*12,0,1)
    twill = np.cos(tau*(u*77+abs((v*26)%1-.5)*3))
    pattern = np.where((quadrant==0)|(quadrant==3),1.09-.30*band,1+.052*twill)

    # 以交替浮沉的紗線和些微粗細差表現棉麻，不沿拼接線切開網格。
    noise = np.random.default_rng(seed)
    warp = u*192+.06*np.sin(v*tau*6)
    weft = v*192+.05*np.sin(u*tau*9)
    over = np.cos(pi*warp)*np.cos(pi*weft)
    fibre = 1+.085*(np.cos(tau*warp)+np.cos(tau*weft))+.13*over
    fibre += noise.normal(0,.045,(size,size))+noise.normal(0,.034,(1,size))+noise.normal(0,.034,(size,1))
    join = np.minimum(abs(u-.5),abs(v-.5))
    rgba = np.ones((size,size,4),dtype=np.float32)
    rgba[:,:,:3] = np.clip(cloth*(pattern*fibre*(1-.13*np.exp(-(join/.0018)**2))/255)[:,:,None],0,1)
    return woven_material(name+'座布團','菱紋棉麻',colors[0],rgba)

def woven_material(name,weave,color,rgba):
    height,width,_ = rgba.shape
    image = bpy.data.images.new(name+' ・ '+weave,width=width,height=height,alpha=False)
    image.pixels.foreach_set(rgba.ravel())
    image.pack()
    key = material(name,color,.91)
    nodes = palette[key].node_tree
    tex = nodes.nodes.new('ShaderNodeTexImage')
    tex.image = image
    tex.location = (-580,240)
    nodes.nodes.active = tex
    shader = nodes.nodes['Principled BSDF']
    nodes.links.new(tex.outputs['Color'],shader.inputs['Base Color'])
    shader.inputs['Sheen Weight'].default_value = .12
    return key

def tatami_zabuton(p,x,y,z,w,d,tone):
    cloth = tatami_linen(tone)
    phase = .38 if tone in ('zabuton_l','music_pad') else 2.17
    # 暖桌兩旁維持方形。音樂室和緣側依原本占地裁布，厚度依短邊調整。
    if tone.startswith('zabuton'):
        w = d = min(w,d)
    thickness = math.sqrt(min(w,d)/.62)
    verts,faces,uv = [],[],[]
    n = 40
    axis = [-cos(pi*i/n) for i in range(n+1)]

    def point(u,v,layer):
        # 邊線中間略收，四角保留布套的尖端。上下兩面在周邊合為一條薄縫。
        corner = abs(u*v)
        edge = .034+.005*corner**5+.002*sin(5*u+phase)*cos(4*v-phase)
        fullness = (1-u*u)*(1-v*v)
        if layer==1:
            pinch = .007*corner**3*min(1,fullness*35)*math.exp(-((abs(u)-abs(v))/.055)**2)
            h = edge+.004+.058*fullness**.32-pinch
        elif layer==-1:
            h = (edge-.004)*max(0,1-(fullness/.52)**.62)**2
        else:
            h = edge+.004*layer
        a = u*(1-.028*(1-v*v)-.009*corner**18)
        b = v*(1-.028*(1-u*u)-.009*corner**18)
        seam = .004*(1-abs(layer))
        verts.append((x+(w*.5+seam)*a,y+(d*.5+seam)*b,z+h*thickness))
        span = .485+.009*layer
        uv.append((.5+span*u,.5-span*v))
        return len(verts)-1

    def panel(layer):
        grid = [[point(u,v,layer) for u in axis] for v in axis]
        for row,nxt in zip(grid,grid[1:]):
            for i in range(n):
                quad = row[i],row[i+1],nxt[i+1],nxt[i]
                faces.append(quad if layer>0 else quad[::-1])
        return (grid[0][:-1]+[row[-1] for row in grid[:-1]]+
                grid[-1][:0:-1]+[row[0] for row in grid[:0:-1]])

    lower,upper = panel(-1),panel(1)
    rim = [(axis[i],axis[0]) for i in range(n)]
    rim += [(axis[n],axis[i]) for i in range(n)]
    rim += [(axis[n-i],axis[n]) for i in range(n)]
    rim += [(axis[0],axis[n-i]) for i in range(n)]
    for ring in ([point(u,v,-.28) for u,v in rim],[point(u,v,.28) for u,v in rim],upper):
        for i in range(len(ring)):
            faces.append((lower[i-1],lower[i],ring[i],ring[i-1]))
        lower = ring
    p.add(cloth,verts,faces,True)
    mesh = p.finish().data
    layer = mesh.uv_layers.new(name='UVMap')
    for loop in mesh.loops:
        layer.data[loop.index].uv = uv[loop.vertex_index]

def study_canvas():
    import numpy as np

    # 上方四分之三是一席的坐面，下面保留一條連續的側布與同色滾邊。
    j,i = np.mgrid[:1024,:768].astype(np.float32)+.5
    u,v = i/768,(j-256)/768
    warp = (i+.2*np.sin(tau*v*7))/4
    weft = (j+.18*np.sin(tau*u*5))/4
    rng = np.random.default_rng(621)
    yarn = 1+.064*(np.cos(warp*tau)+np.cos(weft*tau))+.09*np.cos(pi*warp)*np.cos(pi*weft)
    yarn += rng.normal(0,.038,u.shape)+rng.normal(0,.02,(1,768))+rng.normal(0,.023,(1024,1))
    panel = .5+(v-.5)/.984
    distance = np.minimum(abs(u-panel),abs(u+panel-1))
    stitch = (.5+.5*np.cos(tau*145*u))**2
    seam = 1-.26*np.exp(-(distance/.005)**2)+.23*stitch*np.exp(-(distance/.0018)**2)
    seam += .07*np.exp(-((distance-.008)/.003)**2)-.048*np.exp(-(distance/.021)**2)
    # 拉點周圍的細褶隨布面收緊，保留淺色紗線的起伏。
    r = np.hypot(2*u-1,1-2*panel)
    angle = np.arctan2(1-2*panel,2*u-1)
    folds = (.5+.5*np.cos(13*angle+np.sin(5*angle)+r*3))**5
    seam *= 1-.28*np.exp(-(r/.065)**2)-.12*np.exp(-(r/.275)**2)
    seam *= 1-.11*folds*np.exp(-((r-.25)/.24)**2)
    trim = 1-.21*np.exp(-((j-205)/5)**2)-.12*np.exp(-((j-243)/5)**2)
    color = 'F79A44'
    cloth = np.where((j>256)[:,:,None],list(bytes.fromhex(color)),[237,143,70])
    rgba = np.ones((1024,768,4),dtype=np.float32)
    rgba[:,:,:3] = np.clip(cloth*(yarn*np.where(j>256,seam,trim)/255)[:,:,None],0,1)
    return woven_material('蜜柑橙長坐墊','斜縫帆布',color,rgba)

def study_pad(p,x,y,z,w,d):
    # 一體成形的長墊，兩個拉點共用連續的側圍、底面和滾邊。
    cloth = study_canvas()
    n = 48
    verts,faces,uv = [],[],[]
    def point(u,v,h,inset):
        a = max(0,1-(1-abs(u))*10)
        b = max(0,1-(1-abs(v))*5)
        dx = .10*a*(1-sqrt(1-.5*b*b))
        dy = .20*b*(1-sqrt(1-.5*a*a))
        verts.append((x+(u-math.copysign(dx,u))*(w/2-inset),
                      y+(v-math.copysign(dy,v))*(d/2-inset),z+h))
        return len(verts)-1

    def crown(u,v):
        a = 2*u+1 if u<0 else 2*u-1
        r = math.hypot(a,v)
        angle = math.atan2(v,a)
        rise = ((1-u**8)*(1-v**6))**.48
        pull = .046*math.exp(-(r/.375)**2)+.012*math.exp(-(r/.066)**2)
        crease = .005*math.exp(-((abs(a)-abs(v))/.034)**2)
        ripple = (.5+.5*cos(13*angle+sin(5*angle)+r*3))**5
        crease += .012*ripple*math.exp(-((r-.25)/.24)**2)*min(1,r*6)
        return .184+(.052-pull-crease-.012*math.exp(-(u/.125)**2))*rise

    grid = []
    for j in range(n+1):
        v = 2*j/n-1
        row = []
        for i in range(2*n+1):
            u = i/n-1
            row.append(point(u,v,crown(u,v),.018))
            if i and j:
                faces.append((grid[-1][i-1],grid[-1][i],row[-1],row[-2]))
                uv.extend((a/n,.625-.369*(2*b/n-1)) for a,b in ((i-1,j-1),(i,j-1),(i,j),(i-1,j)))
        grid.append(row)
    last = (grid[0][:-1]+[row[-1] for row in grid[:-1]]+
            grid[-1][:0:-1]+[row[0] for row in grid[:0:-1]])
    border = [(idx%(2*n+1)/n-1,2*(idx//(2*n+1))/n-1) for idx in last]
    top = .246
    for h,inset,bottom in ((.181,.012,.239),(.184,.006,.232),(.182,.002,.228),
                            (.178,.001,.224),(.174,.004,.219),(.173,.010,.212),
                            (.169,.011,.205),(.154,.006,.188),(.128,.002,.164),
                            (.097,0,.134),(.063,.002,.104),(.037,.008,.079),
                            (.017,.019,.059),(.006,.034,.043),(0,.058,.025),(0,.083,.005)):
        ring = []
        for u,v in border:
            tuck = .006*abs(u*v)**14*math.exp(-((h-.15)/.023)**2)
            wave = .0018*sin(19*u+6*v)*cos(13*v-4*u)*sin(h*pi/.184)
            ring.append(point(u,v,h,max(0,inset+tuck+wave)))
        for i in range(6*n):
            a,b = (i-1)/n,i/n
            faces.append((ring[i-1],ring[i],last[i],last[i-1]))
            uv.extend(((a,bottom),(b,bottom),(b,top),(a,top)))
        last,top = ring,bottom
    faces.append(tuple(reversed(last)))
    uv.extend((1+u,.12+.10*v) for u,v in reversed(border))
    p.add(cloth,verts,faces,True)

    # 右側留手指可穿過的弧形提帶，靠樓梯的左側維持平整。
    strap = material('蜜柑橙提帶','CE672D',.87,grain=(190,200,175))
    palette[strap].node_tree.nodes['Bump'].inputs['Distance'].default_value = .00038
    rows = []
    for i in range(25):
        t = (i-12)/12
        cx = x+w/2-.005+.043*(1-t*t)**2
        cz = z+.102-.009*(1-t*t)
        rows.append((strap,[(cx+dx,y+.136*t,cz+dz) for dx,dz in
                     ((.005,.022),(.005,-.022),(.003,-.025),(-.003,-.025),
                      (-.005,-.022),(-.005,.022),(-.003,.025),(.003,.025))]))
    loft(rows)
    mesh = p.finish().data
    layer = mesh.uv_layers.new(name='UVMap')
    # Part.add 會翻轉各面的頂點順序，紋理座標須同步翻轉。
    for face in mesh.polygons:
        if face.loop_start>=len(uv):
            break
        for i,coord in zip(reversed(face.loop_indices),uv[face.loop_start:face.loop_start+face.loop_total]):
            layer.data[i].uv = coord

def lounger_knit(tuft_u,tuft_v):
    import numpy as np

    name = '露台灰綠針織'
    if name in palette:
        return name

    # 錯開半針的粒狀紗圈，讓近看可見粗織顆粒，遠看仍是柔和的單色布。
    size = 1024
    v,u = (np.mgrid[:size,:size].astype(np.float32)+.5)/size
    noise = np.random.default_rng(305)
    x = u*108+.10*np.sin(19*v+13*u)+.04*np.sin(78*v)
    y = v*104+.10*np.sin(22*u-11*v)+.05*np.sin(71*u)
    pile = np.zeros_like(x)
    for j in (-1,0,1):
        row = np.floor(y)+j
        a = (x+.5*row)%1-.5
        b = y-row-.5+.42*a*a
        loop = np.clip(1-(a/.54)**2-(b/.63)**2,0,1)
        pile = np.maximum(pile,np.sqrt(loop)*(1-.23*a+.20*b))
    fibre = .60+.56*pile+.049*np.sin(tau*(3*x-2*y))+noise.normal(0,.059,x.shape)
    # 拉點與絎縫邊緣保留柔和的內側陰影，避免縮小時消失。
    a,b = abs(2*u-1)-tuft_u,abs(2*v-1)-tuft_v
    valley = np.exp(-(a/.088)**2)+np.exp(-(b/.088)**2)
    knot = np.exp(-(a*a+b*b)/.004)
    fold = (.5+.5*np.cos(8*np.arctan2(a,b)+4*np.hypot(a,b)))**6
    fibre *= 1-.115*valley-.21*knot-.085*fold*np.exp(-(a*a+b*b)/.018)
    color = 'A5BDB1'
    rgba = np.ones((size,size,4),dtype=np.float32)
    rgba[:,:,:3] = np.clip((fibre/255)[:,:,None]*list(bytes.fromhex(color)),0,1)
    cloth = woven_material(name,'粒紋絎縫',color,rgba)
    tree = palette[cloth].node_tree
    tex = tree.nodes.active
    bump = tree.nodes.new('ShaderNodeBump')
    bump.location = (-320,-80)
    bump.inputs['Strength'].default_value = .36
    bump.inputs['Distance'].default_value = .0016
    tree.links.new(tex.outputs['Color'],bump.inputs['Height'])
    tree.links.new(bump.outputs['Normal'],tree.nodes['Principled BSDF'].inputs['Normal'])
    tree.nodes.active = tex
    return cloth

def lounger_pad(col,chair):
    name = chair.name+'_pad'
    pad = Part(col,name,(0,0,0),{'id':name,'label':chair['label']+' 坐墊','kind':'cushion'})
    phase = .4 if chair.name.endswith('_l') else 2.3
    # 表面和底面在最寬處共用一圈頂點。座墊從木板平面向外鼓起，四角圓收。
    n = 60
    verts,faces,uv = [],[],[]
    axis = [sin(pi*(i/n-.5)) for i in range(n+1)]
    rise = .067
    tuft = 3*n//5
    # 按布面弧長分配紗圈，避免包覆前緣的織紋被拉長。
    def spacing(radius):
        profile = [(radius*q,rise*(1-q**8)**.43) for q in axis]
        lengths = [0]
        for a,b in zip(profile,profile[1:]):
            lengths.append(lengths[-1]+math.dist(a,b))
        return [2*length/lengths[-1]-1 for length in lengths]
    warp,weft = spacing(.364),spacing(.321)

    def point(i,j,top):
        u,v = axis[i],axis[j]
        a,b = max(0,(abs(u)-.7)/.3),max(0,(abs(v)-.66)/.34)
        x = .364*(u-math.copysign(.30*a*(1-sqrt(1-.5*b*b)),u))
        y = .321*(v-math.copysign(.34*b*(1-sqrt(1-.5*a*a)),v))
        # 四個拉點將同一片坐面收成九個軟格，收褶延伸到側面。
        du,dv = abs(u)-axis[tuft],abs(v)-axis[tuft]
        gx,gy = math.exp(-(du/.135)**2),math.exp(-(dv/.135)**2)
        x *= 1-.026*gy*u**6
        y *= 1-.027*gx*v**6
        edge = .042-.006*(gx*v**6+gy*u**6)+.0014*sin(8*u+4*v+phase)
        full = (1-u**8)*(1-v**8)
        if top:
            r = math.hypot(du,dv)
            tuck = .015*math.exp(-(r/.061)**2)
            fold = (.5+.5*cos(8*math.atan2(du,dv)+phase+5*r))**5
            tuck += .0035*fold*math.exp(-((r-.11)/.083)**2)*min(1,r*15)
            h = edge+(rise-.019*(gx+gy)-tuck-.006*(1-u*u)*(1-v*v))*full**.43
        else:
            h = edge*max(0,1-(full/.76)**.47)**2
        verts.append((x,y,h))
        s = warp[i]+.65*v**12*(u-warp[i])
        t = weft[j]+.65*u**12*(v-weft[j])
        uv.append((.5+.49*s,.5-.49*t))
        return len(verts)-1

    upper = [[point(i,j,True) for i in range(n+1)] for j in range(n+1)]
    lower = [[upper[j][i] if i in (0,n) or j in (0,n) else point(i,j,False)
              for i in range(n+1)] for j in range(n+1)]
    for grid in (upper,lower):
        for row,nxt in zip(grid,grid[1:]):
            for i in range(n):
                quad = row[i],row[i+1],nxt[i+1],nxt[i]
                faces.append(quad if grid is upper else quad[::-1])
    pad.add(lounger_knit(.98*warp[tuft],.98*weft[tuft]),verts,faces,True)
    cushion = pad.finish()
    layer = cushion.data.uv_layers.new(name='UVMap')
    for loop in cushion.data.loops:
        layer.data[loop.index].uv = uv[loop.vertex_index]
    cushion.parent = chair
    cushion.location = 0,-.088,.412

def basket_radius(h):
    # 水滴籃下半部為橢球，上半部逐漸收尖，腰部切線連續。
    if h<1.08:
        return sqrt(max(0,1-((1.08-h)/.569)**2))
    return 1-((h-1.08)/.93)**2.52

def wicker_chair(col,item,x,y,z):
    name = item['id']
    stand = Part(col,name,(x,y,z),item)
    link = material('吊鏈 ・ 古銅','B58044',.32,.63)
    rim = material('吊籃 ・ 燻竹包邊','8E502D',.51)
    ribs = material('吊籃 ・ 栗木藤芯','93562F',.56)
    cane = [material('飴色藤條'+str(i),tone,.55)
            for i,tone in enumerate(('C68B53','B97C43','D59C60'))]
    center = Vector((x,y,z))

    def sweep(mat,points,r,axis,closed=False,n=8):
        vs,fs = [],[]
        path = [Vector(p) for p in points]
        count = len(path)
        for i,p in enumerate(path):
            a = path[i-1] if i or closed else p
            b = path[(i+1)%count] if i+1<count or closed else p
            tangent = (b-a).normalized()
            u = tangent.cross(Vector(axis)).normalized()
            v = tangent.cross(u)
            for j in range(n):
                t = tau*j/n
                vs.append(p+r*(cos(t)*u+sin(t)*v)+center)
                if i+1<count or closed:
                    k,l = i*n+j,i*n+(j+1)%n
                    fs.append((k,l,(l+n)%(count*n),(k+n)%(count*n)))
        if not closed:
            fs.extend([tuple(reversed(range(n))),tuple(range(len(vs)-n,len(vs)))])
        part.add(mat,vs,fs,True)

    # 低矮的底圈由橫桿承接弧形立柱，吊點對齊籃心。
    sweep(beam,[(.542*cos(i*tau/72),.542*sin(i*tau/72),.0243) for i in range(72)],
          .024,(0,0,1),True,12)
    # 立柱偏向一側，保留吊籃向庭園的開口。
    yaw = math.radians(15)

    def support(a,b,h):
        return a*cos(yaw)-b*sin(yaw),a*sin(yaw)+b*cos(yaw),h
    axis = support(1,0,0)
    sweep(beam,[support(side,-.284,.025) for side in (-.461,.461)],.019,support(0,1,0),n=10)

    def arm(t):
        q = 1-t
        return support(0,-.284*q**3-3*1.153*q*q*t-3*1.021*q*t*t+.038*t**3,
                .029*q**3+3*1.055*q*q*t+3*2.137*q*t*t+2.355*t**3)
    sweep(beam,[arm(i/44) for i in range(45)],.027,axis,n=12)
    sweep(beam,[support(0,-.54,.025),arm(.093)],.017,axis)
    ball(beam,*(center+Vector(arm(1))),.027,n=12)
    cyl(link,x,y,z+2.324,.014,.038)

    # 上扣固定在支架，以下六環及藤籃共用鉸點，沿局部 X 軸可前後擺動。
    spacing = .0404

    def chain_link(j):
        a = .13+j*pi/2
        loop = []
        for side in (1,-1):
            for i in range(9):
                t = pi*i/8
                u = side*.012*cos(t)
                h = 2.049+spacing*j+side*(.013+.012*sin(t))
                loop.append((u*cos(a),u*sin(a),h))
        sweep(link,loop,.0043,(-sin(a),cos(a),0),True,6)

    chain_link(6)
    support_obj = stand.finish()
    pivot = 2.049+5.5*spacing
    key = name+'_basket'
    cradle = Part(col,key,(x,y,z+pivot),{'id':key,'label':'藤編吊椅 吊籃','kind':'basket'})
    for j in range(6):
        chain_link(j)
    cyl(rim,x,y,z+2.003,.034,.044,.021,n=18)
    cyl(link,x,y,z+2.031,.013,.027)

    # 同一個開口角控制包邊及每根橫藤的終點。底部向前伸，靠近吊鏈處收窄。
    low,high = .679,2.01

    def angle(h):
        return math.asin(min(1,.092+.908*((high-h)/(high-low))**4))

    def point(h,a,offset=0):
        radius = basket_radius(h)
        return ((.594*radius+offset)*cos(a),(.551*radius+offset)*sin(a),h)

    def lip(t):
        h = low+(high-low)*t*t
        a = angle(h)
        return point(h,pi-a if t<0 else a)
    # 依弧長分布三股編藤，讓前沿與兩側的纏繞間距一致。
    edge = [Vector(lip(i/160)) for i in range(-160,161)]
    sweep(rim,edge[::4],.022,(0,1,0),n=10)
    braids = [[],[],[]]
    length = 0
    for i,p in enumerate(edge):
        if i:
            length += (p-edge[i-1]).length
        tangent = (edge[min(i+1,320)]-edge[max(i-1,0)]).normalized()
        u = tangent.cross(Vector((0,1,0))).normalized()
        v = tangent.cross(u)
        for j,strand in enumerate(braids):
            t = tau*(length/.176+j/3)
            strand.append(p+.021*(cos(t)*u+sin(t)*v))
    for strand,tone in zip(braids,cane):
        sweep(tone,strand,.009,(0,1,0),n=6)

    heights = [1.08-.569*cos(i*pi/28) for i in range(1,15)]
    heights.extend(1.08+.93*i/16 for i in range(1,17))
    for j in range(11):
        a = -pi*j/10
        sweep(ribs,[point(h,a) for h in heights],.009,(sin(a),-cos(a),0),n=6)
    for j in range(25):
        h = low+.012+j*.053
        a = angle(h)
        n = max(16,round(32*basket_radius(h)))
        row = [point(h+(sin(pi*i/n)**2)*.006,a-(pi+2*a)*i/n,.002) for i in range(n+1)]
        sweep(cane[j%3],row,.006,(0,0,1),n=6)

    # 由底心放射的藤條承托坐面，在開口前端向上折回包邊。
    cyl(rim,x,y,z+.521,.092,.016,n=32)
    for j in range(64):
        a = tau*j/64
        end = low+.012
        if sin(a)>.092:
            end = high-(high-low)*((sin(a)-.092)/.908)**.25
        t = math.acos((1.08-end)/.569)
        n = 7 if end<.72 else 11
        path = [point(1.08-.569*cos(.151+(t-.151)*i/n),a) for i in range(n+1)]
        sweep(cane[j%3],path,.007,(sin(a),-cos(a),0),n=5)
    for h in (.555,.600,.648):
        sweep(ribs,[point(h,tau*i/48) for i in range(48)],.006,(0,0,1),True,6)

    # 頭枕後方的兩道環藤固定在直肋上，和籃身一起懸吊。
    for h in (1.302,1.335):
        sweep(rim,[point(h,-pi/2+.641*i/16,-.015) for i in range(-16,17)],.011,(0,0,1))
    for side in (-1,1):
        for k in range(-1,2):
            a = -pi/2+side*.594+k*.026
            sweep(cane[0],[point(h,a,-.015) for h in (1.282,1.358)],.009,(1,0,0))

    basket = cradle.finish()
    basket.parent = support_obj
    basket.location = 0,0,pivot
    chair_upholstery(col,basket,name)

def chair_fabric():
    import numpy as np

    # 同一批暖灰亞麻布用在整套軟墊上。細紗與少量粗節在各方向都能平鋪。
    n = 512
    y,x = (np.mgrid[:n,:n].astype(np.float32)+.5)*(tau/n)
    rng = np.random.default_rng(9487)
    warp = np.sin(124*x+.41*np.sin(6*y)+.17*np.sin(13*y))
    weft = np.cos(116*y+.64*np.cos(9*x)+.26*np.cos(4*x))
    fleck = rng.normal(0,.044,(n,n))+rng.normal(0,.013,(n,1))+rng.normal(0,.012,(1,n))
    weave = .018*(warp+weft)+.024*warp*weft+.008*np.sin(5*x+np.sin(3*y))
    color = 'BDB6AC'
    base = np.array(list(bytes.fromhex(color)),dtype=np.float32)
    rgba = np.ones((n,n,4),dtype=np.float32)
    rgba[:,:,:3] = np.clip(base*(1+weave+fleck)[:,:,None]/255,0,1)
    return woven_material('吊椅 ・ 燕麥灰','水洗亞麻',color,rgba)

def chair_upholstery(col,basket,prefix):
    fabric = chair_fabric()
    welt = material('吊椅 ・ 同色嵌繩','ABA399',.90)

    def panel(suffix,label):
        name = prefix+suffix
        return Part(col,name,(0,0,0),{'id':name,'label':'藤編吊椅 '+label,'kind':'cushion'})

    def finish(piece,uv,z):
        obj = piece.finish()
        layer = obj.data.uv_layers.new(name='UVMap')
        for loop in obj.data.loops:
            layer.data[loop.index].uv = uv[loop.vertex_index]
        obj.parent = basket
        obj.location = 0,0,z-basket.location.z
        return obj

    # 坐墊獨立收底、包邊。前緣較高，兩旁壓低承托扶墊，後方貼合腰靠。
    seat = panel('_pad','燕麥灰坐墊')
    profile = [
        (.11,.530),(.21,.543),(.32,.571),(.41,.596),(.49,.633),(.56,.657),
        (.62,.680),(.66,.705),(.70,.732),(.736,.761),(.754,.778),(.761,.791),
        (.763,.798),(.763,.802),(.755,.809),(.740,.815),(.717,.819),(.688,.821),
        (.65,.822),(.60,.821),(.55,.818),(.49,.816),(.43,.815),(.365,.811),
        (.30,.808),(.23,.806),(.15,.804),(.074,.803),
    ]
    rows,uv = [],[]
    n = 128
    for k,(r,h) in enumerate(profile):
        row = []
        for i in range(n):
            a = tau*i/n
            u,v = cos(a),sin(a)
            front,rear = max(0,v),max(0,-v)
            top = min(1,max(0,(k-7)/8))
            center = max(0,1-(r/.5)**2)**2 if k>17 else 0
            height = h+.062*center
            height += (.037+.074*front**4-.054*rear**2)*top*(1-center)
            radius = r+.098*front**4*min(1,max(0,(k-8)/5))*min(1,(r/.65)**2)
            radius += .06*u**6*min(1,max(0,(k-8)/4))*min(1,(r/.7)**2)
            fold = (.5+.5*cos(23*a+1.4*sin(7*a)+.105*k))**4
            gather = front**3*fold*math.exp(-((k-17)/6)**2)
            radius -= .024*gather
            row.append((.594*radius*u,.551*radius*v,height-.021*gather-.53))
        rows.append((welt if k==13 else fabric,row))
    loft(rows)
    # 布紋順著外緣翻到下方。
    lengths = [.044]*n
    for k in reversed(range(len(rows))):
        for i in range(n):
            if k<len(rows)-1:
                lengths[i] += (Vector(rows[k][1][i])-Vector(rows[k+1][1][i])).length
        uv.append([(.5+1.09*r*cos(tau*i/n),.5-1.09*r*sin(tau*i/n)) for i,r in enumerate(lengths)])
    finish(seat,[coord for ring in reversed(uv) for coord in ring],.53)

    # 左右扶墊各自沿藤籃弧線放樣。底面稍平，內側飽滿，前端漸低。
    def bolster(side,key,label):
        piece = panel('_arm_'+key,'燕麥灰'+label+'扶墊')
        section = [
            (-.08,0),(.085,.001),(.125,-.001),(.165,-.001),(.205,.003),(.34,.004),(.60,.032),(.76,.087),(.89,.18),(.96,.31),
            (1,.46),(.99,.59),(.94,.71),(.85,.82),(.72,.90),(.54,.962),
            (.32,.993),(.18,.999),(.145,1.004),(.105,1.004),(.07,.999),(-.18,.981),(-.43,.924),(-.65,.833),(-.83,.719),
            (-.95,.589),(-1,.45),(-.996,.317),(-.94,.196),(-.84,.104),
            (-.68,.043),(-.50,.013),(-.30,.003),
        ]
        rows,uv = [],[]
        cx,cy,cz = side*.404,-.028,.958
        seams = (section.index((.125,-.001)),section.index((.145,1.004)))
        # 分別計算內、外兩片布在橫截面上的弧長，避免頂部織紋被拉長。
        arc = [0.]
        for (b,f),(bn,fn) in zip(section,section[1:]+section[:1]):
            arc.append(arc[-1]+math.hypot(.118*(bn-b),.21*(fn-f)))
        width_uv = []
        outer = arc[seams[1]]-arc[seams[0]]
        for length in arc[:-1]:
            offset = (length-arc[seams[0]])%arc[-1]
            progress = offset/outer if offset<=outer else (arc[-1]-offset)/(arc[-1]-outer)
            width_uv.append(.32*(progress-.5))
        segments = 32
        for j in range(segments+1):
            # 兩端保留小端面，避免所有放樣線收斂成單點。
            t = -cos(pi*(j+.075)/(segments+.15))
            a = -.044+.636*t
            width = (1-t**6)**.37
            full = .210-.041*t
            height = full*(1-t**8)**.37
            bottom = .85975+.073*max(0,sin(a))**4-.053*min(0,sin(a))**2
            mid = bottom+.19*(full-height)+.5*height
            row,coords = [],[]
            for (b,f),distance in zip(section,width_uv):
                z = mid+height*(f-.5)
                r = .711+.203*b*width+.125*(f-.5)*width
                fold = (.5+.5*cos(14*t+1.2*sin(9*t)+2*f))**4
                r -= .016*b*fold*width*sin(pi*f)
                z -= .006*fold*width*f**3
                row.append((side*.594*r*cos(a)-cx,.551*r*sin(a)-cy,z-cz))
                # 兩片布從滾邊向內展開，在圓頭逐漸縮短紗線，避免紋理向端點放射。
                along = .31*t+.12*t*(1-width)
                across = distance*width
                coords.append((.5+along,.5+across))
            if side>0:
                row.reverse()
                coords.reverse()
            rows.append((fabric,row))
            uv.extend(coords)
        loft(rows)
        # 沿扶墊內、外兩片布的縫合線嵌入與腰靠相同的窄滾邊。
        piping = piece.mats.setdefault(welt,len(piece.mats))
        for k in seams:
            column = len(section)-2-k if side>0 else k
            for j in range(len(rows)-1):
                piece.indices[1+len(section)*j+column] = piping
        obj = finish(piece,uv,cz)
        obj.location.x,obj.location.y = cx,-cy
        # 兩端的小封口各自平面展開。
        layer = obj.data.uv_layers.active
        for face in obj.data.polygons:
            if len(face.vertices)>4:
                for index in face.loop_indices:
                    i = obj.data.loops[index].vertex_index%len(section)
                    b,f = section[-1-i if side>0 else i]
                    layer.data[index].uv = (.5+.007*b,.493+.014*f)

    bolster(-1,'l','左')
    bolster(1,'r','右')

    def pillow(suffix,label,span,bottom,height,thickness):
        piece = panel(suffix,label)
        head = suffix=='_head'
        n = 24 if head else 32
        axis = [-cos(pi*i/n) for i in range(n+1)]
        verts,faces,uv = [],[],[]

        def point(u,v,side):
            corner = abs(u*v)
            full = max(0,(1-u*u)*(1-v*v))
            a = span*u*(1-.042*v*v-.073*corner**8)
            t = .5+.5*v*(1-.042*u*u-.078*corner**8)
            h = bottom+height*t+.010*v*(1-u*u)*(1 if head else max(v,0))
            if abs(side)<1:
                h += .003*v
            # 外側貼籃，內側平順隆起。布邊只有細小的自然起伏。
            reach = basket_radius(h)-(.056 if head else .026)
            fullness = full**.39
            r = reach-thickness*(1+side*fullness)-.008*side
            if not head:
                r -= .046*(1-t)**8
            r += .004*sin(7*u+3*v)*abs(u)**4*abs(v)
            # 輕微的縱向布褶從布邊淡出，靠背中央保持平整。
            r += .099*(.5+.5*sin(14*u+.6*sin(8*u)+v))**4*abs(v)**1.2*max(side,0)*fullness
            verts.append((.594*r*sin(a),-.551*r*cos(a),h-bottom-height/2))
            uv.append((.5+.49*u,.5+.49*v))
            return len(verts)-1

        def surface(side):
            grid = [[point(u,v,side) for u in axis] for v in axis]
            for row,nxt in zip(grid,grid[1:]):
                for i in range(n):
                    face = row[i],nxt[i],nxt[i+1],row[i+1]
                    faces.append(face if side>0 else face[::-1])
            return grid[0][:-1]+[r[-1] for r in grid[:-1]]+grid[-1][:0:-1]+[r[0] for r in grid[:0:-1]]

        front,rear = surface(1),surface(-1)
        panels = len(faces)
        rim = ([(t,-1) for t in axis[:-1]]+[(1,t) for t in axis[:-1]]+
               [(-t,1) for t in axis[:-1]]+[(-1,-t) for t in axis[:-1]])
        for band in ([point(u,v,0) for u,v in rim],rear):
            for i in range(len(band)):
                faces.append((front[i-1],front[i],band[i],band[i-1]))
            front = band
        piece.add(fabric,verts,faces,True)
        piping = piece.mats.setdefault(welt,len(piece.mats))
        piece.indices[panels:] = [piping]*(len(faces)-panels)
        finish(piece,uv,bottom+height/2)

    pillow('_back','燕麥灰腰靠',.881,.8246,.377,.242)
    pillow('_head','燕麥灰頭枕',.56,1.228,.216,.171)

def cat_weight(start,end,value):
    t = min(1,max(0,(value-start)/(end-start)))
    return t*t*(3-2*t)

def cat_support(x,y):
    # 橘貓與坐墊共用同一承重曲面。座標以墊心為原點，朝庭園為 Blender 的 -Y。
    r = math.hypot(x/.37,y/.304)
    front = cat_weight(.08,-.18,y)
    cheek = cat_weight(-.03,-.16,x)*cat_weight(.94,.60,r)
    rim = (.058-.017*front)*cat_weight(.36+.13*front,.825,r)
    return .053+rim+(.024*cheek*(1-.54*front)+.008*front)*cat_weight(.93,.63,r)

def cat_rest_position(x,y,z):
    # 原網格的頭、前腳和尾巴連在一起。沿頸部逐步轉動頭部，保留身前的尾尖。
    w = cat_weight
    for _ in range(5):
        neck = w(.014,-.138,x)*w(.21,.025,y)*w(-.077,.077,z+.97*(y+.1))
        neck *= 1-w(-.045,-.15,y)*w(.127,.051,z)
        u,v,h = x+.155,y+.012,z-.16
        a,b,c = (math.radians(angle)*neck/5 for angle in (27,-15,-9))
        u,h = u*cos(a)+h*sin(a),h*cos(a)-u*sin(a)
        v,h = v*cos(b)-h*sin(b),v*sin(b)+h*cos(b)
        u,v = u*cos(c)-v*sin(c),v*cos(c)+u*sin(c)
        x,y,z = u-.155,v-.012,h+.16
    x += .031*w(-.206,-.325,x)
    head = w(.014,-.117,x)*w(.174,.05,y)
    y -= .006*head*w(.04,.16,z)
    z -= .033*head*w(.035,.165,z)
    # 背脊和後腿放低，腰側略向外舒展，尾巴沿前爪外側環抱。
    body = w(-.16,.018,x)
    z -= .056*body*w(.012,.3,z)
    z -= .029*w(-.024,.163,x)*w(-.14,.05,y)
    z -= .021*w(-.05,-.16,y)*w(.1,.25,z)*w(-.09,.011,x)
    x += .012*body*w(-.06,.245,x)
    tail = w(-.08,-.148,y)*w(-.01,-.123,x)*w(.145,.106,z)
    y -= .011*tail
    z += .012*tail*w(.04,.099,z)
    # 緩和腹部接觸面的曲率，物件原點留在腹部下方。
    surface = cat_support(x,y)
    gap = .005*math.log1p(math.exp((z+.039-surface)/.005))
    return x,y,surface-.053+gap

def cat_face(mesh):
    import bmesh
    from mathutils.bvhtree import BVHTree

    # 合併貼圖接縫處的重複頂點，再依新姿勢重算平滑法線，保留原本的 UV。
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm,verts=bm.verts[:],dist=.00001)
    for f in bm.faces:
        f.smooth = True
    skin = BVHTree.FromBMesh(bm)
    brown = len(mesh.materials)
    mesh.materials.append(palette[material('橘貓閉眼線','643426',.75)])
    mesh.materials.append(palette[material('橘貓鼻尖','C16F63',.58)])
    # 以鼻尖為基準，從臉部正面投射，將細節貼在臉頰的弧面上。
    front = Vector((0,-1,.62)).normalized()
    up = Vector((0,.62,1)).normalized()
    nose = Vector((-.16267,-.09167,.11123))
    def skin_point(u,v,depth):
        start = nose+Vector((u*.001,0,0))+up*(v*.001)+front*.3
        point = skin.ray_cast(start,-front)[0]
        return point+front*(depth*.001)

    def detail(rows,index):
        rings = [[bm.verts.new(p) for p in row] for row in rows]
        def face(verts):
            f = bm.faces.new(verts)
            f.material_index = index
            f.smooth = True
        face(rings[0][::-1])
        for a,b in zip(rings,rings[1:]):
            for i in range(len(a)):
                face((a[i-1],a[i],b[i],b[i-1]))
        face(rings[-1])

    # 眼瞼沿二次曲線收尖，鼻下只留一道短線。下列尺寸皆為毫米。
    for a,b,c,width in (
        ((-61,25.7),(-52.3,7),(-32,6.3),1.9),
        ((-17.3,45),(.7,43.7),(9.7,63.3),1.9),
        ((4,-5),(6,-7.7),(9,-11),.68),
    ):
        a,b,c = map(Vector,(a,b,c))
        rows = []
        for i in range(21):
            t = i/20
            p = (1-t)**2*a+2*t*(1-t)*b+t*t*c
            tangent = ((1-t)*(b-a)+t*(c-b)).normalized()
            r = width*(.06+.94*sin(pi*t)**.66)
            rows.append([skin_point(p.x+r*cos(j)*tangent.y,p.y-r*cos(j)*tangent.x,.12+.65*r*sin(j))
                         for j in (tau*k/10 for k in range(10))])
        detail(rows,brown)
    rows = []
    for scale,h in ((.84,-2),(1,.4),(.93,1.8),(.75,2.7),(.39,3.3),(.08,3.5)):
        row = []
        for i in range(30):
            t = tau*i/30
            u = scale*(11*cos(t)+1.33*sin(2*t))
            v = scale*(7*sin(t)+1.67*cos(2*t))
            row.append(skin_point(.78*u-.625*v,.625*u+.78*v,h))
        rows.append(row)
    detail(rows,brown+1)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()

def cat_pad(col,x,y,z):
    name = '1f_cat_pad'
    pad = Part(col,name,(x,y,z),{'id':name,'label':'緣側貓咪坐墊','kind':'cushion'})
    cloth = material('青綠貓墊棉布','518D88',.88,grain=(186,186,146))
    palette[cloth].node_tree.nodes['Bump'].inputs['Distance'].default_value = .00042
    piping = material('貓墊深青包邊','2F5D60',.82)
    silk = material('貓墊米色棉線','FFE5B5',.82)
    n = 144
    # 環繞橢圓墊的車線順著布面起伏，墊心壓低以承托蜷睡的身體。
    rows = []
    profile = [
        (.42,0,cloth),(.66,.002,cloth),(.81,.01,cloth),(.92,.027,cloth),
        (.967,.046,cloth),(.979,.054,cloth),(.98,.058,piping),(.996,.06,piping),
        (1,.064,silk),(.993,.068,silk),(.975,.07,piping),(.961,.082,cloth),
        (.929,.098,cloth),(.883,.11,cloth),(.853,.114,cloth),
        (.844,.113,[silk if j%2 else cloth for j in range(n)]),(.827,.116,cloth),
    ]
    profile.extend((i/50,None,cloth) for i in range(40,2,-1))
    for r,h,m in profile:
        row = []
        for j in range(n):
            t = tau*j/n
            u,v = .37*r*cos(t),.304*r*sin(t)
            if h is None:
                level = cat_support(u,-v)
            else:
                gather = (.5+.5*cos(18*t+.9*sin(5*t)+r))**6
                fold = .003*sin(5*t)+.002*cos(9*t)-.006*gather
                level = h+cat_weight(.054,.11,h)*(fold-.017*cat_weight(.08,-.18,-v))
            row.append((x+u,y+v,z+level))
        rows.append((m,row))
    loft(rows)
    pad.finish()

def sleeping_cat(col,item,x,y,z):
    # Mint 的 Sleeping Curled Cat（CC0）。原始 GLB 留在本地，設計檔也內嵌網格與貼圖。
    source = ROOT/'models/pet-house/sources/sleeping-curled-cat.glb'
    name = item['id']
    if source.is_file():
        bpy.ops.import_scene.gltf(filepath=str(source),import_pack_images=True)
        cat, = bpy.context.selected_objects
        if cat.data.has_custom_normals:
            bpy.ops.mesh.customdata_custom_splitnormals_clear()
        for group in list(cat.users_collection):
            group.objects.unlink(cat)
        mesh = cat.data
        # 此模型以 +X 朝上。先轉正身體，再依墊面調整睡姿。
        basis = Matrix(((0,1,0),(0,0,1),(1,0,0)))
        for axis,angle in (('X',21),('Y',-8),('Z',24)):
            basis = Matrix.Rotation(math.radians(angle),3,axis) @ basis
        mesh.transform((basis*.3).to_4x4())
        low = Vector(min(v.co[i] for v in mesh.vertices) for i in range(3))
        high = Vector(max(v.co[i] for v in mesh.vertices) for i in range(3))
        mesh.transform(Matrix.Translation((-(low.x+high.x)/2,-(low.y+high.y)/2,-low.z)))
        for vertex in mesh.vertices:
            vertex.co = cat_rest_position(*vertex.co)
        cat_face(mesh)
        mesh.name = name
        mesh['source'] = 'https://mint.gg/free-3d-models/sleeping-curled-cat'
        mesh['license'] = 'CC0-1.0'
        mat = mesh.materials[0]
        mat.name = '橘虎斑 ・ 毛色'
        mat.diffuse_color = (*rgb('EEA65C'),1)
        nodes = mat.node_tree.nodes
        nodes.active = nodes['Principled BSDF'].inputs['Base Color'].links[0].from_node
        for node in nodes:
            if node.type=='TEX_IMAGE':
                node.image.name = '橘虎斑 ・ '+node.image.name
        cat.select_set(False)
    else:
        # 從版控內的設計檔離線重建時，沿用已轉正並調好尺寸的橘貓。
        with bpy.data.libraries.load(str(ROOT/'docs/design/pet-house-diorama.blend')) as (_,data):
            data.meshes = [name]
        mesh = data.meshes[0]
        if not mesh or mesh.get('license')!='CC0-1.0':
            raise ValueError(f'缺少橘貓模型 {source.name}')
        cat = bpy.data.objects.new(name,mesh)
    cat.name = name
    col.objects.link(cat)
    # 墊心高 53 mm，另留 0.08 mm 給曲面三角化的誤差。
    cat.location = x,-y,z+.05308
    for key,value in item.items():
        cat[key] = value
    cat_pad(col,x,y,z)

def soundboard_inlay(m,depth,outline,thickness=.002):
    # 從琴身正面看順時針繞行；薄片背面稍微嵌入面板。
    if sum(a*d-b*c for (a,b),(c,d) in zip(outline,outline[1:]+outline[:1]))>0:
        outline = outline[::-1]
    loft([(m,[(a,v,h) for a,h in outline]) for v in (depth-.0005,depth+thickness)],False)

def acoustic_guitar():
    # 琴體局部座標以底部為原點，正面朝平面圖深度軸。左右腰線以同一組曲線鏡射。
    spruce = material('雲杉面板','E5A660',.42,grain=(81,11,1.5))
    palette[spruce].node_tree.nodes['Bump'].inputs['Distance'].default_value = .0002
    ebony = material('烏木指板','34201D',.42)
    bronze = material('磷青銅弦','E1C494',.27,.48)
    ivory = 'cream'
    side = []
    p = Vector((0,0))
    for b,c,end in [
        ((.146,0),(.27,.059),(.27,.204)),
        ((.27,.304),(.169,.346),(.169,.42)),
        ((.169,.473),(.214,.497),(.214,.559)),
        ((.214,.664),(.108,.709),(0,.709)),
    ]:
        q,r,s = map(Vector,(b,c,end))
        for j in range(16):
            t = j/16
            side.append((1-t)**3*p+3*t*(1-t)**2*q+3*t*t*(1-t)*r+t**3*s)
        p = s
    outline = [(-a,h) for a,h in side]+[p]+side[:0:-1]
    rows = [(m,[(a*scale,b,.3545+(h-.3545)*scale) for a,h in outline])
            for b,scale,m in ((-.076,.971,dark),(-.074,.992,ivory),(-.069,1,beam),
                              (.06,1,beam),(.066,.997,ivory),(.07,.989,ivory),
                              (.07,.979,ebony),(.07,.969,ivory))]
    # 面板在音孔邊緣向內折，玫瑰飾圈、孔壁與陰影底面共用邊界。
    angles = [pi+tau*j/len(outline) for j in range(len(outline))]
    mosaic = [ivory if j%4<2 else 'clay' for j in range(len(outline))]
    for r,b,m in ((.108,.07,spruce),(.105,.07,ebony),(.1,.07,spruce),(.097,.07,ebony),
                  (.09,.07,mosaic),(.087,.07,ebony),(.079,.07,spruce),(.076,.07,ebony),
                  (.075,.063,beam),(.075,.027,'black')):
        rows.append((m,[(r*sin(t),b,.436+r*cos(t)) for t in angles]))
    loft(rows,False)

    # 水滴形護板內緣順著音孔，外緣收進下琴腹。
    guard = material('琥珀紋護板','692616',.35,grain=(25,4,16))
    palette[guard].node_tree.nodes['Bump'].inputs['Distance'].default_value = .00008
    arc = [(.116*sin(t),.436+.116*cos(t)) for t in (.51+i*.093 for i in range(24))]
    soundboard_inlay(guard,.07,arc+[(.06,.311),(.086,.299),(.113,.297),(.136,.303),
                     (.149,.315),(.155,.334),(.153,.359),(.142,.423),(.124,.467),
                     (.1,.503),(.077,.525)])

    # 琴頸、指板和琴頭分開收放寬度，音枕至下弦枕為有效弦長。
    def taper(m,profile):
        loft([(m,[(-w,back,h),(w,back,h),(w,front,h),(-w,front,h)])
              for h,w,back,front in profile],False)
    taper(beam,[(.675,.047,-.059,.071),(.735,.046,-.016,.071),(.793,.042,.01,.071),
                (1.202,.036,.019,.071),(1.235,.041,.012,.071)])
    taper(ebony,[(.53,.048,.07,.092),(1.212,.036,.07,.092)])
    taper(dark,[(1.209,.037,.015,.081),(1.245,.056,.01,.081),(1.421,.064,.01,.081),
                (1.442,.055,.01,.081),(1.448,.03,.01,.081)])
    ball('tan',0,.082,1.409,.012,.002,.021,n=10)
    soundboard_inlay(ebony,.07,[(-.117,.201),(.117,.201),(.111,.171),(.077,.169),
                     (.058,.155),(.043,.15),(-.043,.15),(-.058,.155),(-.077,.169),(-.111,.171)],.021)
    box(ivory,0,.094,.19,.119,.018,.008,.003)
    box(ivory,0,.087,1.212,.076,.026,.011,.002)
    previous = 1.212
    for fret in range(1,21):
        h = .19+(1.212-.19)*2**(-fret/12)
        width = .036+.012*(1.212-h)/.682
        rod(steel,(-width,.093,h),(width,.093,h),.0021,n=6)
        if fret in (3,5,7,9,12,15,17,19):
            for u in ((-.014,.014) if fret==12 else (0,)):
                ball(ivory,u,.092,(h+previous)/2,.0052,.0014,.0052,n=10)
        previous = h
    for i in range(6):
        u,v = (i-2.5)*.018,(i-2.5)*.011
        sign = -1 if i<3 else 1
        h = 1.268+.051*min(i,5-i)
        rod(steel,(sign*.035,.071,h),(sign*.035,.104,h),.007,n=12)
        rod(gold,(sign*.05,.045,h),(sign*.079,.045,h),.006)
        ball(ivory,sign*.084,.045,h,.011,.011,.017,.65,n=10)
        ball(ivory,u,.093,.166,.006,.005,.006,n=10)
        chain(bronze if i<3 else steel,[(u,.096,.166),(u,.104,.19),(v,.102,1.212),
                                       (sign*.035,.097,h)],.0018-i*.00015,6)

def shamisen():
    # 鼓胴的兩面蒙皮、紅色胴掛與細包邊。細長的棹上沒有音品。
    skin = material('三味線蒙皮','FFF3D8',.72)
    wrap = material('胴掛茜織','922B36',.68)
    lacquer = material('紅木棹','492525',.31)
    silk = material('絹弦','F9DA83',.43)
    outline = []
    for i in range(80):
        t = tau*i/80
        u,v = sin(t),cos(t)
        norm = (abs(u)**5.5+abs(v)**5.5)**(1/5.5)
        outline.append((u/norm,v/norm))
    loft([(m,[(u*.206*r,b,.218+v*.218*r) for u,v in outline])
          for b,r,m in ((-.091,.85,skin),(-.087,.94,skin),(-.074,.985,beam),
                        (-.066,1,wrap),(-.056,1,'tan'),(.055,1,wrap),(.064,1,'tan'),
                        (.077,.99,wrap),(.083,.973,'tan'),(.087,.948,wrap),
                        (.092,.916,skin),(.093,.88,skin),(.093,.8,skin))])
    # 撥皮貼在棹與鼓面交界處，棹末端以金色短箍收口。
    patch = material('撥皮','EDD4AB',.61)
    arc = [(.108*cos(t),.389-.082*sin(t)) for t in (pi*j/24 for j in range(25))]
    soundboard_inlay(patch,.093,arc)
    box(lacquer,0,.094,.398,.051,.005,.069,.002)
    box(gold,0,.096,.366,.051,.003,.006,.001)
    box(lacquer,0,.051,.876,.056,.072,.941,.008)
    box('black',0,.086,.878,.049,.006,.93,.002)
    box('cream',0,.09,1.336,.055,.011,.009,.002)
    for h in (.45,1.315):
        box(gold,0,.05,h,.06,.074,.009,.003)
    # 海老尾形天神向後彎，三支黑檀糸卷分列兩側。
    for sign in (-1,1):
        rows = []
        for h,u,b,w in ((1.321,.022,.052,.017),(1.359,.04,.05,.021),
                        (1.49,.045,.034,.024),(1.525,.046,.012,.024),
                        (1.546,.044,-.032,.019),(1.554,.042,-.058,.014)):
            rows.append((lacquer,[(sign*u+a*w,b+v*.032,h) for a,v in ((-1,-1),(1,-1),(1,1),(-1,1))]))
        loft(rows,False)
    box(lacquer,0,-.036,1.548,.107,.079,.034,.01)
    box(lacquer,0,.05,1.35,.083,.063,.043,.008)
    for i,sign in enumerate((-1,1,-1)):
        h = 1.38+.053*i
        b = .056-.01*i
        rod('black',(-.074,b,h),(.074,b,h),.011,n=12)
        rod(gold,(sign*.063,b,h),(sign*.077,b,h),.015,n=12)
        rod('black',(sign*.074,b,h),(sign*.142,b,h),.011,.026,8)
        rod('tan',(sign*.141,b,h),(sign*.145,b,h),.018,.015,8)
        u = .021*(i-1)
        chain(silk,[(u*.52,.11,.051),(u,.123,.115),(u*.71,.098,1.336),
                    (u*.71,.099,1.359),(u*.65,b+.009,h)],.0027-.00055*i,7)
    box(beam,0,.103,.114,.11,.024,.014,.004)
    box('cream',0,.117,.114,.111,.008,.012,.002)
    for sign in (-1,1):
        box('cream',sign*.042,.101,.114,.013,.018,.024,.003)
        for j in range(2):
            chain('red',[(0,.037,.009),(sign*(.025+.007*j),.092,.017),
                         (sign*(.013+.006*j),.106,.048),(0,.11,.052)],.005,8)
        ball('red',sign*.012,.109,.049,.014,.007,.008,n=10)
    ball(gold,0,.113,.049,.009,n=10)

def instruments(col,item,x,y,z):
    group = collection('樂器與琴架',col)
    # 沿障子窗並排，琴面朝向音樂室。保留平面圖編號作為琴架的定位點。
    rack = Part(group,item['id'],(x,y,z),item)
    poses = [('1f_acoustic_guitar','六弦木吉他',acoustic_guitar,x-.116,y-.36,1.095),
             ('1f_shamisen','三味線',shamisen,x+.007,y+.36,.94)]
    for _,_,_,a,b,angle in poses:
        start = len(rack.verts)
        box(dark,0,0,.025,.32,.24,.05,.012)
        box('black',0,0,.054,.235,.181,.008,.003)
        for sign in (-1,1):
            box(beam,sign*.10,-.11,.188,.028,.028,.31,.006)
            box(beam,sign*.098,.108,.081,.031,.022,.087,.005)
            ball(gold,sign*.098,.108,.125,.015,.011,.01,n=10)
        rack.verts[start:] = [(a+u*cos(angle)-v*sin(angle),b+u*sin(angle)+v*cos(angle),z+h)
                              for u,v,h in rack.verts[start:]]
    rack.finish()
    for name,label,make,a,b,angle in poses:
        p = Part(group,name,(0,0,0),{'id':name,'label':label,'kind':'instrument'})
        make()
        ob = p.finish()
        ob.rotation_euler.z = -angle
        ob.location = a,-b,z+.058

def shoe_rack(x,y,z,w,d):
    # 櫃口朝向玄關（-X）。整片背板從踢腳到頂板，側板和層板都止於背板內側。
    back = .026
    side = .041
    depth = w-back
    mid = x-back/2
    span = d-2*side
    box(beam,x+(w-back)/2,y,z+.46,back,d,.92,0)
    for sign in (-1,1):
        box(beam,mid,y+sign*(d-side)/2,z+.46,depth,side,.92,.003)
    box(dark,mid+.024,y,z+.027,depth-.048,span,.054,0)
    box(beam,x,y,z+.95,w,d,.06,.005)
    for row,color in enumerate(('indigo','clay','teal')):
        base = z+.054+row*.29
        box(beam,mid,y,base+.022,depth,span,.044,.003)
        for pair in range(4):
            center = y+(pair-1.5)*span/4
            for sign in (-1,1):
                slipper(x-w/2+.204,center+sign*.065,base+.044,color)

def slipper(x,y,z,color):
    # 鞋跟朝櫃口。沿鞋長繞回內襯，保留腳背開口。
    sole = ((-.164,-.025),(-.139,-.048),(.106,-.059),(.145,-.042),(.158,0),
            (.145,.042),(.106,.059),(-.139,.048),(-.164,.025))
    loft([(mat,[(x+u,y+v,z+h) for u,v in sole]) for h,mat in ((0,dark),(.021,'tan'))],False)
    arch = ((-1,0),(1,0),(.94,.47),(.53,.91),(0,1),(-.53,.91),(-.94,.47))
    loft([(mat,[(x+a,y+r*u,z+b+rise*v) for u,v in arch]) for a,r,b,rise,mat in (
          (.063,.043,.029,.047,dark),(-.018,.045,.026,.059,dark),
          (-.018,.052,.021,.074,color),(.084,.054,.021,.064,color),
          (.131,.046,.021,.042,color),(.149,.027,.021,.02,color))],False)

def indoor(k,x,y,z,w,d,col):
    if k.startswith('faucet'):
        # 鏡背靠牆，燈座與托臂各自隨鏡燈及盆體移動。
        box(steel,x,back_wall_face+.05,z+1.25,w,.1,1.04)
        box(mirror,x,back_wall_face+.125,z+1.25,w-.065,.05,.97)
        ball(moon,x,y-.08,z+1.93,.092)
        washbasin(x,y,z+.62,w,d)
        basin_tap(x,y,z+.62)
        box(steel,x,back_wall_face+.014,z+1.93,.113,.028,.112,.008)
        rod(steel,(x,back_wall_face+.024,z+1.93),(x,y-.14,z+1.93),.018,n=12)
        reach = y+.115-back_wall_face
        for a in (x-w*.32,x+w*.32):
            box(steel,a,back_wall_face+.015,z+.343,.078,.03,.188,.006)
            box(steel,a,back_wall_face+reach/2,z+.458,.066,reach,.044,.005)
            rod(steel,(a,back_wall_face+.02,z+.28),(a,y+.025,z+.444),.014,n=8)
    elif k.startswith('stool'):
        table(x,y,z,w,d,.336,wood[2])
    elif k.startswith('bucket'):
        wooden_tub(x,y,z,w,.31)
    elif k=='basket':
        wooden_tub(x,y,z,w,.57)
    elif k=='noren':
        noren(x,y,z,w,False)
    elif k in ('locker','wardrobe','tea_cab','bed_side_table'):
        cabinet(x,y,z,w,d,{'locker':1.95,'wardrobe':2.1,'tea_cab':.81,'bed_side_table':.52}[k],
                3 if k=='locker' else 2,3 if k=='locker' else 1)
        if k=='bed_side_table':
            lantern(x,y,z+.55,.162,col,'box')
    elif k in ('changing_mat','rug','study_rug'):
        c = {'changing_mat':'tan','rug':'plum','study_rug':'teal'}[k]
        box(c,x,y,z+.022,w,d,.041,.014)
        for s in (-1,1):
            box('lilac' if k=='rug' else 'cream',x,y+s*(d/2-.08),z+.043,w-.12,.022,.006,0)
            box('lilac' if k=='rug' else 'cream',x+s*(w/2-.07),y,z+.043,.025,d-.15,.006,0)
        if k=='rug':
            ring('lilac',x,y,z+.048,1.12,1.12,.013)
    elif k=='washer':
        front = y+d/2
        box('white',x,y,z+.515,w,d,1.03,.055)
        box(steel,x,front+.007,z+.917,w-.08,.034,.142,0)
        box(steel,x-.318,front+.022,z+.445,.042,.044,.105,0)
        # 旋鈕的淺色斜邊與指針保留立體，刻度由面板貼圖呈現。
        knob = x-.184
        rod(steel,(knob,front+.024,z+.917),(knob,front+.061,z+.917),.05,.049,n=14)
        rod('white',(knob,front+.061,z+.917),(knob,front+.067,z+.917),.049,.043,n=14)
        box(ink,knob,front+.068,z+.947,.006,.002,.019,0)
    elif k=='deck_lamp':
        lantern(x,y,z,.219,col,'box')
    elif k=='buffer_bench':
        table(x,y,z,w,d,milk_fridge.BENCH_HEIGHT)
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
        pitch = w/2-.044
        for j in range(3):
            for a in (-1,1):
                box(beam,x+a*pitch/2,y,z+.72+.558*j,pitch-.075,d,.06)
            for i in range(6):
                a = x-1.14+.458*i
                t = z+.75+.558*j
                m = pick(['cream','teal','clay','fog'])
                ball(m,a,y,t+.147,.141,.14,.152)
                cyl(m,a,y,t+.28,.061,.092,.079)
        for a in (-1,0,1):
            box(post,x+a*pitch,y,z+(.676+1.885)/2,.075,d,1.885-.676)
    elif k=='kotatsu':
        kotatsu(x,y,z,w,d)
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
        rail(x+w/2,y-d/2,x+w/2,y+d/2,z,.86,shared_ends=(1,))
        rail(x-w/2,y-d/2,x-w/2,y+d/2,z,.86,shared_ends=(1,))
    elif k in ('kitchen_counter','island'):
        sink_x,top = x-.611,z+.9875
        opening = (sink_x,y,.718,.462,top-.235) if k=='kitchen_counter' else None
        cabinet(x,y,z,w-.1,d-.072,.88,4,opening=opening)
        box('cream',x,y,z+.934,w,d,.107,.031,opening=opening)
        if k=='kitchen_counter':
            kitchen_sink(sink_x,y,top)
            box(ink,x+.522,y,z+1,.942,.554,.035)
            for a in (-1,1):
                cyl(steel,x+.522+a*.206,y,z+1.029,.161,.023)
                cyl(ink,x+.522+a*.206,y,z+1.05,.116,.021)
            cabinet(x,y,z+1.718,w,.43,.495,4)
    elif k=='fridge':
        for t,h in ((.325,.644),(1.247,1.178)):
            box('cream',x,y,z+t,w,d,h,.056)
            box(steel,x-.257,y+d/2,z+t,.045,.086,.333)
        for i in range(3):
            box(books[i],x+.093*i,y+d/2,z+1.64-i*.084,.09,.032,.091)
    elif k=='watermelon':
        watermelon(x,y,z)
    elif k=='genkan_lantern':
        cyl(beam,x,y,U-.41,.021,.66)
        lantern(x,y,U-1.008,.27,col)
    elif k=='shoe_rack':
        shoe_rack(x,y,z,w,d)
    elif k=='vinyl_shelf':
        shelf(x,y,z,w,d,1.012,2,inset=True)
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
    else:
        return False
    return True

def tv_seat_rotation(x,y):
    # 椅子與入座點共用朝向。以電視櫃後緣中央為交會點，兩席各自略向內轉。
    tv = props['2f_tv_unit']
    return math.atan2(tv['x']-x,tv['z']+tv['d']/2-y)

def beanbag(piece,x,y,z,w,d,pink):
    cloth = material('櫻色絨布' if pink else '霧藍絨布','EDA7B1' if pink else '97BBD0',
                     .88,grain=(260,260,260))
    trim = material('櫻色滾邊' if pink else '霧藍滾邊','D78494' if pink else '7499B6',.83)
    # 同一份裁片產生兩種受力狀態，連滾邊也跟著坐面收放。只輸出一件物件。
    beanbag_cover(x,y,z,w,d,cloth,trim,seated=False)
    chair = piece.finish()
    loaded = Part(piece.col,piece.name,piece.center)
    beanbag_cover(x,y,z,w,d,cloth,trim,seated=True)
    if piece.faces != loaded.faces or len(piece.verts) != len(loaded.verts):
        raise ValueError(f'懶人沙發裁片不一致 {piece.name}')
    chair.shape_key_add(name='Basis',from_mix=False)
    sit = chair.shape_key_add(name='sit',from_mix=False)
    for v,(a,b,h) in zip(sit.data,loaded.verts):
        v.co = a-x,y-b,h-z
    sit.value = 0.0
    chair.active_shape_key_index = 1
    chair.rotation_euler.z = tv_seat_rotation(x,y)

def beanbag_cover(x,y,z,w,d,cloth,trim,*,seated):
    # 從底部沿外袋翻過椅背，再向內收至座窩。各圈依序為半徑、前緣高度、
    # 靠背增高量、貓耳增高量與布褶深度，半徑以平面圖的半寬為單位。
    profile = [
        (.57,-.009,0,0,0), (.74,-.008,0,0,0), (.85,.012,0,0,0),
        (.93,.056,.012,0,0), (.98,.126,.028,0,0), (.99,.205,.059,0,0),
        (.965,.275,.117,0,.002), (.918,.334,.195,0,.004),
        (.856,.375,.274,.025,.007), (.78,.399,.34,.095,.011),
        (.704,.407,.38,.164,.013), (.635,.402,.39,.196,.015),
        (.574,.388,.38,.17,.018), (.523,.366,.35,.095,.022),
        (.475,.338,.30,.027,.029), (.435,.308,.23,0,.034),
        (.397,.279,.143,0,.029), (.35,.254,.064,0,.022),
        (.293,.233,.015,0,.015), (.226,.222,.003,0,.007),
        (.148,.215,0,0,.002), (.073,.212,0,0,0),
    ]
    # 空椅從靠背內側向中心平順回彈，保留淺窩與鬆褶。外袋、耳尖與落地面不動。
    if not seated:
        inner = [
            (.399,.367,.012), (.395,.324,.011), (.390,.255,.010),
            (.385,.179,.009), (.379,.115,.007), (.374,.063,.005),
            (.370,.026,.003), (.367,.009,.0015), (.365,.003,.0005),
            (.364,.0006,0),
        ]
        for j,(height,back_rise,fold) in enumerate(inner,12):
            r,_,_,ear,_ = profile[j]
            profile[j] = r,height,back_rise,ear,fold
    def world(a,b,h):
        return (x+a,y+b,z+h)

    n = 128
    verts,faces = [],[]
    for j,(r,h,rise,ear,depth) in enumerate(profile):
        for i in range(n):
            t = tau*i/n
            back = (1-cos(t))*.5
            peak = max(0,1-sqrt((abs(t-pi)-.69)**2+.002)/.5)**1.55
            # 受力布褶由座窩向外放射，兩側留鬆量，前緣保持圓潤。
            wave = t+.037*sin(3*t+j*.32)+.018*sin(7*t)
            fold = sum(math.exp(-((wave-a)/s)**2) for a,s in
                       ((1.07,.11),(1.87,.13),(2.28,.1),(2.93,.12),
                        (3.41,.095),(4.07,.14),(4.6,.1),(5.31,.14)))
            pinch = depth*(fold-.17+.08*sin(17*t))
            radius = r*(1+.009*sin(5*t+.24*j)-.006*cos(3*t))
            radius += .24*back*rise + 2*pinch*math.tanh((j-11)*.6)
            level = h+.83*rise*back**1.16+ear*peak-pinch
            width = radius*(1+.69*rise*back)
            # 留出袋身鼓起的餘量，轉向後仍在原定的占地範圍內。
            verts.append(world(w*.488*width*sin(t),d*.488*radius*cos(t),level))

    # 在輪廓控制圈之間插值，避免側光下出現折角。
    rings = [list(map(Vector,verts[j:j+n])) for j in range(0,len(verts),n)]
    verts = []
    for j,ring_verts in enumerate(rings):
        if j:
            prev = rings[j-1]
            before,after = rings[max(j-2,0)],rings[min(j+1,len(rings)-1)]
            verts.extend((9*(b+c)-a-e)/16 for a,b,c,e in zip(before,prev,ring_verts,after))
        verts.extend(ring_verts)
    for a in range(n,len(verts)):
        b = a+1 if (a+1)%n else a+1-n
        faces.append((a-n,a,b,b-n))
    center_height = .211 if seated else .3635
    for h,start,bottom in ((-.009,0,True),(center_height,len(verts)-n,False)):
        center = len(verts)
        verts.append(world(0,0,h))
        for i in range(n):
            a,b = start+i,start+(i+1)%n
            faces.append((center,a,b) if bottom else (center,b,a))
    part.add(cloth,verts,faces,True)

    # 沿布面經線收進座窩，避開底部接地面。
    for side in (-1,1):
        chain(trim,[verts[j*n+(side*19)%n] for j in range(6,41)],.003)
    seam = [verts[40*n+i%n] for i in range(-19,20)]
    if not seated:
        # 淺窩露出整條縫線，讓左右縫線沿著坐面相切接合。
        a,e = seam[0],seam[-1]
        b,c = a.lerp(verts[center],.72),e.lerp(verts[center],.72)
        seam = [(1-t)**3*a + 3*t*(1-t)**2*b + 3*t*t*(1-t)*c + t**3*e
                for t in (i/38 for i in range(39))]
    chain(trim,seam,.003)
    chain(trim,rings[3]+[rings[3][0]],.0035)

    # 貓耳中間的布提環，兩端埋入靠背。
    strap,quads = [],[]
    for i in range(17):
        t = pi*i/16
        for j in range(8):
            u = tau*j/8
            strap.append(world((.071+.006*cos(u))*cos(t),-.37*d+.022*sin(u),
                               .682+(.098+.006*cos(u))*sin(t)))
            if i:
                a,b = i*8+j,i*8+(j+1)%8
                quads.append((a-8,b-8,b,a))
    quads.extend([tuple(reversed(range(8))),tuple(range(len(strap)-8,len(strap)))])
    part.add(trim,strap,quads,True)

    # 右側布片上的小肉球繡章，沿袋面法線微微隆起。
    def pad(i,j,rx,ry,offset=0,palm=False):
        k = j*n+i
        across = (verts[k+1]-verts[k-1]).normalized()
        up = (verts[k+n]-verts[k-n]).normalized()
        normal = up.cross(across).normalized()
        p = verts[k]+offset*across
        edge = []
        for l in range(20):
            t = tau*l/20
            v = sin(t)-.22*cos(2*t)-.08*sin(3*t) if palm else sin(t)
            edge.append(p+rx*cos(t)*across+ry*v*up)
        part.add('cream',edge+[p+.007*normal,p-.012*normal],
                 [(20,(l+1)%20,l) for l in range(20)]+[(21,l,(l+1)%20) for l in range(20)],True)
    pad(25,10,.046,.029,palm=True)
    for side in (-1,1):
        pad(25+side,12,.015,.021,-side*.008)
        pad(25+2*side,11,.015,.02,side*.005)

def sewn_cover(xs,ys,sample,cloth,edging):
    # 上下兩片棉布共用裁片座標，四周在同一條滾邊收口。
    n = len(xs)
    verts,faces,mats = [],[],[]
    for j,v in enumerate(ys):
        for i,u in enumerate(xs):
            a,b,high,low = sample(u,v)
            k = len(verts)
            verts.extend(((a,b,high),(a,b,low)))
            if i and j:
                start = k-2*n-2
                faces.extend(((start,start+2,k,k-2),(start+1,k-1,k+1,start+3)))
                mats.extend(cloth((xs[i-1]+u)/2,(ys[j-1]+v)/2))
            if i and j in (0,len(ys)-1):
                l,r = (k-2,k) if j==0 else (k,k-2)
                faces.append((l,l+1,r+1,r))
                mats.append(edging)
            if j and i in (0,n-1):
                l,r = (k,k-2*n) if i==0 else (k-2*n,k)
                faces.append((l,l+1,r+1,r))
                mats.append(edging)
    part.add(edging,verts,faces,True)
    part.indices[-len(mats):] = [part.mats.setdefault(m,len(part.mats)) for m in mats]

def hanging_towel(cloth,hem,stripe,phase,front,back):
    # 沿布長展開裁片，兩端的織帶和包邊與毛圈面共用頂點。
    turn = pi*.036/2
    def margin(v):
        return turn+(front if v>0 else back)-abs(v)

    def sample(u,v):
        h = margin(v)
        thick = .0035+.0009*max(0,1-h/.014)+.0003*u**24
        return u,v,.036+thick,.036-thick

    def cotton(u,v):
        h = margin(v)
        if .056<h<.08 or .042<h<.047 or .089<h<.094:
            m = stripe
        elif h<.013 or abs(u)>.96 or .047<h<.056 or .08<h<.089:
            m = hem
        else:
            m = cloth
        return m,m

    xs = sorted([i/14 for i in range(-14,15)]+[-.987,-.96,.96,.987])
    ys = [turn*i/8 for i in range(-8,9)]
    for sign,length in ((-1,back),(1,front)):
        ys.extend(sign*(turn+(length-.12)*i/15) for i in range(1,16))
        ys.extend(sign*(turn+length-h) for h in
                  (0,.005,.013,.026,.042,.047,.056,.068,.08,.089,.094))
    sewn_cover(xs,sorted(ys),sample,cotton,hem)

    # 竹竿上方為半圓，越靠近下襬越鬆。前後布片的長度和摺線略有不同。
    for i,(u,v,r) in enumerate(part.verts):
        if abs(v)<=turn:
            angle = v/.036
            part.verts[i] = (.166*u,r*sin(angle),r*cos(angle))
            continue
        sign = 1 if v>0 else -1
        drop = abs(v)-turn
        t = drop/(front if v>0 else back)
        free = 1-math.exp(-(max(0,drop-.028)/.142)**2)
        wave = .014*sin(5.4*u+phase+.9*t)+.005*sin(10*u-1.3*t+phase*sign)
        curl = max(0,1-margin(v)/.036)**2
        a = .166*u+free*(.009*t*sin(phase)-.006*u-.004*u**9*curl)
        b = sign*(r-.006*free)+free*(wave+.012*t*t+.006*curl*cos(4*u+phase))
        h = -drop+t*(.013*u*cos(phase)+.006*sin(4*u+phase)+.008*u**8)
        part.verts[i] = (a,b,h)

def towel_clip():
    # 木夾沿竹竿弧面夾住兩層毛巾，在兩臂之間留出彈簧軸的位置。
    jaw = [(.0396,-.022),(.047,-.024),(.051,-.019),(.052,.004),(.048,.021),
           (.037,.037),(.014,.055),(.012,.063),(.028,.109),(.026,.114),
           (.018,.116),(.014,.113),(.002,.071),(.008,.063),(.006,.056),
           (.001,.052),(.001,.043)]
    jaw += [(.0396*sin(t),.0396*cos(t)) for t in (i*pi/16 for i in range(1,9))]
    for side in (-1,1):
        profile = jaw if side==1 else jaw[::-1]
        loft([(wood[5],[(a,side*b,h) for b,h in profile]) for a in (-.013,.013)],False)
    rod(steel,(-.016,0,.062),(.016,0,.062),.007,n=12)
    for side in (-1,1):
        chain(steel,[(side*.014,0,.062),(side*.014,side*.021,.049),
                     (side*.014,side*.036,.039),(-side*.014,side*.036,.039)],.0017,6)

def laundry_towels(col,rack):
    group = collection('花園 ・ 晾曬毛巾',col)
    stripe = material('毛巾藍織帶','638FB8',.85)
    for i,(tone,color,binding,phase,front,back) in enumerate((
        ('米白','FFF1D8','EAD4AE',.42,.652,.595),
        ('青瓷','B5D6D1','91BCB7',2.69,.677,.636),
        ('雪白','FFF9EF','E9E3DA',4.83,.628,.661),
    ),1):
        cloth = material(tone+'毛圈布',color,.92,grain=(230,230,240))
        nodes = palette[cloth].node_tree.nodes
        nodes['Bump'].inputs['Distance'].default_value = .0007
        for stop,fac in zip(nodes['Color Ramp'].color_ramp.elements,(.82,1.12)):
            stop.color = (*(min(1,c*fac) for c in rgb(color)),1)
        hem = material(tone+'毛巾包邊',binding,.84)
        name = f'1f_laundry_towel_{i}'
        p = Part(group,name,(0,0,0),{'id':name,'label':tone+'毛巾','kind':'towel'})
        hanging_towel(cloth,hem,stripe,phase,front,back)
        towel = p.finish()
        towel.parent = rack
        towel.location = -.432+(i-1)*.434,0,laundry_bar
        for side,dx in (('l',-.106),('r',.106)):
            key = name+'_clip_'+side
            p = Part(group,key,(0,0,0),{'id':key,'label':tone+'毛巾木夾','kind':'clothespin'})
            towel_clip()
            clip = p.finish()
            clip.parent = towel
            clip.location.x = dx

def pillowcase(w,phase,linen,trim,thread):
    def sample(u,v):
        # 四角略向外拉，枕心下陷，縫線附近收出短褶。
        corner = (u*v)**6
        a = w*u*(.417+.024*v**4-.012*corner)
        b = v*(.209+.023*u**4-.011*corner)
        puff = ((1-u**4)*(1-v**4))**.56
        edge = .071+.011*corner+.005*sin(6*u+phase)*v+.005*sin(5*v+phase)*u
        crease = (v**6*cos(14*u+2*v+phase)**8 + u**6*sin(11*v+3*u+phase)**8)
        centre = math.exp(-5*((u-.087*sin(phase))**2+.63*v*v))
        high = edge+.003+puff*(.108-.034*centre-.037*crease+.003*cos(7*u+v))
        low = max(0,edge-.003-.097*puff)
        return a,b,high,low

    def cotton(u,v):
        m = trim if .789<abs(u)<.82 else thread if .748<abs(u)<.76 else linen
        return m,m

    ends = (.748,.76,.789,.82,.878,.93,.969,.989)
    xs = sorted([i/16 for i in range(-11,12)]+[s*t for s in (-1,1) for t in (*ends,1)])
    ys = sorted([i/12 for i in range(-12,13)]+[-.985,-.958,.958,.985])
    sewn_cover(xs,ys,sample,cotton,trim)

def quilt(w,length,phase,cover,linen,trim,thread):
    def sample(u,v):
        # 整片被面由中央向四周自然收薄，細微起伏只留在翻口和布邊。
        f = 2*v-1
        a = u*(w*.496-.033*u**4*f**10+.002*sin(9*v+phase+u))
        b = f*(length/2-.04*u**6*f**8)
        b += (.015*sin(3*u+phase)+.012*u*cos(phase))*(1-v)**5
        rise = ((1-u**6)*(1-f**14))**.58
        crown = .15+.022*(1-u*u)*(1-f*f)
        cuff = .03*max(0,min(1,(.155-v)*38))+.015*math.exp(-((v-.118)/.025)**2)
        edge = .004*u**6*sin(12*v+phase+u)+.003*f**10*cos(6*u+phase)
        low = .022*u**6-.04*u**24+.009*f**10+.029*(1-v)**14
        return a,b,low+.005+(crown+cuff+edge)*rise,low

    def cotton(u,v):
        if v<.137:
            m = trim if .111<v<.117 else cover if .101<v<.104 else linen
        elif abs(u)>.99 or v>.997:
            m = trim
        elif abs(u)>.975 or v>.993:
            m = thread
        else:
            m = cover
        return m,linen if v<.024 else cover

    xs = sorted([i/16 for i in range(-16,17)]+[-.99,-.975,.975,.99])
    ys = [0,.005,.014,.032,.055,.078,.094,.101,.104,.111,.117,.123,.13,.135,.137,.14,.144,.15,.161]
    ys += [.18+.03*i for i in range(27)]+[.98,.988,.993,.997,1]
    sewn_cover(xs,ys,sample,cotton,trim)

def futon(col,item,x,y,z,w,d):
    tone,color,border,phase = {
        'futonCream': ('麥穗','E5BC79','B48249',.34),
        'futonBlue': ('淺縹','79A8D6','426E9A',2.26),
        'futonGreen': ('若葉','8DB88B','507C65',4.66),
    }[item['kind']]
    linen,thread = '生成色棉麻','象牙白棉線'
    cover,trim = tone+'被面',tone+'織帶'
    for name,tint in ((linen,'FFF6E5'),(cover,color)):
        if name not in palette:
            material(name,tint,.89,grain=(200,182,178))
            nodes = palette[name].node_tree.nodes
            nodes['Bump'].inputs['Distance'].default_value = .00037
            for stop,fac in zip(nodes['Color Ramp'].color_ramp.elements,(.86,1.1)):
                stop.color = (*(min(1,c*fac) for c in rgb(tint)),1)
    if thread not in palette:
        material(thread,'FAE9C6',.8)
    material(trim,border,.82)

    # 以敷布團保留平面圖定位，枕頭與掛布團可各自移開。
    bed = Part(col,item['id'],(x,y,z),item)
    rows = []
    for inset,h,m in (
        (.081,0,linen),(.037,.003,linen),(.014,.012,linen),(.006,.023,linen),
        (.002,.026,trim),(0,.03,trim),(.004,.034,trim),(.006,.057,linen),
        (.005,.089,linen),(.004,.104,linen),(0,.108,trim),(.002,.112,trim),
        (.006,.115,trim),(.016,.133,linen),(.038,.147,linen),(.075,.153,linen),
    ):
        r = .077-.76*inset
        a,b = .47*w-inset-r,d/2-inset-r
        row = []
        for i,(u,v) in enumerate(((a,b),(-a,b),(-a,-b),(a,-b))):
            for j in range(9):
                angle = pi/2*(i+j/8)
                row.append((x+u+r*cos(angle),y+v+r*sin(angle),z+h))
        rows.append((m,row))
    loft(rows)
    root = bed.finish()
    name = root.name+'_pillow'
    p = Part(col,name,(0,0,0),{'id':name,'label':tone+'枕頭','kind':'pillow'})
    pillowcase(w,phase,linen,trim,thread)
    pillow = p.finish()
    pillow.parent = root
    pillow.location = .012*cos(phase),d/2-.298,.153
    pillow.rotation_euler.z = .035*sin(phase)

    name = root.name+'_quilt'
    p = Part(col,name,(0,0,0),{'id':name,'label':tone+'掛布團','kind':'quilt'})
    quilt(w,d-.62,phase,cover,linen,trim,thread)
    blanket = p.finish()
    blanket.parent = root
    blanket.location = 0,-.284,.153
    house_assets_b.add_quilt_sleep_shape(blanket)

def tv_cabinet(col,x,y,z,w,d):
    unit = table_item(col,'2f_tv_cabinet','木製電視櫃',(x,y,z))
    cabinet(x,y,z,w,d,.485,4,side=True)
    # 抽屜與螢幕同朝座位。兩台主機另建物件，位置以櫃面為準。
    unit.verts = [(2*x-a,2*y-b,h) for a,b,h in unit.verts]
    top = z+.485+.026
    unit.finish()
    consoles.build(col,x,-y,top)


def upstairs(k,x,y,z,w,d):
    if k=='wagasa':
        # 石座在露台板上，桿底只到套管止擋，傘冠維持原高。
        bottom = z + parasol.RECESS + parasol.SOCKET_FLOOR
        rod(dark,(x,y,bottom),(x,y,z+2.436),.037,n=20)
        def panel(i,r):
            a = i*tau/40
            return x+cos(a)*r,y+sin(a)*r,z+2.399-.277*r-.114*r*r
        for i in range(40):
            for a,b,m in ((.015,.284,'red'),(.284,.547,'cream'),(.547,.982,'cherry')):
                part.add(m,[panel(i,a),panel(i,b),panel(i+1,b),panel(i+1,a)],
                         [(0,1,2,3)])
            chain('clay',[panel(i,r) for r in (0,.284,.547,1)],.009)
            rod(oak,(x,y,z+1.785),panel(i,.55),.009)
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
    elif k=='tea_table':
        table(x,y,z,w,d,.547)
    elif k=='tv_unit':
        # 面板含顯示面厚 32 mm，壁掛板及雙導軌再佔 31 mm。
        bezel = material('電視 ・ 消光石墨', '202735', .32, .34)
        glass = material('電視 ・ 熄屏玻璃', '0D1422', .22, .16)
        box(bezel,x-.003,y,z+1.37,.026,2.236,1.28,.006)
        box(ink,x+.011,y,z+1.37,.004,2.228,1.272,.0015)
        box(glass,x+.014,y,z+1.37,.002,2.212,1.252,.0006)
        box(steel,x+.013,y,z+.737,.003,.086,.004,.0007)
        box(bezel,x-.0415,y,z+1.37,.011,.74,.255,.003)
        for side in (-1,1):
            box(bezel,x-.026,y+side*.234,z+1.37,.021,.048,.443,.003)
    elif k=='posters':
        art(x-.466,y,z+1.437,.807,1.32,'violet','coral')
        art(x+.466,y,z+1.437,.807,1.32,'teal','sun')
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
    elif k=='bookshelf':
        shelf(x,y,z,w,d,2.3,5,True,inset=True)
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
    elif k=='round_table':
        # 一體成形的圓腳與桌面，底圈平貼露台木地板。
        r = w/2
        vessel(x,y,z,[
            (.294,0,dark),(.313,.007,dark),(.32,.019,beam),(.32,.036,beam),
            (.305,.05,beam),(.247,.064,beam),(.16,.079,beam),(.118,.107,beam),
            (.104,.134,beam),(.103,.147,gold),(.096,.159,beam),(.081,.285,beam),
            (.087,.454,beam),(.103,.49,beam),(.108,.499,gold),(.135,.525,beam),
            (.221,.557,beam),(.36,.573,beam),(r-.036,.582,dark),(r-.009,.592,beam),
            (r,.605,wood[2]),(r,.65,wood[2]),(r-.006,.664,wood[2]),(r-.02,.674,wood[2]),
            (r-.044,.674,wood[2]),(r-.049,.674,beam),(r-.058,.674,wood[2]),
        ])
    else:
        return False
    return True

def kitchen_pot(col,x,y,bottom):
    # 從外底沿鍋壁繞過捲邊，再沿內壁回到內底。鍋口不封面。
    name = '1f_kitchen_pot'
    pot = Part(col,name,(x,y,bottom),{'id':name,'kind':'pot','label':'湯鍋'})
    rim = .178
    enamel = material('湯鍋內釉','F6DEB9',.32)
    vessel(x,y,bottom,[
        (.124,0,'clay'),(.134,.001,'clay'),(.144,.006,'clay'),(.15,.016,'clay'),
        (.153,.031,'clay'),(.154,.16,'clay'),(.155,.167,'clay'),(.159,.171,'clay'),
        (.159,.175,ink),(.156,rim,ink),(.149,rim,ink),(.146,.175,ink),
        (.145,.168,enamel),(.144,.038,enamel),(.141,.029,enamel),
        (.135,.022,enamel),(.125,.018,enamel),(.115,.018,enamel),
    ])
    body = pot.finish()

    # 蓋內緣扣入鍋口，外緣落在捲邊上。鍋蓋可以單獨提起，也跟隨鍋身移動。
    lid_name = name+'_lid'
    lid = Part(col,lid_name,(x,y,bottom+rim),{'id':lid_name,'kind':'lid','label':'湯鍋蓋'})
    vessel(x,y,bottom+rim,[
        (.025,.029,'cream'),(.074,.024,'cream'),(.11,.015,'cream'),
        (.133,.004,'cream'),(.136,-.007,'cream'),(.141,-.007,'cream'),
        (.142,.001,'cream'),(.152,0,'cream'),(.161,.002,ink),(.163,.006,ink),
        (.161,.01,'cream'),(.146,.013,'cream'),(.138,.016,'cream'),
        (.108,.026,'cream'),(.074,.033,'cream'),(.031,.038,'cream'),
        (.022,.038,'cream'),(.021,.041,gold),(.014,.042,gold),
        (.014,.05,dark),(.024,.056,dark),(.026,.061,dark),(.024,.067,dark),
        (.017,.07,dark),(.006,.07,dark),
    ])
    cover = lid.finish()
    cover.parent = body
    cover.location = (0,0,rim)
    pot_meals.build(body, cover)

def furnish(exterior):
    stool_palette = bar_stool.materials()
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
            if k in ('bath_slide_door','changing_shoji_door','tea_shoji_door'):
                # 門扇、軌道及小壁依實際柱距一併建立。
                continue
            if k=='arcade':
                light = point(x,y+.681,height+1.73,3,.36,(1,.76,.60),upper)
                arcade.build(col,item,(x,-y,height),light)
                continue
            if k=='buffer_fridge':
                buffer_fridge(col,item,x,y,height,w,d)
                continue
            if k=='koi_pond':
                koi_pond(col,item,x,y,height,w,d)
                continue
            if k.startswith('bar_stool_'):
                bar_stool.build(col, item, (x, -y, height), stool_palette)
                continue
            if k=='towel_rack':
                towel_rack.build(col, item, (x, -y, height))
                continue
            if k=='wind_chime':
                wind_chime.build(col, item, (x, -y, U-.141))
                continue
            if k=='egg_chair':
                wicker_chair(col,item,x,y,height)
                continue
            if k=='cat':
                sleeping_cat(col,item,x,y,height)
                continue
            if k=='instruments':
                instruments(col,item,x,y,height)
                continue
            if k.startswith('futon'):
                futon(col,item,x,y,height,w,d)
                continue
            p = Part(col,name,(x,y,height),item)
            if k.startswith('zabuton') or k in ('music_pad','engawa_pad'):
                tatami_zabuton(p,x,y,height,w,d,k)
                continue
            if k=='study_pad':
                study_pad(p,x,y,height,w,d)
                continue
            if k.startswith('beanbag'):
                beanbag(p,x,y,height,w,d,k=='beanbag_2')
                continue
            if not indoor(k,x,y,height,w,d,col) and not upstairs(k,x,y,height,w,d):
                exterior(k,x,y,height,w,d,col)
            assert p.verts,name
            obj = p.finish()
            if k=='kitchen_counter':
                kitchen_pot(col,x+.522+.206,y,height+1.05+.021/2)
            elif k=='basket':
                basket_clothes(col,obj,w)
            elif k=='laundry':
                laundry_towels(col,obj)
            elif k=='washer':
                glass = material('洗衣機門玻璃','A2DBEB',.13)
                pane = palette[glass]
                pane.diffuse_color[3] = .12
                pane.node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value = .12
                pane.surface_render_method = 'BLENDED'
                door = washer.door_mesh(obj,d/2,palette[steel],palette[ink],pane)
                plate = washer.inlay_mesh(obj,d/2)
                washer.controls(obj,door,plate)
            elif k=='island':
                island_props(col,x,y,max(v[2] for v in p.verts))
            elif k=='low_desk':
                study_desk.build(col,x,y,max(v[2] for v in p.verts))
            elif k=='tv_unit':
                obj['label'] = '電玩室壁掛電視'
                obj.location.x -= .318
                tv_display.build(obj,point(obj.location.x+.483,y,height+1.4,18,.48,(.57,.84,1),upper))
                tv_cabinet(col,x,y,height,w,d)
            elif k=='kotatsu':
                top = max(v[2] for v in p.verts)
                sencha_service(collection('暖桌 ・ 茶具',col),name+'_',x-.325,y-.038,top)
                mandarin_bowl(collection('暖桌 ・ 陶碗與蜜柑',col),name+'_',x+.297,y+.141,top)
            elif k.startswith('lounger'):
                lounger_pad(col,obj)
            elif k=='tea_table':
                terrace_tea(collection('方茶几 ・ 茶具',col),name+'_',x,y,max(v[2] for v in p.verts))
            elif k=='tea_cab':
                tea_prep(collection('露台茶櫃 ・ 備茶區',col),name+'_',x,y,max(v[2] for v in p.verts))
            elif k=='side_deck':
                parasol.build(collection('側庭 ・ 野點傘',col),obj,x,y-.215,max(v[2] for v in p.verts),
                              {'tile':palette[tile[3]], 'stone':palette[stone[5]], 'gold':palette[gold],
                               'wood':palette[post], 'dark':palette[dark], 'ink':palette[ink],
                               'bamboo':palette[oak]})
            elif k=='round_table':
                tea_service(collection('圓茶几 ・ 茶具',col),name+'_',x,y,max(v[2] for v in p.verts))
            elif k=='onsen_pool':
                floating_maple_leaves(col,height+water_level)
            elif k=='maple':
                fallen_maple_leaves(col,obj)
            elif k=='floating_tray':
                sake_service(collection('溫泉浮盤 ・ 酒器',col),name+'_',x,y,height+tray_deck)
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
            if spot['id'].startswith('spot_game_'):
                obj.rotation_euler.z = tv_seat_rotation(x,y)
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

def maple_spray(tip,center,s,family,high):
    # 每一簇由同一段小枝向外攤開，外圈下垂、內圈略抬高，保留葉隙。
    rod(beam,tip,center,.011*s,.004*s,5)
    main = pick(family)
    rings = [(tau*(i+rnd(-.29,.29))/n, radius*rnd(.72,1.15))
             for n,radius in ((8,.134),(4,.064)) for i in range(n)]
    for i,(angle,r) in enumerate(rings+[(0,0)]):
        t = angle+rnd(-.72,.72)
        rise = rnd(-.044,.048)+.085-r*.71
        size = rnd(.1,.157)*s
        roll,width,curl = rnd(-.42,.42),rnd(.76,1),rnd(.045,.14)
        lengths = [rnd(.87,1.1) for _ in range(5)]
        base = center+Vector((cos(angle)*r,sin(angle)*r*.86,rise))*s
        out = Vector((cos(t),sin(t),.12-r*3.7))
        side = Vector((sin(t),-cos(t),roll))*width
        vs = [base]
        for j,(u,v) in enumerate(((.69,-.18),(.38,.14),(.84,.57),(.25,.44),(0,1.13),
                                  (-.25,.44),(-.84,.57),(-.38,.14),(-.69,-.18))):
            k = 1 if j%2 else lengths[j//2]
            vs.append(base+size*(k*(u*side+v*out)-Vector((0,0,curl*(u*u+v*v)))))
        shade = pick(family+(['honey'] if high else []))
        part.add(main if i%3==0 else shade,vs,[(0,j,j+1) for j in range(1,9)])
        # 單面三角形連接枝梢與葉基，遠看仍能保留纖細的葉柄。
        offset = side*(s*.003)
        part.add(beam,[center-offset,center+offset,base],[(0,1,2)])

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
        if not bonsai:
            mid += Vector((-.134*sin(a),.134*cos(a),.055))*s
        rod(dark,start,mid,.046*s,.028*s,7)
        rod(beam,mid,tip,.028*s,.011*s,7)
        family = ['leaf','olive','pine'] if bonsai else (
                 ['maple','red','cherry'] if h<1.68 else ['red','flame','cherry','flame'])
        for i in range(6):
            center = tip+Vector((rnd(-.199,.199),rnd(-.18,.18),rnd(-.071,.111)))*s
            if not bonsai:
                maple_spray(tip,center,s,family,h>1.93)
                continue
            ball(pick(family),*center,.248*s,.21*s,.149*s,n=8,rock=True)
            for _ in range(2):
                b = rnd(0,tau)
                leaf = center+Vector((.251*cos(b),.213*sin(b),rnd(-.11,.171)))*s
                size = rnd(.042,.094)*s
                vs = [leaf+Vector((0,0,.042*s))]
                for t in range(8):
                    v = b+tau*t/8
                    q = size*(.36 if t%2 else 1)
                    vs.append(leaf+Vector((q*cos(v),q*sin(v),rnd(-.041,.039)*s)))
                part.add(pick(family),vs,
                         [(0,t+1,1+(t+1)%8) for t in range(8)])

def bamboo_wall(x,y,z,d,side=False,short=False,join_start=False):
    if short:
        junctions_b.low_fence(box,cyl,pick,rnd,(oak,'tan',wood[3],beam,dark),
                              props,x,y,z,d,side,join_start)
        return
    h = 1.21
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
def fallen_maple_leaves(col,tree_obj):
    group = collection('中央花園 ・ 落楓',col)
    # 相對樹根的落點，沿苔丘與石燈籠疏密交錯，避開晾衣架腳和白牆。
    spots = ((-.8,-.49),(-.72,-.09),(-.5,.193),(-.88,.65),(-.74,.76),
             (-.45,.82),(-.39,.46),(-.12,.53),(.19,.81),(.36,.91),
             (.21,1.02),(.61,.69),(.76,.86),(.97,.54),(1.04,.31),
             (1.26,.72),(.48,-.32),(-.58,1.46),(-.13,1.33),(-.04,1.55),
             (.83,1.87),(1.1,1.49))
    x,y,z = tree_obj.location
    for i,(dx,dy) in enumerate(spots,1):
        t,r = rnd(0,tau),rnd(.066,.098)
        shade = pick(['cherry','flame','honey'])
        # 射線只取苔丘的上表面，讓葉柄及各葉尖貼合凹凸地形。
        def surface(u,v,h):
            a,b = dx+r*(u*cos(t)-v*sin(t)),dy+r*(u*sin(t)+v*cos(t))
            hit,p,_,_ = tree_obj.ray_cast((a,-b,.26),(0,0,-1))
            return Vector((x+a,-y+b,z+max(0,p.z if hit else 0)+.0015+r*h))
        name = f'1f_yard_maple_leaf_{i}'
        leaf = Part(group,name,surface(0,0,.056),{'id':name,'kind':'maple_leaf','label':f'庭園落楓 {i}'})
        # 七裂掌狀葉，每裂沿主脈折起，葉柄到中央裂片保留一條亮脈。
        blade = [leaf.center]
        for j,length in enumerate((.65,.96,1.1,1.25,1.1,.96,.65)):
            a = (j-3)*.664+pi/2
            for delta,scale,h in ((-.332,.36,.012),(-.205,.6,.024),(0,1,.068),(.205,.6,.024)):
                radius = scale*length
                blade.append(surface(radius*cos(a+delta),radius*sin(a+delta),h))
        blade.append(surface(-.17,-.16,.012))
        leaf.add(shade,blade,[(0,j,j+1) for j in range(1,len(blade)-1)])
        rod(beam,leaf.center,surface(.07,-.7,.015),r*.028,r*.016,4)
        leaf.add('sun' if shade!='honey' else 'tan',
                 [surface(.026,0,.067),surface(0,.97,.074),surface(-.026,0,.067)],[(0,1,2)])
        leaf.finish()

def floating_maple_leaves(col,z):
    # 每片楓葉以葉柄和葉片的交界為原點，獨立於池水與水紋。
    group = collection('溫泉水面 ・ 楓葉',col)
    leaves = ((3.07,8.69,.069),(2.89,8.82,.046),(2.71,10.97,.082),
              (2.86,11.17,.053),(1.23,10.03,.061))
    for index,(a,b,r) in enumerate(leaves,1):
        name = f'1f_onsen_maple_leaf_{index}'
        leaf = Part(group,name,(a,b,z+.009),{'id':name,'label':f'溫泉浮葉 {index}','kind':'maple_leaf'})
        t = a*b
        vs = [(a,b,z+.014)]
        for u,v in ((0,-.18),(.68,-.41),(.34,0),(.94,.38),(.25,.29),
                    (0,1.15),(-.25,.29),(-.94,.38),(-.34,0),(-.68,-.41)):
            vs.append((a+r*(u*cos(t)-v*sin(t)),b+r*(u*sin(t)+v*cos(t)),z+.004))
        leaf.add('flame' if r>.06 else 'honey',vs,[(0,i+1,(i+1)%10+1) for i in range(10)])
        rod(beam,(a,b,z+.009),(a+.73*r*sin(t),b-.73*r*cos(t),z+.009),.003,n=5)
        leaf.finish()

def koi_fish(col,index,x,y,z):
    name = f'1f_koi_{index}'
    # 池深 92 mm，壓低魚背與鰭的高度，水紋和物件座標維持原比例。
    fish = bpy.data.objects.new(name, koi.koi_mesh(name, index, height=.50))
    col.objects.link(fish)
    fish['id'], fish['kind'], fish['label'] = name, 'koi', f'錦鯉 {index}'
    fish.location.z = z
    koi.swim(fish, (index-1)*12)
    koi.route(fish, index-1, (x, -y))
    return fish

def koi_pond(col,item,x,y,z,w,d):
    col = collection('錦鯉池',col)
    # 從主池和橋下淺溪的重疊區向外排序兩段外弧，讓水面只有一條外框。
    pool = (x,y,w/2,d/2)
    def outer_arc(ellipse,other,n):
        cx,cy,rx,ry = ellipse
        ox,oy,ow,od = other
        for i in range(n):
            a,b = cx+rx*cos(tau*i/n),cy+ry*sin(tau*i/n)
            if ((a-ox)/ow)**2+((b-oy)/od)**2 >= 1:
                yield a,b
    mid_x,mid_y = (x+koi_creek[0])/2,(y+koi_creek[1])/2
    edge = [*outer_arc(pool,koi_creek,96),*outer_arc(koi_creek,pool,64)]
    edge.sort(key=lambda pt:math.atan2(pt[1]-mid_y,pt[0]-mid_x))
    level = z+.095
    n = len(edge)
    p = Part(col,item['id'],(x,y,level),item)
    p.add(pond,[(a,b,level) for a,b in edge],[tuple(range(n))])
    p.finish()

    # 底床與岸邊保留為靜態造景，與透明水面、可移動的錦鯉分開。
    p = Part(col,'1f_koi_bank',(x,y,z))
    verts = [(a,b,h) for h in (z+.003,level) for a,b in edge]
    faces = [tuple(range(n))]
    for i in range(n):
        j = (i+1)%n
        faces.append((i,i+n,j+n,j))
    p.add(pond_bed,verts,faces)
    for i in range(29):
        t = tau*i/29
        a,b = x+w*.49*cos(t),y+d*.486*sin(t)
        if b<8.93:
            continue
        ball(pick([*stone,moss]),a,b,z+.056,rnd(.176,.33),rnd(.167,.271),rnd(.118,.261),n=9,rock=True)
        if i%4==0:
            spray(a,b,z+.098,1.42)
    for i in range(8):
        a,b = x+.88+rnd(-.19,.283),y+.599+rnd(-.177,.209)
        cyl('leaf',a,b,level+.003+i*.0015,.123,.013,n=16)
    p.finish()

    for j in range(len(koi.ROUTES)):
        fish = koi_fish(col,j+1,x,y,z+.048)
        if j%2:
            p = Part(col,f'{fish.name}_ripple',(0,0,0))
            ring(water,.1,0,0,.208,.166,.005,n=36)
            ripple = p.finish()
            ripple.parent = fish
            ripple.location.z = level+.002-fish.location.z

corner_width = .32

def garden_corner(x,y,z,h):
    # 方柱收住高牆脊瓦，低牆與竹籬各接一面。柱腳略寬，柱帽四面落水。
    box(stone[0],x,y,z+.055,corner_width+.052,corner_width+.052,.148,.012)
    bottom, top = z+.12, z+h+.128
    box(wall,x,y,(bottom+top)/2,corner_width,corner_width,top-bottom,.011)
    crown = z+h+.126
    box(tile[3],x,y,crown+.018,.394,.394,.052,.008)
    verts = [(x+u*r,y+v*r,crown+t) for r,t in ((.186,.043),(.062,.106))
             for u,v in ((-1,-1),(1,-1),(1,1),(-1,1))]
    part.add(tile[1],verts,[(i,(i+1)%4,(i+1)%4+4,i+4) for i in range(4)]
             + [(3,2,1,0),(4,5,6,7)])

def garden_props(k,x,y,z,w,d,col):
    if k=='fence_w':
        start = y-d/2
        bamboo_wall(x,(start+center_depth)/2,z,center_depth-start,True)
        with local_random(k):
            bamboo_wall(x,(center_depth+D)/2,z,D-center_depth,True,short=True,join_start=True)
    elif k=='fence_e':
        with local_random(k):
            # 籬端圓柱靠齊牆柱，另一端保持原位。
            bamboo_wall(x,y+.035,z,d-.07,True,True)
    elif k=='fence_s':
        bamboo_wall(x,y,z,w,False,True)
    elif k=='east_low_wall':
        start = next(r['z'] for r in floors['1F']['rooms'] if r['id']=='1f_courtyard')
        junctions_b.pond_wall(box,rod,wall,stone[0],tile,x,y,z,w,d,.748,start)
    elif k=='privacy_wall':
        h = elev['onsenPrivacyWallHeight']
        garden_corner(x,y+d/2-corner_width/2,z,h)
        trim = corner_width-.014
        y,d = y-trim/2,d-trim
        box(wall,x,y,z+h/2,w,d,h)
        box(stone[0],x,y,z+.059,w+.064,d+.036,.112)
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
        floating_basin(x,y,z+tray_deck)
    elif k in ('onsen_lantern','yard_lantern'):
        lantern(x,y,z,.381,col,'stone')
    elif k=='maple':
        ball(moss,x,y,z+.048,.902,.694,.116,n=14,rock=True)
        tree(x-.084,y,z+.056,.733)
    elif k=='laundry':
        for a in (x-w/2,x+w/2):
            cyl('olive',a,y,z+.736,.041,1.47)
            cyl(stone[3],a,y,z+.064,.122,.134)
        rod(oak,(x-w*.571,y,z+laundry_bar),(x+w*.571,y,z+laundry_bar),.032)
    elif k=='moss_island':
        ball(moss,x,y,z+.041,w*.57,d*.58,.131,n=15,rock=True)
        ball(stone[3],x-.092,y,z+.221,.324,.261,.441,n=9,rock=True)
        ball(stone[0],x+.254,y+.071,z+.131,.233,.292,.266,n=9,rock=True)
        spray(x-.357,y+.107,z+.138,1.51)
        for j in range(4):
            ring(stone[2],x,y,z+.002,.978+j*.109,.819+j*.103,.013,n=36)
    elif k=='bridge':
        arch = junctions_b.bridge_boards(box,wood,stone[1],x,y,z,w,d,
                                        props['1f_fish_deck']['x']+.0015,z+.314)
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
    # 橋下淺溪已併入錦鯉池水面，這裡只放岸石。
    cx,cy,rx,ry = koi_creek
    for j in range(11):
        a = pi*(.59+j/8)
        x,y = cx+(rx+.029)*cos(a),cy+(ry-.001)*sin(a)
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
    # 南牆與轉角柱共用中心線，瓦座和牆腳伸入柱身，藏住接縫。
    privacy = props['1f_privacy_wall']
    west = privacy['x'] + (privacy['w']+corner_width)/2 - .014
    east, y = 8.347, privacy['z'] + privacy['d'] - corner_width/2
    panel = (east-west)/4
    pitch = panel/4
    box(stone[0],(west+east)/2,y,G+.067,east-west+.022,.224,.12)
    box(tile[3],(west+east)/2,y,G+.438,east-west+.032,.254,.062)
    for i in range(4):
        start = west+i*panel
        box(wall,start+panel/2,y,G+.267,panel,.176,.302)
        for j in range(4):
            a = start+j*pitch
            rod(tile[1],(a,y,G+.512),(a+pitch-.003,y,G+.512),.112,n=10)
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
sliding_doors()
landscape()
with local_random('pool-edge'):
    pool_edge()
spring_shading()
mist = steam(room_cols['1f_onsen_yard'],G+.012+water_level)

# 平面圖保留原件定位，拆出子件後才能各自同步與匯出。
house_assets_a.split_watermelon(scene, palette)
house_assets_b.split_side_desk(scene, palette)
desk_lamp = scene.objects['2f_side_desk_lamp']
study_desk.add_lamp_base(desk_lamp, palette[gold])
study_desk.lamp_power(desk_lamp, palette[gold], palette[ink])
house_assets_a.split_a1(scene, palette, wall_face=back_wall_face)
house_assets_b.split_b1(scene, palette)
junctions_b.mount_posters(scene, back_wall_face)
poster_prints.refine(scene)
house_assets_a.split_a2(scene, palette)
turntable.refine(scene)
house_assets_a.split_a3(scene, palette)
house_assets_b.split_b2(scene, palette)
house_assets_b.split_b3(scene, palette)
inlet_plants.refine(scene)
koi_leaves.refine(scene)
yard_plants.refine(scene)
garden_walk.build(scene, guides)
sand_patterns.refine(scene)
spring_shrubs.refine(scene)
side_bonsai.refine(scene)
stone_lantern.refine(scene)
bamboo_stream.refine(scene, spout_tip, stream_offset, water_level)
water_surfaces.refine(scene, spout_tip, stream_offset, water_level)
onsen_maple.animate(scene)

# 重新建屋時也套用本機素材，但不蓋過生成器同時改動的造型。
asset_folder = ROOT / 'models/pet-house/asset-library'
if (asset_folder / 'manifest.json').is_file():
    updates, conflicts = pet_house_asset_sync.sync(scene, asset_folder)
    if updates:
        print('已套用箱庭素材', updates)
    if conflicts:
        print('保留本次建屋版本', conflicts)

main_camera = setup()
floor_camera = camera('壹階 ・ 庭園與室內',(10.1,-6.74,1.58),(.081,-1,1.31),23.4)
loft_camera = camera('貳階 ・ 露台與室內',(10.1,-2.65,U+1.02),(.207,-1,1.03),22.39)

onsen_camera = camera('露天溫泉 ・ 池畔',(2.6,-9.62,.42),(.19,-1,1.32),9.5)
stair_camera = camera('箱階段 ・ 從緣側上樓',(9.8,-3.15,1.95),(.32,-1,.68),6.85)

def export():
    # GLB 保留公尺制、物件名稱、自訂屬性與定位點。雜訊節點僅存在於原檔。
    if not props.keys() <= {ob.name for ob in scene.objects if ob.type=='MESH' or ob.name==walk['id']}:
        raise ValueError('道具有遺漏')
    scene.frame_set(1)
    bpy.ops.wm.save_as_mainfile(filepath=str(out/'pet-house.blend'),compress=True)
    koi.prepare_export(scene)
    wind_chime.prepare_export(scene)
    onsen_maple.prepare_export(scene)
    garden_walk.export_action(scene)
    stone_lantern.export_actions(scene)
    study_desk.export_lamp_action(desk_lamp)
    export_cup_actions()
    export_sliding_doors()
    parasol.export_actions(scene.objects[parasol.NAME])
    milk_fridge.export_actions(scene.objects['1f_buffer_fridge'],scene.objects['1f_buffer_fridge_door'],
                               props['1f_buffer_bench'])
    washer.export_actions(scene.objects['1f_washer_door'],scene.objects['1f_washer_inlay'])
    laptop_display.export_actions(scene.objects['2f_laptop_lid'],scene.objects['2f_laptop_display'])
    tv_display.SCREEN.export_actions(scene.objects['2f_tv_display'])
    arcade.SCREEN.export_actions(scene.objects['2f_arcade_display'])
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
                if link.from_node.type=='TEX_IMAGE':
                    continue
                removed.append((tree,link.from_socket,socket))
                tree.links.remove(link)
    try:
        bpy.ops.export_scene.gltf(filepath=str(out/'pet-house.glb'),export_format='GLB',
            use_selection=True,export_extras=True,export_yup=True,export_cameras=False,
            export_lights=False,export_animations=True,export_frame_range=False,
            export_anim_slide_to_zero=True,export_animation_mode='ACTIONS')
        screen_atlas.preserve_steps(out/'pet-house.glb',laptop_display.SCREEN,tv_display.SCREEN,arcade.SCREEN)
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
