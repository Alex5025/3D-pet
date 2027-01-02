// 僅供本機重建後的試看頁使用。獨立資料目錄，不讀寫桌寵及使用者的評估。
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const [input, root] = process.argv.slice(-2).map(p => path.resolve(p));
fs.mkdirSync(root, { recursive: true });
app.setPath('userData', path.join(root, 'data'));
app.dock?.hide();
const digest = () => createHash('sha256').update(fs.readFileSync(input)).digest('hex');
const initial = digest();
const write = (name, data) => fs.writeFileSync(path.join(root, name), data);
const timer = setTimeout(() => { console.error('取樣逾時'); app.exit(1); }, 300000);
app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 820, height: 650, show: false,
    webPreferences: { contextIsolation: true, sandbox: true, backgroundThrottling: false } });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  const run = code => win.webContents.executeJavaScript(code);
  await win.loadFile(input, { hash: 'bench' });
  await run('window.lab.ready');
  const info = await run(`(async () => {
    const l = window.lab;
    l.play(false);
    l.R.render = () => {};
    l.select(l.shows.find(d => d.id === 'sleep'), false);
    await l.beds.ready;
    const actors = [...l.people, l.beds.guest].map(a => {
      const h = a.vrm.humanoid;
      return { version: a.vrm.meta.metaVersion, scale: a.body.scale.toArray(), body: a.body.quaternion.toArray(),
        height: a.h, rest: h.normalizedRestPose,
        map: Object.fromEntries(Object.entries(h.normalizedHumanBones).map(([k,v]) => [k,[v.node.name,v.node.parent.name]])) };
    });
    return { actors, shows: l.shows };
  })()`);
  info.shows = info.shows.flatMap((s, idx) => {
    if (!/^[a-z]+$/.test(s.id)) throw Error('動作識別字錯誤');
    const base = { ...s, idx };
    if (!['cards','melon','meal'].includes(s.id)) return [base];
    return [['kneel','left'],['left','right'],['right','kneel']].map(([a,b],k) => ({
      ...base, id:s.id+['','-left','-right'][k], activity:s.id, modes:[a,b],
    }));
  });
  write('actors.json', JSON.stringify(info));
  for (const show of info.shows) {
    const result = await run(`(async () => {
      const l = window.lab, d = l.shows[${show.idx}];
      l.select(d, false);
      await l.beds.ready;
      l.play(false);
      if (d.id === 'fish') {
        const stop = d.len;
        l.seek(stop);
        document.getElementById('feedNow').click();
        l.play(false);
        if (d.len <= stop) throw Error('尚未觸發餵魚');
      }
      const modes = ${JSON.stringify(show.modes || [])};
      modes.forEach((m,j) => {
        const el = document.getElementById('seat'+j);
        el.value = m;
        if (el.value !== m) throw Error(m);
      });
      const actors = [...l.people, l.beds.guest].filter(Boolean);
      if (['sleep','serve'].includes(d.id) && actors.length !== 3) throw Error('第三位角色未就緒');
      const names = actors.map(a => Object.values(a.vrm.humanoid.normalizedHumanBones).map(b => b.node));
      const frames = [], n = Math.ceil(15*d.len);
      for (let j=0; j<=n; j++) {
        const t = d.len*j/n;
        l.seek(t);
        frames.push([t, ...actors.map((a,k) => {
          const q = a.root.quaternion.toArray(), p = l.wp(a.hip).toArray();
          return {p,q,r:names[k].map(node => node.quaternion.toArray()),v:a.root.visible};
        })]);
      }
      return {len:d.len, data:JSON.stringify(frames), visible:actors.map((a,k) => frames.filter(f => f[k+1].v).length)};
    })()`);
    show.len = result.len;
    write(show.id + '.frames', result.data);
    console.log(show.id, show.len, result.visible);
  }
  if (digest() !== initial) throw Error('取樣期間來源有變動');
  write('actors.json', JSON.stringify(info));
  write('preview.sha', initial + '\n');
  clearTimeout(timer);
  app.exit(0);
}).catch(err => { console.error(err); app.exit(1); });
