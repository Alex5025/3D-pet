"""溫泉湯口的苔丘與下草。沿用拆件原點、植栽中心及地坪，材質在 16 件間共用。"""

from math import cos, exp, pi, sin, tau
from random import Random

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import numpy as np

MOSS = '1f_inlet_moss_'
GRASS = '1f_inlet_grass_'


def _atlas():
    """左側圓形苔毯由中央的亮色漸變到陰面。右側是四組不同明度的葉脈。"""
    rng = np.random.default_rng(427)
    pixels = np.ones((384, 512, 4), dtype=np.float32)
    y,x = (np.mgrid[:384,:384]+.5)/384

    def noise(n):
        grid = rng.normal(size=(n+1,n+1))
        i,j = (x*n).astype(int),(y*n).astype(int)
        u,v = x*n-i,y*n-j
        return ((grid[j,i]*(1-u)+grid[j,i+1]*u)*(1-v)
                + (grid[j+1,i]*(1-u)+grid[j+1,i+1]*u)*v)

    cloud = .59*noise(7)+.36*noise(17)+.24*noise(43)
    fibers = noise(121)*.62 + noise(248)*.47 + rng.normal(size=x.shape)*.34
    radius = np.hypot(x-.5,y-.5)*2
    edge = np.clip((radius-.56)*2.95-.12*cloud,0,1)
    fleck = np.clip((fibers-.91)*1.8,0,1)
    tone = (.635-.35*edge+.22*cloud+.086*fibers+.22*fleck).clip(0,1)
    rgb = [22,50,26] + tone[:,:,None]*[126,141,51]
    rgb += np.maximum(0,cloud[:,:,None])*[14,4,1]+fleck[:,:,None]*[21,16,7]
    rgb += edge[:,:,None]*[8,-11,-7]
    pixels[:,:384,:3] = rgb/255
    y,x = (np.mgrid[:384,:32]+.5)/np.array([384,32])[:,None,None]
    for i,tip in enumerate(([138,192,74],[190,210,80],[82,162,83],[161,201,84])):
        root = np.array([15,57,36])
        t = (.05+.96*y**.83)[:,:,None]
        color = root*(1-t)+tip*t
        vein = .06*np.cos(x*46)+.025*np.cos(x*93)+.29*np.exp(-((x-.5)*19)**2)
        color *= (1+.07*np.sign(.5-x)+vein)[:,:,None]
        color += np.maximum(0,abs(x-.5)-.38)[:,:,None]*[380,324,87]
        pixels[:,384+i*32:416+i*32,:3] = color/255
    for i,tint in enumerate(([144,99,39],[250,185,58],[247,214,105],[106,152,49])):
        pixels[:12,12*i:12*i+12,:3] = np.array(tint)/255

    image = bpy.data.images.new('湯口 ・ 苔絨與葉脈',width=512,height=384,alpha=False)
    image.pixels.foreach_set(pixels.clip(0,1).ravel())
    image.update()
    image.filepath_raw = '//inlet-plants.png'
    image.pack()
    mat = bpy.data.materials.new('湯口 ・ 苔庭')
    if not mat.node_tree:
        mat.use_nodes = True
    mat.diffuse_color = (.14,.28,.048,1)
    mat.roughness = .85
    tree = mat.node_tree
    shader = tree.nodes['Principled BSDF']
    shader.inputs['Roughness'].default_value = .85
    tex = tree.nodes.new('ShaderNodeTexImage')
    tex.image = image
    tex.location = (-375,270)
    tree.nodes.active = tex
    tree.links.new(tex.outputs['Color'],shader.inputs['Base Color'])
    return mat


