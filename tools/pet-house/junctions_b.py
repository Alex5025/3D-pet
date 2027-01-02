"""日式箱庭 B 區接合。平面座標沿建屋器的 X、進深、高度，單位為公尺。"""

from math import ceil, hypot, pi, sin


def pond_wall(box, rod, wall, stone, tiles, x, y, z, w, depth, height, yard_start):
    """石腳北端收至青苔外緣，牆身坐在石腳上，筒瓦端面錯開漆喰端面。"""
    # 玄關台座包含露出砂地 4 mm 的青苔。只裁北端，保留臨池的南端。
    trim = max(0., yard_start + .002 - (y - depth/2))
    y += trim/2
    depth -= trim
    plinth = .115
    cap = height - .032
    box(wall, x, y, z + (plinth + cap)/2, w, depth - .036, cap - plinth)
    box(stone, x, y, z + plinth/2, w + .064, depth, plinth)
    box(tiles[3], x, y, z + height, w + .076, depth + .05, .064)
    count = round(depth/.17)
    step = depth/count
    for i in range(count):
        start = y - depth/2 + i*step
        rod(tiles[i % 3], (x, start, z + height + .035),
            (x, start + step - .004, z + height + .035), .105, n=10)


def bridge_boards(box, wood, stone, x, y, z, w, depth, deck_edge, deck_height):
    """西端用通長石枕承住兩側拱腳。東端在四塊踏板內漸變，扶手隨拱線抬高。"""
    count = 15
    pitch = w/count
    thickness = .105
    west = x - w/2
    last = 1 - .5/count

    def arch(f):
        return z + .172 + .286*sin(f*pi)

    lift = deck_height - (arch(last) + thickness/2)

    def profile(f):
        t = max(0., min(1., 1 + (f - last)*count/4))
        return arch(f) + lift*t*t*(3 - 2*t)

    for i in range(count):
        left = west + i*pitch + .002
        right = west + (i+1)*pitch - .002 if i < count-1 else deck_edge
        box(wood[i % 5], (left + right)/2, y, profile((i+.5)/count),
            right - left, depth, thickness)

    # 砂地與溪岸石之間只用一塊淺基石，水中不增設橋墩。
    box(stone, west - .018, y, z + .039, .158, depth + .186, .078, .012)
    return profile


def rail(box, post, dark, beam, x, y, u, v, z, h=.95, n=5, *, shared_ends=()):
    """主欄做角柱，側欄共用指定端點（0 起點、1 終點）。三道橫材止於柱面。"""
    length = hypot(u - x, v - y)
    sections = ceil(length/1.16)
    steps = sections*n
    width = .095
    for i in range(steps + 1):
        if (i == 0 and 0 in shared_ends) or (i == steps and 1 in shared_ends):
            continue
        a = x + (u-x)*i/steps
        b = y + (v-y)*i/steps
        size = .036 if i % n else width
        box(post, a, b, z + h/2, size, size, h, .004)
        if not i % n:
            box(dark, a, b, z + h, .124, .124, .044)

    for level, size in ((.16, .067), (.79, .047), (.95, .1)):
        span = length - width
        box(beam, (x+u)/2, (y+v)/2, z + level*h,
            span if x != u else size, span if y != v else size, size)


def low_fence(box, cyl, pick, rnd, colors, props, x, y, z, length, side, join_start):
    """兩根角柱屬南籬。東、西短籬保留北側與高牆的接頭及內柱。"""
    oak, tan, plank, beam, dark = colors
    west, east, south = (props['1f_fence_' + s] for s in 'wes')
    middle = y if side else x
    first = middle - length/2
    start = first if side else west['x'] + west['w']/2
    end = south['z'] + south['d']/2 if side else east['x'] + east['w']/2
    height = .394

    def point(a):
        return (x, a) if side else (a, y)

    # 仍抽取原長度對應的材質和高度，裁掉角柱內的細竹不影響後續庭園亂數。
    count = round(length/.095)
    for i in range(count):
        a = first + length*(i+.5)/count
        material = pick([oak, tan, plank])
        size = height + rnd(0, .043)
        if (side or a > start + .115) and a < end - .115:
            cyl(material, *point(a), z + height/2, .049, size, n=8)

    # 橫桿在柱內收頭，兩段同高橫桿不露出交叉面。
    lo = start if side else start + .068
    hi = end - .068
    px, py = point((lo + hi)/2)
    for j in (.18, .78):
        box(beam, px + .03*side, py - .03*(not side), z + height*j,
            .084 if side else hi-lo, hi-lo if side else .084, .061)

    count = round(length/1.06)
    for i in range(int(join_start), count + 1):
        if side and i == count:
            continue
        corner = not side and i in (0, count)
        a = (start if i == 0 else end) if corner else first + length*i/count
        px, py = point(a)
        cyl(oak, px, py, z + height*.544, .105 if corner else .069,
            height*1.09, n=16 if corner else 10)
        for j in (.18, .78):
            cyl(dark, px, py, z + height*j, .11 if corner else .076, .044,
                n=16 if corner else 9)


