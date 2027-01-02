"""露天湯池浮楓。取樣原有水面，將水流、浮力和轉動阻尼烘焙成可攜的循環。"""

from math import tau

import numpy as np
from mathutils.bvhtree import BVHTree


LEAVES = tuple(f'1f_onsen_maple_leaf_{i}' for i in range(1, 6))
PERIOD = 600
WAVE = 60


def _water(pool, inlet, tray, bubbles):
    """沿用水光的正弦、餘弦及插值。只改內部水點高度，池岸和池底固定。"""
    keys = pool.data.shape_keys.key_blocks
    poses = [np.array([v.co for v in keys[k].data]) for k in ('Basis', 'Tide', 'Surge', 'Ebb')]
    base, opposite, ahead, behind = poses
    still = (base+opposite)*.5
    cosine, sine = (base-opposite)*.5, (ahead-behind)*.5
    free = (np.linalg.norm(cosine[:, :2], axis=1)+np.linalg.norm(sine[:, :2], axis=1)) > 1e-7
    points = still[:, :2]+np.array(pool.location[:2])
    distance = lambda target: np.linalg.norm(points-np.array(target.location[:2]), axis=1)
    r, s, h = distance(inlet), distance(tray), distance(bubbles)

    # 落水點的行進波和沿池壁折返的波疊加。在浮盆和既有水輪下衰減，水紋不陷入水中。
    height = .0022*np.exp(1j*6.4*r) + .00094*np.exp(1j*(5*points[:, 0]+3*points[:, 1]))
    clear = np.minimum(np.minimum(r-.53, s-.62), h-.30)
    height *= free*(.28+.72*np.clip(clear/.24, 0, 1))
    cosine[:, 2], sine[:, 2] = height.real, height.imag
    for name, c, s in (('Basis', 1, 0), ('Tide', -1, 0), ('Surge', 1, 1), ('Ebb', 1, -1)):
        values = still[:, 2]+cosine[:, 2]*c+sine[:, 2]*s
        for i in np.flatnonzero(free):
            keys[name].data[int(i)].co.z = values[i]
            if name == 'Basis':
                pool.data.vertices[int(i)].co.z = values[i]
    # 只平滑池面，池壁保留硬邊。避免 glTF 因逐三角形的法線而重複匯出水面頂點。
    top = still[:, 2].max()
    for face in pool.data.polygons:
        if len(face.vertices) == 3 and all(still[i, 2] > top-.00001 for i in face.vertices):
            face.use_smooth = True
    pool.data.update()

    # 每三幀一個水面關鍵格，直接使用實際權重，連同非等速的波形一起取樣。
    curves = keys.id_data.animation_data.action.layers[0].strips[0].channelbags[0].fcurves
    def weight(key):
        path = keys[key].path_from_id('value')
        f = next(curve for curve in curves if curve.data_path == path)
        return np.array([f.evaluate(i+1) for i in range(WAVE)])
    c = 1-2*weight('Tide')
    s = weight('Surge')-weight('Ebb')
    still += np.array(pool.location)
    moving = still+c[:, None, None]*cosine+s[:, None, None]*sine
    top = still[:, 2].max()
    faces = [tuple(p.vertices) for p in pool.data.polygons
             if len(p.vertices)==3 and min(still[i, 2] for i in p.vertices)>top-.00001]
    return still, moving, faces


def _response(forcing, frequency, damping, fps):
    """解 x'' + damping*x' + frequency²*x = forcing 的週期穩態，首尾共享位移與速度。"""
    omega = tau*np.fft.rfftfreq(len(forcing), 1/fps)
    gain = frequency**2-omega**2+1j*damping*omega
    return np.fft.irfft(np.fft.rfft(forcing)/gain, n=len(forcing))