class Plant:
    def __init__(self, seed):
        self.random = Random(seed)
        self.verts, self.uv, self.faces, self.smooth = [], [], [], []

    def point(self, co, uv):
        self.verts.append(co)
        self.uv.append(uv)
        return len(self.verts)-1

    def face(self, indices, smooth=False):
        self.faces.append(indices)
        self.smooth.append(smooth)

    def skin(self, lower, upper, smooth=True):
        for i,a in enumerate(lower):
            j = (i+1)%len(lower)
            self.face((a,lower[j],upper[j],upper[i]),smooth)

    def replace(self, obj, mat):
        old = obj.data
        mesh = bpy.data.meshes.new(obj.name)
        mesh.from_pydata(self.verts,[],self.faces)
        mesh.materials.append(mat)
        mesh.polygons.foreach_set('use_smooth',self.smooth)
        layer = mesh.uv_layers.new()
        layer.data.foreach_set('uv',[x for f in self.faces for i in f for x in self.uv[i]])
        mesh.update()
        if mesh.validate():
            raise ValueError(f'植栽網格無效 {obj.name}')
        obj.data = mesh
        if not old.users:
            bpy.data.meshes.remove(old)
        mesh.name = obj.name

    def blade(self, root, angle, height, reach, width, curl, hue, steps=5):
        """讓葉尖沿弧線外垂，每個截面沿中脈略往內折。"""
        forward = Vector((cos(angle),sin(angle),0))
        side = Vector((-sin(angle),cos(angle),0))
        up = Vector((0,0,1))
        sweep = self.random.uniform(-.28,.28)*reach
        twist = self.random.uniform(-.68,.68)
        def uv(x,t):
            return ((400+32*hue+13*x)/512,.025+.948*t)

        for j in range(steps+1):
            t = j/steps
            center = (root + forward*(reach*t**1.41) + side*(sweep*t*t)
                      + up*(height*(t+curl*t*(1-t))))
            if j==steps:
                tip=self.point(center,uv(0,1))
                for k in range(2):
                    self.face((last[k],tip,last[k+1]))
                break
            tangent = (forward*(reach*1.41*t**.41)+side*(sweep*2*t)
                       +up*(height*(1+curl*(1-2*t)))).normalized()
            normal = tangent.cross(side).normalized()
            across = normal.cross(tangent)*cos(twist*t)+normal*sin(twist*t)
            w = width*(.44+.56*sin(pi*t**.78))*(1-.22*t)
            row = [self.point(center+across*(i*w)+normal*(abs(i)*w*.30),uv(i,t))
                   for i in (-1,0,1)]
            if j:
                for k in range(2):
                    self.face((last[k],row[k],row[k+1],last[k+1]))
            last = row

    def grass(self, obj, mound, slot):
        rnd = self.random.uniform
        root = obj.data.vertices[0].co.copy()
        # 西側六叢原先長在池石裡。改落在石縫和竹籬之間，狹處葉片沿池岸伸展。
        squeeze = 1
        if slot:
            x,y,squeeze = slot
            obj.location.x, obj.location.y = x-root.x, -y-root.y
        high = max(v.co.z for v in obj.data.vertices)
        wide = (obj.dimensions.x+obj.dimensions.y)*.25
        phase = rnd(0,tau)
        surface = mound.surface
        offset = obj.location-mound.origin
        for i in range(12):
            angle = phase+2.4*i+rnd(-.15,.15)
            if i<6:
                length,r,curl = rnd(.25,.49),rnd(.85,1.11),rnd(1.58,2.47)
            elif i<10:
                length,r,curl = rnd(.56,.78),rnd(.65,.87),rnd(.85,1.62)
            else:
                length,r,curl = rnd(.88,1.01),rnd(.26,.56),rnd(.35,.92)
            shift = wide*rnd(.08,.225)
            start = root+Vector((shift*cos(angle),shift*sin(angle),0))
            # 依苔面調整每一株的根部，保留原物件位置和高度。
            hit=surface.ray_cast(start+offset+Vector((0,0,1)),Vector((0,0,-1)))[0]
            start.z=hit.z-offset.z-.017
            self.blade(start,angle,max(high*length-start.z,high*.36),wide*r,wide*rnd(.092,.148),curl,
                       self.random.choice((0,1,2,3) if i<10 else (0,1)))

        if slot:
            for v in self.verts:
                v.x = root.x+(v.x-root.x)*squeeze

    def moss(self, obj):
        # 源球首尾是丘底和頂點，包含地面以下的高度。水平方向沿用原生長範圍。
        self.origin = obj.location.copy()
        bottom = obj.data.vertices[0].co.copy()
        h = obj.data.vertices[61].co.z-bottom.z
        w,d = obj.dimensions.x*.485,obj.dimensions.y*.484
        rnd = self.random.uniform
        phase = rnd(0,tau)
        n = 20
        for row,(r,z,uvr) in enumerate(((.77,0,.993),(.94,.38,.823),(.995,.53,.76),
                                         (.927,.66,.668),(.76,.765,.534),(.49,.822,.366),
                                         (.245,.868,.182))):
            ring = []
            for j in range(n):
                a = j*tau/n+.037*sin(j*7+row*.52)
                u,v = cos(a),sin(a)
                bulge = 1+.043*sin(3*a+phase)+.05*cos(5*a-phase)+.036*sin(8*a+.52)
                wave = (.037*cos(3*a+phase*.7)+.061*sin(a*2+phase)+.026*cos(6*a-phase))*r
                # 錯開幾塊相接的緩丘，讓輪廓隨光線而變化。
                for k in range(5):
                    t = phase+k*2.4
                    f = (.55,.63,.41,.74,.77)[k]
                    dist = (r*u-f*cos(t))**2+(r*v-f*sin(t))**2
                    wave += (.129 if k<3 else .10)*exp(-dist*14)
                p = bottom+Vector((w*r*u*bulge,d*r*v*bulge,h*(z+wave if row else 0)))
                ring.append(self.point(p,(.375+.375*uvr*u,.5+.5*uvr*v)))
            if not row:
                self.face(tuple(reversed(ring)))
            else:
                self.skin(last,ring)
            last = ring
        center=self.point(bottom+Vector((0,0,.88*h)),(.375,.5))
        for j in range(n):
            self.face((last[j],last[(j+1)%n],center),True)
        self.surface = surface = BVHTree.FromPolygons(self.verts,self.faces)
        def on(x,y):
            start=bottom+Vector((x*w,y*d,2*h))
            return surface.ray_cast(start,Vector((0,0,-1)))[0]

        # 零星圓葉與蒴柄以實際苔面為基準，不另加球形石粒。
        for i in range(3):
            a=phase+i*2.24
            r=(.55,.69,.39)[i]
            root=on(r*cos(a),r*sin(a))
            for j in range(5):
                t=j*tau/5+phase
                length=min(w,d)*rnd(.14,.245)
                direction=Vector((cos(t),sin(t),rnd(.48,.89)))
                side=Vector((-sin(t),cos(t),0))
                base=root-Vector((0,0,.008))
                # 小葉片共用右側葉脈區，基部窄、近葉尖最寬。
                center=self.point(base+direction*(.59*length),((400+32*(j%2))/512,.66))
                outline=[]
                for f,g in ((0,0),(.54,-.36),(.89,-.27),(1,0),(.89,.27),(.54,.36)):
                    point=base+length*(direction*f+side*g+Vector((0,0,.11*abs(g))))
                    outline.append(self.point(point,((400+32*(j%2)+g*30)/512,.31+.65*f)))
                for k in range(6):
                    self.face((center,outline[k],outline[(k+1)%6]))
        for i in range(2):
            a=phase+1.1+i*3.1
            for j in range(3):
                t=a+.16*j
                r=rnd(.36,.64)
                root=on(r*cos(t),r*sin(t))-Vector((0,0,.009))
                top=root+Vector((rnd(-.018,.018),rnd(-.018,.018),rnd(.046,.083)))
                if obj.name in (MOSS+'02', MOSS+'04') and i==0:
                    continue
                self.capsule(root,top)

    def capsule(self, root, top):
        axis=(top-root).normalized()
        u=axis.cross(Vector((0,1,0))).normalized()
        v=axis.cross(u)
        for row,(center,r,tint) in enumerate(((root,.0024,0),(top,.0021,0),
                                              (top+axis*.009,.0085,1),(top+axis*.019,.0045,2))):
            ring=[self.point(center+(u*cos(a)+v*sin(a))*r,((6+12*tint)/512,6/384))
                  for a in (0,tau/3,2*tau/3)]
            if row:self.skin(last,ring,False)
            else:self.face(tuple(reversed(ring)))
            last=ring
        self.face(tuple(last))


def refine(scene):
    mat = _atlas()
    slots={4:(.352,7.902,.81),5:(.256,8.098,.419),6:(.354,7.655,.76),
           10:(.291,9.743,.45),11:(.270,9.959,.38),12:(.271,9.547,.58)}
    mounds=[]
    for prefix,count in ((MOSS,4),(GRASS,12)):
        for i in range(1,count+1):
            obj=scene.objects[f'{prefix}{i:02}']
            m=Plant(2400+i if prefix==MOSS else 5500+i)
            if prefix==MOSS:
                m.moss(obj)
                mounds.append(m)
            else:
                m.grass(obj,mounds[(i-1)//3],slots.get(i))
            m.replace(obj,mat)
    bpy.context.view_layer.update()
