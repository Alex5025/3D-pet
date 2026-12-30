"""露天池畔的矮松與白花杜鵑。所有枝葉沿用各自的原點，組合時不重排。"""

from math import cos, sin, sqrt, tau
from pathlib import Path

import bpy
from mathutils import Vector

from inlet_plants import Plant
from study_desk import finish


ART = Path(__file__).with_name('shrubs')
PINE = '池畔 ・ 石燈籠旁的矮松'
AZALEAS = ['池畔 ・ 白花杜鵑'] + [f'1f_spring_azalea_{i}' for i in range(2, 5)]
Z = Vector((0, 0, 1))


def radial(a):
    return Vector((cos(a), sin(a), 0))


def axes(n):
    u = n.orthogonal().normalized()
    return u, n.cross(u).normalized()


class Shrub(Plant):
    def fit(self, obj):
        # 第一株杜鵑原點不在花叢中心，以舊網格的實際兩端配準。
        for axis in range(3):
            a, b = (f(v[axis] for v in obj.bound_box) for f in (min, max))
            c, d = (f(v[axis] for v in self.verts) for f in (min, max))
            for v in self.verts:
                v[axis] = a+(v[axis]-c)*(b-a)/(d-c)

    def stem(self, line, radii, sides=7, uv=None):
        # 平行移動各截面，急轉處沿夾角平分線接續，避免木紋突然翻面。
        direction = [(b-a).normalized() for a,b in zip(line, line[1:])]
        u = direction[0].orthogonal().normalized()
        for i, (p,r) in enumerate(zip(line,radii)):
            n = (direction[max(0,i-1)]+direction[min(i,len(direction)-1)]).normalized()
            v = n.cross(u).normalized()
            u = v.cross(n)
            row = []
            for j in range(sides):
                a = tau*j/sides
                tex = uv or (.50+.47*cos(a), .012+.226*i/(len(line)-1))
                row.append(self.point(p+(cos(a)*u+sin(a)*v)*r,tex))
            if i:
                self.skin(last,row)
            else:
                self.face(tuple(reversed(row)))
            last = row
        self.face(tuple(row))


class Pine(Shrub):
    def pad(self, center, w, d, h):
        """平展的枝葉輪廓，內側用松針貼圖，外緣與頂部另長針束。"""
        phase = self.random.uniform(0,tau)
        def surface(a,r,z):
            bump = 1+.083*sin(5*a+phase)+.079*cos(3*a-phase)+.061*sin(9*a)
            tilt = .16*sin(a*3+phase)+.113*cos(a*6-phase)
            return center+Vector((w*r*cos(a)*bump,d*r*sin(a)*bump,h*(z+tilt*r)))
        def texture(a,r):
            return (.5+.487*r*cos(a+phase),.625+.364*r*sin(a+phase))
        count = 20
        profile = ((.27,-.52,1),(.72,-.39,.93),(.942,-.18,.83),(1,.13,.74),
                   (.85,.48,.573),(.61,.77,.389),(.34,.956,.22))
        for j,(r,z,t) in enumerate(profile):
            row = []
            for i in range(count):
                a = i*tau/count
                row.append(self.point(surface(a,r,z),texture(a,t)))
            if j:
                self.skin(last,row)
            else:
                self.face(tuple(reversed(row)))
            last = row
        tip = self.point(center+Z*h,texture(0,0))
        for i,k in enumerate(last):
            self.face((k,last[(i+1)%count],tip), True)

        rnd = self.random.uniform
        for j,amount in ((3,24),(4,18),(5,12),(6,7)):
            for i in range(amount):
                a = (i+rnd(-.33,.33))*tau/amount
                u = radial(a)
                v = Z.cross(u)
                r,z,_ = profile[j]
                root = surface(a,r*.93,z-.08)
                axis = (u*(1.35-r*.32)+Z*(.28+(j-3)*.39)).normalized()
                length = w*rnd(.16,.27)
                for t in range(6):
                    theta = tau*t/6+phase
                    ray = axis+v*cos(theta)*.87+axis.cross(v)*sin(theta)*.62
                    l = length*rnd(.73,1.24)
                    end = root+ray*l
                    mid = root+ray*l*.36
                    side = (v*cos(theta)+Z*sin(theta))*l*.093
                    tone = rnd(.49,.79)
                    start = self.point(root.copy(),texture(a,tone+.18))
                    left = self.point(mid-side,texture(a-.04,tone))
                    right = self.point(mid+side,texture(a+.04,tone))
                    top = self.point(end,texture(a,rnd(.08,.47)))
                    self.face((start,left,top,right))

    def grow(self):
        trunk = list(map(Vector,[(0,0,0),(.014,0,.07),(.065,-.02,.22),
                                 (.061,-.04,.326),(-.065,-.06,.515),(-.085,-.041,.63),
                                 (.037,.027,.805),(.08,.062,.896),(.039,.045,1.02),
                                 (-.065,.013,1.146)]))
        self.stem(trunk,(.106,.079,.062,.058,.05,.045,.039,.032,.026,.012),10)
        for i in range(6):
            v = radial(i*tau/6+.16*sin(7*i))*(1+.22*cos(i*5))
            self.stem([trunk[1],v*.094+Z*.033,v*.16+Z*.007],(.047,.026,.007),6)
        # 錯開各層葉盤，向燈籠伸去的右枝位在燈罩上方。
        tiers = (
            (3,(-.377,-.087,.557),.245,.213,.109),
            (4,(-.108,.392,.723),.238,.218,.13),
            (4,(.252,-.335,.718),.229,.196,.111),
            (5,(-.322,.153,.854),.234,.190,.126),
            (6,(.232,.288,.931),.224,.208,.106),
            (6,(-.108,-.284,.897),.213,.211,.118),
            (7,(.425,-.054,1.026),.204,.166,.104),
            (8,(-.302,-.016,1.064),.193,.187,.109),
            (8,(-.018,.012,1.148),.255,.217,.14),
        )
        for k,coords,w,d,h in tiers:
            p = Vector(coords)
            root = trunk[k]
            a = root.lerp(p,.40)-Z*.044
            b = root.lerp(p,.82)-Z*.084
            self.stem((root,a,b,p),(.031,.024,.017,.007),7)
            side = Z.cross(p-root).normalized()
            for sign in (-1,1):
                end = p+side*(w*.52*sign)
                self.stem((a,b.lerp(end,.62)-Z*.026,end),(.015,.01,.005),5)
            self.pad(p,w,d,h)


