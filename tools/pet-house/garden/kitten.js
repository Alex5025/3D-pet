import {
  BufferGeometry, CatmullRomCurve3, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial,
  SphereGeometry, TubeGeometry, Vector3, MathUtils,
} from 'three';

// 橘貓僅供預覽。局部 +Z 為鼻尖方向，腳底貼齊正式路徑的定位點。
export function kitten() {
  const mat = (color) => new MeshStandardMaterial({ color, roughness: .83 });
  const ginger = mat(0xe88830);
  const cream = mat(0xfff2d2);
  const cinnamon = mat(0xa7461f);
  const coral = mat(0xf58b76);
  const ink = mat(0x34221d);
  const root = new Group();
  function add(parent, item, x, y, z) {
    parent.add(item);
    item.position.set(x, y, z);
    if (item.isMesh) item.castShadow = true;
    return item;
  }
  const ball = new SphereGeometry(1, 16, 12);
  function oval(parent, material, x, y, z, sx, sy, sz) {
    const part = add(parent, new Mesh(ball, material), x, y, z);
    part.scale.set(sx, sy, sz);
    return part;
  }
  function curve(parent, material, pts, width) {
    const path = new CatmullRomCurve3(pts.map((v) => new Vector3(...v)));
    const geo = new TubeGeometry(path, pts.length * 3, width, 7, false);
    add(parent, new Mesh(geo, material), 0, 0, 0);
  }
  const body = add(root, new Group(), 0, .24, 0);
  oval(body, ginger, 0, 0, -.023, .172, .176, .225);
  oval(body, cream, 0, -.022, .095, .144, .16, .13);
  const head = add(body, new Group(), 0, .18, .143);
  oval(head, ginger, 0, 0, 0, .231, .205, .207);
  oval(head, cream, 0, -.054, .066, .227, .142, .151);
  const eyes = [];
  const feet = [];
  for (const s of [-1, 1]) {
    const ear = add(head, new Group(), s * .142, .115, 0);
    ear.rotation.z = -s * .36;
    // 前後兩片耳殼和內耳，耳根埋入頭部。
    const shell = new BufferGeometry();
    shell.setAttribute('position', new Float32BufferAttribute([
      -.102,0,.059, .102,0,.059, 0,.188,.018, 0,.022,-.105,
    ], 3));
    shell.setIndex([0,1,2, 0,2,3, 2,1,3, 0,3,1]);
    shell.computeVertexNormals();
    add(ear, new Mesh(shell, ginger), 0, 0, 0);
    const inner = new BufferGeometry();
    inner.setAttribute('position', new Float32BufferAttribute([
      -.062,.028,.058, .062,.028,.058, 0,.132,.035,
    ], 3));
    inner.computeVertexNormals();
    add(ear, new Mesh(inner, coral), 0, 0, 0);
    const eye = add(head, new Group(), s * .098, .002, .185);
    eye.rotation.y = s * .32;
    eyes.push(eye);
    oval(eye, ink, 0, 0, 0, .031, .041, .018);
    oval(eye, cream, -.007, .014, .016, .009, .011, .005);
    oval(head, coral, s * .153, -.055, .173, .032, .013, .009).rotation.y = s * .5;
    oval(head, cream, s * .034, -.064, .203, .052, .041, .03);
    curve(head, ink, [[0,-.057,.236],[s*.019,-.077,.235],[s*.039,-.067,.234]], .005);
    for (const h of [0, .034]) {
      curve(head, cinnamon, [[s*.141,-.068-h,.176],[s*.217,-.055-h*1.35,.171],[s*.263,-.046-h*1.9,.149]], .004);
    }
    for (const z of [.124, -.136]) {
      const foot = add(root, new Group(), s * .09, 0, z);
      oval(foot, ginger, 0, .115, -.01, .061, .108, .064);
      oval(foot, cream, 0, .044, .009, .065, .044, .081);
      feet.push({ foot, z, phase: s * Math.sign(z) });
    }
    for (const z of [-.115, -.036]) {
      curve(body, cinnamon, [[s*.018,.172,z],[s*.104,.126,z+.002],[s*.142,.081,z+.026]], .016);
    }
  }
  for (const s of [-1, 0, 1]) {
    const d = Math.abs(s) * .022;
    curve(head, cinnamon, [[s*.072,.195-d,.035],[s*.071,.153-d,.137],
      [s*.067,.102-d,.173]], .014);
  }
  oval(head, cinnamon, 0, -.046, .231, .022, .016, .012);
  oval(body, mat(0x137369), 0, .076, .128, .165, .044, .132);
  oval(body, mat(0xf9c34e), 0, .041, .256, .035, .038, .031);
  const tail = add(body, new Group(), 0, .016, -.17);
  curve(tail, ginger, [[0,0,0],[.029,.059,-.109],[.04,.181,-.147],[.053,.278,-.175]], .044);
  curve(tail, cinnamon, [[.04,.181,-.147],[.046,.215,-.155],[.048,.233,-.161]], .045);
  curve(tail, cream, [[.053,.278,-.175],[.102,.327,-.197],[.155,.317,-.215]], .045);
  oval(tail, cream, .155,.317,-.215,.046,.045,.045);
  let sit = 0;
  function pose(time, step, moving, looking, resting, dt) {
    sit = MathUtils.damp(sit, resting ? 1 : 0, 7, dt);
    const stride = moving ? Math.sin(step * Math.PI * 2) : 0;
    body.position.y = .24 - sit*.075 + Math.sin(time*3)*.005;
    body.rotation.x = -.06 * stride;
    head.rotation.x = looking * .5 - .12 + sit*.22 + Math.sin(time*2)*.032;
    head.rotation.z = Math.sin(time*1.8)*.044;
    tail.rotation.z = Math.sin(time*3)*.38 + sit*1.43;
    for (const eye of eyes) eye.scale.y = time%3.8 > 3.64 ? .13 : 1-sit*.9;
    for (const { foot, phase, z } of feet) {
      foot.position.y = .045 * Math.max(0, stride * phase);
      foot.position.z = z + .051 * stride * phase + (z<0 ? .058 : .014) * sit;
      foot.scale.y = 1 - sit*.24;
    }
  }
  return { root, pose };
}

