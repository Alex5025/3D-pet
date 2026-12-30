"""電玩室電視櫃上的兩台遊戲主機。以毫米建模，機身、手把和底座均可個別選取。"""

from math import cos, pi, radians, sin, tau
from pathlib import Path

from study_desk import Mesh, finish, rectangle


# 配合箱庭家具的視覺比例。遊戲機的正面在局部 -Y，放上櫃後朝房間內側。
SCALE = 1.28


def place(mesh, col, name, label, pos, yaw, parent=None):
    mesh.verts = [tuple(v*SCALE for v in p) for p in mesh.verts]
    ob = mesh.object(col,name,label,pos,parent=parent)
    ob.rotation_euler.z = radians(yaw)
    return ob


def front(x,z,t):
    return x,-t,z


def turned(mesh, x, y, profile, n=12, *, plane=None, cap=None, mapping=None):
    rows = []
    for z,r,m in profile:
        points = [(x+r*cos(i*tau/n),y+r*sin(i*tau/n),z) for i in range(n)]
        if plane:
            points = [plane(*p) for p in points]
        rows.append((m,points))
    mesh.loft(rows,cap=cap,mapping=mapping,smooth=True)


def key(mesh, colors, x, y, z, r, index, upright=False):
    # 每個圖示佔 128 × 128 像素。手把按鍵與掌機按鍵共用一張圖。
    dark, art = colors['rubber'],colors['art']
    button = colors['pearl'] if 8<=index<12 else dark
    def mapping(p):
        a,b = p[0],p[2] if upright else p[1]
        return ((4.5+index%4+.48*(a-x)/r)/8,1-(.5+index//4-.48*(b-y)/r)/4)
    turned(mesh,x,y,[(z-(.4 if upright else 7),r,dark),(z+1.4,r,button),(z+2,.91*r,button)],10,
           plane=front if upright else None,cap=art,mapping=mapping)


def stick(mesh, colors, x, y, z, accent, upright=False):
    rubber,edge = colors['rubber'],colors['edge']
    turned(mesh,x,y,[(z-.6,10,rubber),(z+.7,10,accent),(z+1.6,9,accent),
                     (z+2,6.7,rubber),(z+6,4,rubber),(z+7.5,8,edge),
                     (z+10,8.3,rubber),(z+11,7.4,edge),(z+10.4,5.9,rubber)],
           14,plane=front if upright else None)


def ps5(colors):
    mesh = Mesh()
    white,black,edge,steel,blue = [colors[k] for k in ('pearl','ink','edge','alloy','blue')]
    # 金屬環座與霧面底盤。
    turned(mesh,0,0,[(0,73,black),(2,75,steel),(5,75,steel),(7,72,steel),(7,64,black)],32)
    mesh.block(black,0,0,62,159,20,6,8,3,steps=3)
    # 中脊向上略收。前方保留兩個 USB-C 孔和電源鍵。
    mesh.loft([(black,[(x,y,h) for x,y in rectangle(0,0,w,d,7,3)])
               for h,w,d in [(12,43,185),(22,46,192),(318,46,192),(336,42,184),(341,38,174)]],smooth=True)
    for h in (91,111):
        mesh.block(steel,1,h,12,5,2.4,95.7,1,.3,steps=2,transform=front)
        mesh.block(black,1,h,9.6,3.3,1.5,96.5,.5,steps=2,transform=front)
    mesh.block(steel,0,33,3.1,18,1,95.7,1.1,.3,steps=2,transform=front)
    # 左右兩翼的外緣、腰線、上緣逐截變化。光碟機在右側下半部隆起。
    for s in (-1,1):
        def section(h, radius, drive, nose, back, slope):
            inner = 18+max(0,h-322)*.42
            outer = radius+drive*(s>0)
            shape = [(inner,-nose+6),(inner+2,-nose+1),(outer-4,-nose),
                     (outer,-nose+4),(outer+1,-nose+19),(outer*.72+radius*.28,-47),
                     (radius+drive*.38*(s>0),10),(radius,69),(radius-1,back-4),
                     (radius-5,back),(inner+1,back-1),(inner,back-6)]
            return [(s*x,y,h+slope*(y+nose)/(back+nose)) for x,y in (shape if s>0 else shape[::-1])]
        low = [(13,31,23,96,94,0),(17,35,26,101,99,0),(37,34,27,102,100,0),
               (145,31,27,101,102,2),(177,30,24,100,103,4),(200,30,11,99,104,6),
               (219,30,1,99,104,8),(230,30,0,99,104,10)]
        high = [(234,30,0,99,104,10),(271,31,0,100,104,5),(312,35,0,103,103,-3),
                (338,39,0,108,101,-11),(363,46,0,114,98,-18),(366,45,0,114,97,-18)]
        mesh.loft([(white,section(*p)) for p in low],smooth=True)
        mesh.loft([(black,section(*p)) for p in [(228,28,0,97,103,10),(236,28,0,97,103,10)]])
        mesh.loft([(white,section(*p)) for p in high],smooth=True)
        # 內側燈帶與散熱格柵。
        mesh.block(blue,17.2*s,276,2.6,112,1.2,95.6,2,.4,steps=2,transform=front)
        mesh.block(black,14*s,1,9,165,3,339,5,1,steps=1)
        for i in range(12):
            mesh.block(edge,14*s,12*i-66,9,3,1,343,2,steps=1)
    mesh.block(black,44,102,5.5,134,2.5,99.6,3,.4,steps=2,transform=front)
    mesh.block(edge,44,27,4,6,1.5,100.6,2,.3,steps=2,transform=front)
    return mesh


def controller(colors, cover):
    mesh = Mesh()
    ink,rubber,blue = [colors[k] for k in ('ink','rubber','blue')]
    # 由掌根往肩鍵收合，左右的尖端自然往下，兩隻握柄留出指間空間。
    for s in (-1,1):
        rows = []
        for y,x,w,h,r in [(-53,65,1.5,7,1.5),(-51,65,8,8,6),(-46,65,13,11,11),(-31,61,18,17,17),
                          (-14,56,21,23,21),(5,52,26,27,22),(24,49,25,29,20),
                          (35,49,19,30,16),(41,48,13,31,11)]:
            rows.append((cover,[(s*x+w*cos(a),y,h-r*sin(a)) for a in (i*tau/16 for i in range(16))]))
        mesh.loft(rows,smooth=True)
        mesh.block(ink,48*s,36,30,21,9,4,30,4,steps=2)
        mesh.block(rubber,48*s,41,28,14,6,31,9,3,steps=2)
    mesh.loft([(ink,[(x,y,z) for x,y in rectangle(0,cy,w,d,r,4)]) for z,cy,w,d,r in [
        (13,10,74,36,13),(17,9,87,43,15),(28,8,97,58,20),
        (35,8,98,60,21),(40,8,91,57,20)]],smooth=True)
    mesh.block(blue,0,18,67,39,9,39,3,1,steps=3)
    mesh.block(cover,0,18,64,36,8,41,4,1.6,steps=3)
    for s in (-1,1):
        turned(mesh,s*22,-11,[(34,14,ink),(40,13,rubber),(41,10,ink)])
        stick(mesh,colors,s*22,-11,40,ink)
    for i,(x,y) in enumerate(((11,0),(0,-11),(0,11),(-11,0))):
        key(mesh,colors,51+x,13+y,48.7,4.75,8+i)
        mesh.block(rubber,-51+x*.82,13+y*.82,7.5 if x else 9,9 if x else 7.5,2,41,10,1,steps=1)
    turned(mesh,0,-9,[(39,4,rubber),(41.5,4,colors['alloy'])])
    mesh.block(colors['alloy'],0,-17,8,2.5,1,39,2,.5,steps=2)
    for x in range(-8,9,4):
        mesh.block(rubber,x,5,1.4,1.4,.6,44.7,.5,steps=1)
    return mesh


def dock(colors):
    mesh = Mesh()
    shell,ink,art = colors['slate'],colors['ink'],colors['art']
    # 前後壁保留 18 mm 的插槽，主機拔出後仍看得到槽底。
    mesh.block(ink,0,0,193,48,6,0,8,1.3,steps=2)
    mesh.block(shell,0,59.5,201,111,8,9,17,2,steps=4,transform=front)
    mesh.block(shell,0,59.5,201,111,8,9,17,2,steps=4,
               transform=lambda x,h,t:(-x,t,h))
    mesh.block(shell,0,60,89,89,1,25.8,.3,steps=1,cap=art,
               uv=lambda p: (.25+p[0]/181,.5+(p[2]-60)/91),transform=front)
    mesh.block(colors['green'],-91,15,9,2.8,1.3,25.8,.5,steps=2,transform=front)
    for h in (58,80):
        mesh.block(ink,-17,h,6,14,1,100,1,steps=1,transform=lambda y,z,t:(-t,-y,z))
    return mesh


def joycon(colors,side):
    mesh = Mesh()
    dark,edge,ink = colors['slate'],colors['edge'],colors['ink']
    accent = colors['aqua' if side<0 else 'orange']
    # 靠近主機的一邊是直邊，外輪廓的兩端收圓。
    def shell(pad,t):
        right = 17-pad
        pts = [(-right,-58+pad),(0,-58+pad)]
        for j in range(6):
            a = -pi/2+j*pi/10
            pts.append((2+(15-pad)*cos(a),-43+(15-pad)*sin(a)))
        for j in range(6):
            a = j*pi/10
            pts.append((2+(15-pad)*cos(a),43+(15-pad)*sin(a)))
        pts.append((-right,58-pad))
        return [(side*x,-t,h) for x,h in (pts if side==1 else pts[::-1])]
    mesh.loft([(m,shell(p,t)) for p,t,m in [(2,-8,ink),(0,-6,ink),(0,5,dark),(1.5,7,dark)]])
    mesh.block(accent,-side*15.2,0,2.2,108,1,6.8,.5,steps=1,transform=front)
    mesh.block(ink,0,11,28,9,3,34,19,1.5,steps=2)
    mesh.block(edge,0,1,25,10,3,55,4,1,steps=2)
    stick(mesh,colors,0,26 if side<0 else -8,7,accent,True)
    for i,(a,b) in enumerate(((9,0),(0,-9),(0,9),(-9,0))):
        key(mesh,colors,a,b+(-9 if side<0 else 25),7,3.9,
            (5,6,4,7)[i] if side<0 else i,True)
    if side>0:
        key(mesh,colors,-6,-30,7,5.2,15,True)
        key(mesh,colors,-6,-46,7,4.2,12,True)
    else:
        mesh.block(ink,6,-31,9,9,1.5,6.8,1.6,.5,steps=1,transform=front)
        turned(mesh,6,-31,[(8,3,edge),(9,3,edge)],plane=front)
    key(mesh,colors,-side*9,48,7,4.5,13 if side>0 else 14,True)
    return mesh


def cases(col, x, y, top):
    art = finish('遊戲盒 ・ 封面與盒脊','E8E1D5',.44,
                 art=Path(__file__).with_name('consoles')/'cases.png')
    for i,(name,count,tint,dy) in enumerate([('ps5',3,'355FC8',-.349),('switch2',4,'E33845',.77)]):
        plastic = finish('遊戲盒 ・ '+('紅' if i else '藍'),tint,.31)
        mesh = Mesh()
        for j in range(count):
            # 以同一種平放的盒子建模。紅盒收納時將整盒豎起，盒脊仍朝外。
            def orient(a,b,h):
                return ((j-1.5)*14-h,b,a+74) if i else (a-j*2,b+j*3,h+7+j*14)
            row = 6-j if i else j
            mesh.block(plastic,0,0,148,111,2.5,-7,14,1.2,steps=1,transform=orient)
            mesh.block(plastic,0,0,144,10,1.3,55.3,.5,steps=1,cap=art,
                       transform=lambda a,h,t:orient(a,-t,h),
                       uv=lambda p: (.5+((74-p[2]) if i else p[0]+j*2)/148,
                                     1-(row+.5-(p[0]-(j-1.5)*14 if i else p[2]-7-j*14)/11)/16))
            if j==(0 if i else count-1):
                mesh.block(plastic,0,0,143,106,2,6.9,.3,steps=1,cap=art,transform=orient,
                           uv=lambda p: ((i+.5+(-p[1] if i else p[1]-j*3)/110)/2,
                                         (.5-((74-p[2]) if i else p[0]+j*2)/145)*.56))
        place(mesh,col,'2f_'+name+'_games',('Switch 2' if i else 'PS5')+' 遊戲盒',
              (x+.078,y+dy,top),90)


def build(col, x, y, top):
    cases(col,x,y,top)
    colors = {name:finish('主機 ・ '+label,hexcode,roughness,metal)
              for name,label,hexcode,roughness,metal in [
                  ('pearl','陶瓷白','F3F3F7',.32,.07),('mist','霧藍','B5CBEE',.39,.04),
                  ('ink','墨黑','151727',.27,.2),('rubber','橡膠','222331',.55,0),
                  ('edge','消光灰','515565',.4,.13),('alloy','霧銀','B6C1D1',.28,.59),
                  ('slate','石墨灰','353A46',.41,.06),('aqua','青藍','08CDEF',.31,0),
                  ('orange','朱橙','FF5943',.31,0),('blue','電光藍','488BFF',.23,.12),
                  ('green','連線燈','9AF471',.3,0)]}
    colors['art'] = finish('主機 ・ 面板印字','353A46',.41,.06,
                           art=Path(__file__).with_name('consoles')/'controls.png')
    place(ps5(colors),col,'2f_ps5','PS5 薄型光碟版',(x+.026,y-1.267,top),108)
    for i,(tint,dy,angle) in enumerate([('pearl',-.932,100),('mist',-.67,83)],1):
        place(controller(colors,colors[tint]),col,'2f_ps5_pad_'+str(i),
              f'PS5 無線控制器 {i}',(x+.117,y+dy,top),angle)

    # 底座留在桌面，拿起掌機時僅有左右 Joy-Con 2 跟隨。
    pos = (x+.074,y+1.127,top)
    place(dock(colors),col,'2f_switch2_dock','Switch 2 充電底座',pos,82)
    mesh = Mesh()
    mesh.block(colors['slate'],0,0,203,116,4,-7,13,1,steps=3,transform=front)
    mesh.block(colors['ink'],0,0,201.5,114.8,3,5.7,1.3,.5,steps=3,transform=front)
    mesh.block(colors['rubber'],0,0,176,99,2,6.95,.25,steps=2,transform=front)
    for i in range(9):
        mesh.block(colors['ink'],i*4-10,.1,2.6,7,1,57.8,.5,steps=1)
    for a,w in [(-88,8),(-67,21)]:
        mesh.block(colors['edge'],a,0,w,4,1,57,2,.5,steps=1)
    tablet = place(mesh,col,'2f_switch2','Switch 2 掌機',(pos[0],pos[1],top+.0662*SCALE),82)
    for side,key,label in [(-1,'l','左'),(1,'r','右')]:
        place(joycon(colors,side),col,'2f_switch2_joycon_'+key,'Joy-Con 2 '+label,
              (side*.119*SCALE,0,0),0,tablet)