def swatch(i):
    return ((453+10*i)/512, .035)


class Azalea(Shrub):
    def leaf(self, p, forward, side, up, width, tint):
        # 兩側略捲，以中脈分出朝光面和背光面。
        def uv(x,t):
            return ((288+64*tint+x*30)/512,.02+t*.96)
        twist = self.random.uniform(-.43,.43)
        base = self.point(p.copy(),uv(0,0))
        mid = self.point(p+forward*.56+up*.031,uv(0,.56))
        edge = [base]
        for x,t in ((1,.31),(1,.72),(0,1),(-1,.72),(-1,.31)):
            v = p+forward*t-side*(width*x)
            v += up*(abs(x)*.055+twist*width*x-.025*t*t)
            edge.append(self.point(v,uv(x,t)))
        for i,j in enumerate(edge):
            self.face((mid,j,edge[(i+1)%6]),True)

    def flower(self,p,n,u,v,r):
        # 五裂漏斗形花冠，淺黃斑紋集中在最上方的花瓣。
        def disk(a,t):
            return (.25+.245*t*cos(a), .5+.49*t*sin(a))
        count = 25
        heart = self.point(p.copy(),disk(0,0))
        for k in range(2):
            row = []
            for i in range(count):
                a = i*tau/count
                gap = (.5-.5*cos(5*a))**2
                reach = (1-.32*gap+.06*sin(3*a)) if k else .29
                height = (.86-.28*gap+.11*sin(4*a)+.105*cos(a)) if k else .47
                q = p+((u*cos(a)+v*sin(a))*reach+n*height)*r
                row.append(self.point(q,disk(a,.99 if k else .28)))
            if k:
                self.skin(last,row)
            else:
                for i,j in enumerate(row):
                    self.face((heart,j,row[(i+1)%count]),True)
            last = row
        for i in range(5):
            a = i*tau/5
            w = (u*cos(a)+v*sin(a))
            tip = p+r*(n*self.random.uniform(.76,1.04)+w*.206+u*.08)
            side = n.cross(w)*r*.029
            self.face((self.point(p-side,swatch(3)),self.point(p+side,swatch(3)),
                       self.point(tip+side,swatch(3)),self.point(tip-side,swatch(3))))
            cap = [self.point(tip+r*.068*(u*cos(t*tau/4)+v*sin(t*tau/4)),swatch(2))
                   for t in range(4)]
            top = self.point(tip+n*r*.098,swatch(2))
            for j,h in enumerate(cap):
                self.face((h,cap[(j+1)%4],top))

    def shoot(self, root, n, u, v, turn, bud):
        # 花梗從葉心往空隙伸出，花苞的五片花瓣向內捲收。
        a = turn*tau/8
        axis = (n+(u*cos(a)+v*sin(a))*.53).normalized()
        side = axis.cross(u).normalized()
        across = side.cross(axis)
        base = root+axis*.195
        self.stem((root,base),(.015,.012),5,swatch(1))
        if not bud:
            self.flower(base,axis,across,side,.151)
            return
        for j,(height,r) in enumerate(((0,.022),(.076,.065),(.145,.042))):
            row = []
            for i in range(10):
                a = i*tau/10+.24*j
                z = height-(.034 if j==2 and i%2 else 0)
                pos = base+axis*z+(across*cos(a)+side*sin(a))*r
                row.append(self.point(pos,(.25+(.08+.042*j)*cos(a),.5+.34*sin(a))))
            if j:
                self.skin(last,row)
            else:
                self.face(tuple(reversed(row)))
            last = row
        tip = self.point(base+axis*.117,(.25,.5))
        for i,h in enumerate(last):
            self.face((h,last[(i+1)%10],tip),True)

    def grow(self,blossoms,shoots=()):
        rnd = self.random.uniform
        phase = rnd(0,tau)
        origin = Vector((.07,-.016,0))
        for i in range(8):
            a = i*tau/8
            self.stem((origin,radial(a)*.21+Z*.25,radial(a)*.61+Z*.40),
                      (.048,.035,.018),5,swatch(0))
        # 內葉遮住枝條之間的空隙。
        for i,(r,h) in enumerate(((.26,.145),(.68,.242),(.77,.415),(.54,.724),(.23,.888))):
            row = []
            for j in range(17):
                a = j*tau/17
                q = radial(a)*r*rnd(.93,1.07)+Z*(h+rnd(-.045,.045))
                row.append(self.point(q,(.936+.054*cos(a),.53+.41*sin(a))))
            if i:
                self.skin(last,row)
            else:
                self.face(tuple(reversed(row)))
            last = row
        self.face(tuple(row))

        count = 34
        for k in range(count):
            a = phase+k*2.3999632
            r = sqrt((k+.35)/count)
            w = radial(a)
            p = w*(.82*r)+Z*(.948-.644*r*r+rnd(-.053,.053))
            n = (w*(r*1.54)+Z*(1-.58*r*r)).normalized()
            v = w.cross(Z)
            u = v.cross(n)
            flowering = k in blossoms
            base = p+n*(.142 if flowering else .014)
            self.stem((p-n*.212,base),(.027,.014),5,swatch(1))
            for i in range(8):
                angle = tau*i/8+rnd(-.19,.19)
                f = u*cos(angle)+v*sin(angle)
                forward = f*rnd(.206,.345)+n*rnd(.081,.168 if flowering else .235)
                self.leaf(p,forward,n.cross(f),n,rnd(.068,.105),
                          self.random.choice((0,0,1,2)))
            for site,turn,bud in shoots:
                if site==k:
                    state = self.random.getstate()
                    self.shoot(p,n,u,v,turn,bud)
                    self.random.setstate(state)
            if flowering:
                state = self.random.getstate()
                self.flower(base,n,u,v,rnd(.161,.203))
                self.random.setstate(state)