def mount_posters(scene, wall_face):
    """分件後沿牆面法線平移，薄木掛條隨各自的畫框移動。"""
    import bmesh
    from mathutils import Matrix

    gap = .006
    for name in ('2f_posters', '2f_posters_right'):
        frame = scene.objects[name]
        mesh = frame.data
        if frame.parent or mesh.users != 1 or mesh.shape_keys:
            raise ValueError(f'請核對畫框的拆件方式 {name}')
        # 建屋器以負 Y 為室內方向，兩件的局部原點不同。
        back = max(v.co.y for v in mesh.vertices)
        frame.location.y = -wall_face - gap - back
        cx = (min(v.co.x for v in mesh.vertices) + max(v.co.x for v in mesh.vertices))/2
        cz = max(v.co.z for v in mesh.vertices) - .18
        bm = bmesh.new()
        try:
            bm.from_mesh(mesh)
            center = Matrix.Translation((cx, back + gap/2, cz))
            size = Matrix.Diagonal((.42, gap, .054, 1.))
            bmesh.ops.create_cube(bm, size=1, matrix=center @ size, calc_uvs=False)
            bm.to_mesh(mesh)
            mesh.update()
        finally:
            bm.free()


def bearing_beam(box, beam, facing, width, floor, underside):
    """木樑與前飾板上緣貼齊板底，樑底仍座落於原柱頭。"""
    bottom = floor - .276
    face_height = .09
    box(beam, width/2, 5.335, (bottom + underside)/2,
        width + .16, .13, underside - bottom)
    box(facing, width/2, 5.44, underside - face_height/2,
        width + .19, .08, face_height)


def seat_lamps(scene):
    """分件、綁定光源後再貼齊承托面，保持燈罩與光源的局部座標。"""
    for name, base in (('2f_bed_side_table_lamp', '2f_bed_side_table'),
                       ('2f_deck_lamp', '2f_terrace_left')):
        lamp, support = scene.objects[name], scene.objects[base]
        if sum(o.type == 'LIGHT' for o in lamp.children) != 1:
            raise ValueError(f'{name} 缺少隨燈座移動的光源')
        top = max((support.matrix_world @ v.co).z for v in support.data.vertices)
        bottom = min((lamp.matrix_world @ v.co).z for v in lamp.data.vertices)
        # 兩燈均沿世界 Z 軸直立，床頭燈的原點在櫃體局部座標中。
        lamp.location.z += top - bottom


def moon_reveal(part, shade, x, front, center, wall_face, beam_center):
    """圓窗背面沿用月色材質的窗套。留出外圈透光，兩側各開一道橫樑缺口。"""
    from math import asin, cos

    # 上方橫樑高 120 mm、中心進深 82 mm、厚 105 mm。窗套在樑前收頭。
    beam_face = .082 + .105/2
    low, high = beam_center - .06 - center, beam_center + .06 - center
    radii = (.902, .867)
    if not wall_face < beam_face < front or not 0 < low < high < min(radii):
        raise ValueError('請核對圓窗與後牆橫樑的相對位置')

    # 內外圈在樑的上下緣採用相同高度，避免斜切穿過樑面。
    def ring(radius):
        a, b = asin(low/radius), asin(high/radius)
        angles = []
        for start, end, steps in ((a, b, 3), (b, pi-b, 6), (pi-b, pi-a, 3),
                                  (pi-a, 2*pi+a, 48)):
            angles.extend(start + (end-start)*i/steps for i in range(steps))
        return [(x + radius*cos(t), center + radius*sin(t)) for t in angles]

    circles = list(zip(*(ring(r) for r in radii)))
    vertices, faces, indices = [], [], {}

    def edge(i, depth):
        key = i, depth
        if key not in indices:
            indices[key] = len(vertices), len(vertices)+1
            vertices.extend((u, depth, z) for u, z in circles[i])
        return indices[key]

    # 從發光面到樑面為完整圓環，樑面到白牆之間只有上下兩段弧。
    count = len(circles)
    deep = [not low < (circles[i][0][1] + circles[(i+1) % count][0][1])/2 - center < high
            for i in range(count)]
    for i in range(count):
        j = (i + 1) % count
        outer, inner = edge(i, front)
        next_outer, next_inner = edge(j, front)
        faces.append((outer, inner, next_inner, next_outer))
        depths = (front, beam_face, wall_face) if deep[i] else (front, beam_face)
        for near, far in zip(depths, depths[1:]):
            a, b = edge(i, near)
            c, d = edge(j, near)
            e, f = edge(i, far)
            g, h = edge(j, far)
            faces.extend(((e, a, c, g), (b, f, h, d)))
        faces.append((f, e, g, h))
        if deep[i] != deep[i-1]:
            a, b = edge(i, beam_face)
            c, d = edge(i, wall_face)
            cap = (a, c, d, b)
            faces.append(cap if deep[i] else cap[::-1])
    part.add(shade, vertices, faces)