// 草葉很小，拍動的白蝶可提示撥草位置，也讓停下來的小貓有注視的目標。
export function butterfly() {
  const root = new Group();
  const wings = [];
  const ivory = new MeshStandardMaterial({ color: 0xfff4c2 });
  const gold = new MeshStandardMaterial({ color: 0xf1a13b });
  const shape = new SphereGeometry(1, 10, 6);
  for (const side of [-1, 1]) {
    const wing = new Group();
    for (const [y, size, color] of [[.035, .068, ivory], [-.037, .043, gold]]) {
      const petal = new Mesh(shape, color);
      petal.scale.set(size, size*.72, .01);
      petal.rotation.z = side*y*13;
      petal.position.set(side * size, y, 0);
      wing.add(petal);
    }
    root.add(wing);
    wings.push(wing);
  }
  root.visible = false;
  let born = -10;
  const origin = new Vector3();
  function fly(plant, time) {
    origin.copy(plant.position);
    born = time;
    root.visible = true;
  }
  function pose(time) {
    const t = (time-born)/2.3;
    if (!root.visible || t >= 1) {
      root.visible = false;
      return;
    }
    const distance = Math.sin(Math.PI*t);
    root.position.copy(origin);
    root.position.x += .58*distance + .07*Math.sin(t*17);
    root.position.y += .22 + distance*.55 + .06*Math.sin(t*23);
    root.position.z += .27*distance;
    root.rotation.set(-.56, -.5, .28*Math.cos(12*t));
    root.scale.setScalar(Math.min(1, distance*4));
    wings[0].rotation.y = .35 + .76*Math.sin(t*62);
    wings[1].rotation.y = -wings[0].rotation.y;
  }
  return {root,fly,pose};
}