def refine(scene):
    tree = Pine(198)
    obj = scene.objects[PINE]
    tree.grow()
    tree.fit(obj)
    tree.replace(obj,finish('池畔矮松 ・ 松針與樹皮','426639',.81,art=ART/'pine_bark_needles.png'))
    flowers = finish('白花杜鵑 ・ 葉脈與花斑','527740',.73,art=ART/'azalea_flowers.png')
    # 各株向空曠處開花，避開南岸石塊、鄰株枝葉和湯口的草尖。
    layouts = (
        (358, (0,3,5,7,9,11,13,15,21,26,28)),
        (431, (11,13,15,19,21,26)),
        (400, (3,5,9,11,13,17,21,24,26,28)),
        (365, (3,7,11,13,17,21,24,26,30)),
    )
    # 每枝指定葉叢編號、繞枝的八方位及是否含苞，讓花面避開鄰株和池石。
    details = (
        (),
        ((28,3,False),(6,7,False),(10,1,False),
         (25,6,True),(9,6,True),(23,2,True),(2,2,True)),
        ((27,7,False),(14,1,False),
         (2,1,True),(22,3,True),(1,3,True),(33,3,True)),
        ((23,0,False),(8,4,False),
         (29,7,True),(18,7,True),(4,0,True),(5,7,True)),
    )
    for name,(seed,blossoms),shoots in zip(AZALEAS,layouts,details):
        obj = scene.objects[name]
        shrub = Azalea(seed)
        shrub.grow(blossoms,shoots)
        shrub.fit(obj)
        shrub.replace(obj,flowers)
    bpy.context.view_layer.update()
