"""貓咪格鬥街機。機殼截面及印刷位置使用毫米，顯示面獨立換格。"""

from math import cos, pi, sin, tau
from pathlib import Path

from mathutils import Vector

from screen_atlas import ScreenAtlas, drive
from study_desk import Mesh, finish, rectangle


ART = Path(__file__).with_name('arcade')
SCREEN = ScreenAtlas('2f_arcade', (
    ('fight', 30, 2),
    ('versus', 15, 4),
    ('ko', 15, 4),
))
TILT = .19
CRT = (0, -135, 1440)


def uv(u, v):
    return u/2048, 1-v/2048


def front(y, z, angle=0):
    """以面板中心為原點，向上及朝玩家的方向建立傾斜平面。"""
    c, s = cos(angle), sin(angle)
    return lambda x, h, t: (x, y+h*s-t*c, z+h*c+t*s)


def deck(x, y, t):
    return x, y, 1020+(y+372)*.106+t


def panel(mesh, mat, plane, x, h, w, d, t, depth, radius, bevel=0, decal=None, steps=1):
    cap = mapping = None
    if decal:
        cap, u, v, du, dv = decal
        p = Vector(plane(x,h,t+depth))
        up = Vector(plane(x,h+1,t+depth))-p
        def mapping(q):
            return uv(u+du*(.5+(q[0]-x)/w), v+dv*(.5-(Vector(q)-p).dot(up)/(d*up.length_squared)))
    mesh.block(mat,x,h,w,d,radius,t,depth,bevel,steps=steps,cap=cap,uv=mapping,transform=plane)


def shell(mesh, body, rim, trim, ink, art):
    # 沿機身側影擠出兩塊側板。轉折處的封邊以相鄰兩段的內法線等距縮進。
    side = [(-281,55),(432,55),(455,82),(455,1915),(444,1954),(318,2070),
            (279,2090),(-329,2090),(-358,2070),(-368,2040),(-333,1835),
            (-305,1809),(-154,1773),(-117,1739),(-242,1091),(-277,1050),
            (-474,1009),(-504,986),(-504,912),(-474,881),(-350,811),
            (-303,747),(-303,77)]
    normals = []
    for i, (y,z) in enumerate(side):
        a,b = side[i-1]
        normals.append(Vector((b-z,y-a)).normalized())
    inset = []
    for i,n in enumerate(normals):
        other = normals[(i+1)%len(side)]
        inset.append((n+other)/(1+n.dot(other)))
    for sign in (-1,1):
        layers = []
        for x,pad,mat in [(445,4,body),(450,0,body),(458,0,trim),(477,0,rim),
                          (484,4,rim),(490,10,trim)]:
            row = [(sign*x,y+pad*q.x,z+pad*q.y) for (y,z),q in zip(side,inset)]
            layers.append((mat,row if sign==1 else row[::-1]))
        # 兩塊側板分取同一張胡桃木紋的左右半幅。
        u = 0 if sign<0 else 490
        mesh.loft(layers,cap=art,mapping=lambda p:uv(u+(472-p[1])/2,(2090-p[2])*.993))
    # 機身後蓋、操作台下方的斜撐與底座。
    core = [(-230,66),(450,66),(450,1926),(304,2078),(-329,2078),
            (-288,1822),(0,1740),(-132,1040),(-494,973),(-494,915),
            (-275,794),(-230,718)]
    mesh.loft([(body,[(x,y,z) for y,z in core]) for x in (-448,448)])
    mesh.block(ink,0,74,936,710,28,0,73,8,steps=2)
    mesh.block(trim,0,74,942,713,20,41,19,4,steps=2)
    panel(mesh,body,front(-228,439),0,0,894,764,0,26,13,5,(art,1000,640,890,750))


def cabinet_faces(mesh, body, rim, trim, ink, metal, glass, art):
    # 燈箱下緣往內收。喇叭孔以面板印刷呈現。
    top = front(-316,1947,-.157)
    panel(mesh,ink,top,0,0,902,275,-45,55,19,5,steps=2)
    panel(mesh,rim,top,0,0,874,231,9,8,14,3,steps=2)
    panel(mesh,ink,top,0,0,860,218,16,8,10,2,(art,1000,10,1024,246),2)
    slope = front(CRT[1],CRT[2],TILT)
    panel(mesh,ink,slope,0,0,900,735,-88,78,18,5,steps=2)
    panel(mesh,glass,slope,0,0,780,587,-11,11,30,steps=4)
    # 中間保留真正的開口，讓動畫在內圈之後播放。外框依序收進玻璃。
    prev = None
    for w,h,r,t,mat in [(897,713,20,-12,body),(897,713,20,17,body),
                        (874,690,22,27,trim),(814,630,46,27,body),
                        (805,621,45,27,rim),(791,607,44,25,ink),
                        (738,556,38,10,metal),(729,547,36,8,ink),
                        (729,547,36,-1,ink)]:
        start = len(mesh.verts)
        mesh.verts.extend(slope(x,hgt,t) for x,hgt in rectangle(0,0,w,h,r,5))
        n = len(mesh.verts)-start
        if prev is not None:
            for i in range(n):
                j = (i+1)%n
                mesh.face((prev+i,prev+j,start+j,start+i),mat)
        prev = start
    panel(mesh,ink,slope,0,-355,895,63,-17,48,8,3,(art,1000,1410,900,70))
    # 操作面、前緣防撞條及印刷面板。
    panel(mesh,body,deck,0,-368,976,358,-111,100,22,7,steps=2)
    panel(mesh,rim,deck,0,-368,976,358,-25,16,22,4,steps=2)
    panel(mesh,ink,deck,0,-372,958,348,-10,10,17,4,(art,996,270,1032,358),2)
    panel(mesh,body,front(-545,940),0,0,934,76,0,5,10,2,(art,1000,1500,950,80))