def _drift(center, radius, still, moving, fps):
    # 葉片周圍的水點加權擬合局部流速與剪切。水流偏轉先帶動葉身，再緩慢轉動葉柄。
    xy = still[:, :2]-center
    w = np.exp(-np.sum(xy**2, axis=1)/(.14+radius*.45)**2)
    basis = np.column_stack((np.ones(len(xy)), xy))
    fit = np.linalg.pinv(basis*w[:, None])*w
    flow = fit @ (moving[:, :, :2]-still[:, :2])
    velocity = (np.roll(flow,-1,axis=0)-np.roll(flow,1,axis=0))*(fps/2)
    vx, vy = velocity[:, 0].T
    curl = .5*(velocity[:, 1, 1]-velocity[:, 2, 0])
    # 在快速水紋之外疊加較慢的回流，三個不同尺度的渦流均由池中位置決定。
    x, y = center
    phase = tau*np.arange(PERIOD)/PERIOD
    ux = np.tile(vx, PERIOD//WAVE)*.68 + .008*np.cos(3*phase+2.1*y) + .004*np.sin(phase+2.5*x)
    uy = np.tile(vy, PERIOD//WAVE)*.68 + .007*np.sin(2*phase+2.5*x) - .003*np.cos(phase+2.1*y)
    spin = np.tile(curl, PERIOD//WAVE)+.5*(.0175*np.cos(2*phase+2.5*x)+.0168*np.sin(3*phase+2.1*y))
    drag = 1/(.07+radius*2.5)
    # 弱回復力代表有限循環水域的回流。大葉的慣性較明顯。
    dx, dy = (_response(drag*speed, .98, drag, fps) for speed in (ux, uy))
    yaw = _response(drag*(spin+1.65*uy-1.2*ux), .68, drag*.8, fps)
    return dx, dy, yaw


def _motion(obj, still, moving, water, fps):
    # 只採葉面外緣，葉柄圓柱不參與浮力估算。
    tips = np.array([v.co for v in obj.data.vertices[1:11]])
    radius = np.linalg.norm(tips[:, :2], axis=1).max()
    x, y, z = obj.location
    dx, dy, yaw = _drift(np.array((x, y)), radius, still, moving, fps)
    u, v = tips[:, :2].T
    co, si = np.cos(yaw)[:, None], np.sin(yaw)[:, None]
    xx, yy = co*u-si*v, si*u+co*v
    # 對實際變形中的水面三角形投射，按各葉尖下的水位求浮力與力矩。
    levels = np.empty_like(xx)
    for k, row in enumerate(levels):
        for i in range(len(row)):
            p = (x+dx[k]+xx[k,i], y+dy[k]+yy[k,i], z+.1)
            pt = water[k % WAVE].ray_cast(p, (0, 0, -1))[0]
            if pt is None:
                raise ValueError(f'{obj.name} 第 {k+1} 幀超出水面')
            row[i] = pt.z
    plane = np.linalg.pinv(np.column_stack((u, v, np.ones(len(u))))) @ levels.T
    # 迎水側受壓微抬。先在葉片自己的兩軸估計傾角，再套用繞垂直軸的旋轉。
    ax, ay = (np.roll(s,-1)-2*s+np.roll(s,1) for s in (dx, dy))
    a = (co[:,0]*ax+si[:,0]*ay)*fps**2
    b = (co[:,0]*ay-si[:,0]*ax)*fps**2
    freq = 13/(.65+radius*5)
    def buoyancy(goal):
        return _response(goal*freq**2, freq, 1.54*freq, fps)
    rx = buoyancy(plane[1]-.095*b)
    ry = buoyancy(-plane[0]+.095*a)
    # 各葉尖接觸面共同限制最大下沉。用柔和的上包絡，避免支撐點交替造成抽動。
    need = levels-z-tips[:, 2]-rx[:, None]*v+ry[:, None]*u
    target = need.mean(axis=1)+.00076
    limit = need.max(axis=1)+.00016
    bob = buoyancy(target)
    dz = (bob+limit+np.hypot(bob-limit,.00032))*.5
    return np.column_stack((dx,dy,dz,rx,ry,yaw))


def animate(scene):
    """在 water_surfaces.refine 之後執行。只在獨立、尚未掛動畫的浮葉上新增曲線。"""
    objs = scene.objects
    leaves = [objs[k] for k in LEAVES]
    if any(o.parent or o.animation_data or o.rotation_mode!='XYZ' for o in leaves):
        raise ValueError('浮葉已有綁定，請先確認原場景')
    data = _water(objs['1f_onsen_pool'], objs['1f_onsen_inlet_ripple'],
                  objs['1f_floating_tray'], objs['1f_onsen_bubbles'])
    still, moving, faces = data
    water = [BVHTree.FromPolygons(frame.tolist(), faces, all_triangles=True) for frame in moving]
    for obj in leaves:
        motion = _motion(obj, still, moving, water, scene.render.fps/scene.render.fps_base)
        for i in range(0, PERIOD+1, 2):
            sample = motion[i % PERIOD]
            obj.delta_location = sample[:3]
            obj.delta_rotation_euler = sample[3:]
            for attr in ('delta_location','delta_rotation_euler'):
                obj.keyframe_insert(data_path=attr, frame=i+1)
        action = obj.animation_data.action
        action.name = obj.name+'_flow'
        for curve in action.layers[0].strips[0].channelbags[0].fcurves:
            for point in curve.keyframe_points:
                point.interpolation = 'LINEAR'
            curve.modifiers.new('CYCLES')
    scene.frame_set(scene.frame_current)


def prepare_export(scene):
    """Blender 儲存後將增量轉為 glTF 的平移與旋轉，保留五片葉子各自的原點。"""
    for name in LEAVES:
        obj = scene.objects[name]
        action = obj.animation_data.action
        for curve in action.layers[0].strips[0].channelbags[0].fcurves:
            attr = curve.data_path.removeprefix('delta_')
            if attr == curve.data_path:
                raise ValueError('請在未轉換的 Blender 場景執行')
            offset = getattr(obj,attr)[curve.array_index]
            curve.data_path = attr
            for point in curve.keyframe_points:
                point.co.y += offset
            curve.update()
        obj.delta_location = (0,0,0)
        obj.delta_rotation_euler = (0,0,0)
    scene.frame_set(1)