def coin_door(mesh, ink, metal, chrome, brass, art):
    p = front(-254,546)
    def plate(mat,x,z,w,h,t,depth,r=6,b=0):
        panel(mesh,mat,p,x,z,w,h,t,depth,r,b)
    plate(ink,0,0,374,440,-1,17,21,6)
    plate(metal,0,0,350,419,15,8,13,4)
    panel(mesh,ink,p,0,0,327,388,22,6,11,2,(art,1000,1600,320,380))
    for x in (-79,79):
        # 黃銅投幣鍵、硬幣槽與內縮退幣擋片。
        plate(metal,x,69,92,96,27,14,9,4)
        plate(brass,x,69,74,80,40,12,8,5)
        plate(ink,x,69,15,53,51,3,5,1)
        plate(metal,x,-79,91,85,27,19,8,4)
        plate(ink,x,-79,74,66,45,3)
        plate(chrome,x,-71,60,42,47,3,3,1)
        plate(metal,x,-109,72,9,47,8,3,1)
    for x in (-148,148):
        for z in (-175,175):
            plate(chrome,x,z,10,10,27,3,4)
    plate(chrome,0,-4,32,32,27,8,15,2)
    plate(ink,0,-4,5,19,34,2,2)


def control_panel(mesh, ink, metal, chrome, colors):
    def spun(x,y,sections,steps):
        rows = [(mat,[deck(x+radius*cos(tau*i/steps),y+radius*sin(tau*i/steps),z)
                      for i in range(steps)]) for radius,z,mat in sections]
        mesh.loft(rows,smooth=True)
    def button(x,y,mat,r):
        spun(x,y,[(r,-1,ink),(r,5,ink),(.89*r,8,metal),(.78*r,8,ink),
                  (.78*r,15,mat),(.66*r,19,mat)],12)
    for player,(ball,face) in enumerate(colors):
        shift = 469*player
        x = shift-356
        spun(x,-369,[(56,-1,ink),(56,6,ink),(46,10,metal),(27,11,ink),
                     (17,17,ink),(11,17,metal),(11,106,chrome),(16,108,metal)],16)
        # 球頭保持正圓，桿身的橡膠蓋順著面板斜度貼合。
        mesh.loft([(ball,[(x+46*cos(a)*cos(tau*j/16),-369+46*cos(a)*sin(tau*j/16),
                            1166+46*sin(a)) for j in range(16)])
                   for a in [pi*i/16 for i in range(-7,8,2)]],smooth=True)
        button(shift-310,-245,chrome,22)
        for i,y in enumerate((337,318,330)):
            for j in range(2):
                button(shift-215+i*73,-y-75*j,ball if not j else face,32)


def build(col, item, pos, light):
    body = finish('街機 ・ 霧面深紫','41354B',.64)
    rim = finish('街機 ・ 胡桃木封邊','845138',.53)
    trim = finish('街機 ・ 深木滾邊','613B2D',.51)
    ink = finish('街機 ・ 消光膠框','24202B',.49)
    metal = finish('街機 ・ 鐵灰','4F4956',.46,.38)
    chrome = finish('街機 ・ 霧銀','A8A19A',.39,.54)
    glass = finish('街機 ・ 黑玻璃','0C0D1B',.21,.18)
    pink = finish('街機 ・ 灰櫻','D29291',.38)
    blue = finish('街機 ・ 霧藍','8AB2BF',.38)
    ivory = finish('街機 ・ 象牙白','D9C7AD',.43)
    brass = finish('街機 ・ 仿古黃銅','BB9158',.43,.46)
    art = finish('街機 ・ 胡桃木與面板印字','754630',.58,art=ART/'cabinet.png')
    mesh = Mesh()
    shell(mesh,body,rim,trim,ink,art)
    cabinet_faces(mesh,body,rim,trim,ink,metal,glass,art)
    coin_door(mesh,ink,metal,chrome,brass,art)
    control_panel(mesh,ink,metal,chrome,[(pink,ivory),(blue,ivory)])
    ob = mesh.object(col,item['id'],'雙人格鬥街機',pos)
    for field in ('x','z','w','d','kind'):
        ob[field] = item[field]
    atlas = finish('街機 ・ 貓咪格鬥','C76488',.39,art=ART/'neko-clash.png',glow=.35)
    plate = SCREEN.display(Mesh(),ob,'街機螢幕 ・ 貓咪格鬥',atlas,
                           (-368,-276,368,276),front=3,gap=7)
    plate.location = Vector(CRT)*.001
    plate.rotation_euler.x = pi/2-TILT
    SCREEN.controls(ob,plate,'0 格鬥、1 對戰開場、2 K.O.。播放時間軸觀看動圖')
    drive(ob,light.data.driver_add('energy'),'3 if power else 0','power')
