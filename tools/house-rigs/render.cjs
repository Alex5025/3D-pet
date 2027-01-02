// 在隔離的隱藏視窗驗證動作，不載入桌寵的設定與資料庫。
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { root, save } = require('./vrma.cjs');

if (!process.versions.electron) {
  const cache = path.resolve('tmp/cache-for-ai');
  fs.mkdirSync(cache, { recursive: true });
  const dir = fs.mkdtempSync(path.join(cache, 'rig-preview-'));
  require('esbuild').buildSync({
    entryPoints: [path.join(__dirname, 'preview.mjs')],
    outfile: path.join(dir, 'viewer.js'), bundle: true, format: 'iife',
  });
  fs.writeFileSync(path.join(dir, 'index.html'),
    '<!doctype html><meta charset="utf-8"><script src="viewer.js"></script>');
  const task = spawnSync(require('electron'), ['--user-data-dir=' + dir, __filename, dir], {
    stdio:'inherit', env:{...process.env, GOMAXPROCS:'6'},
  });
  if (task.error) throw task.error;
  process.exitCode = task.status ?? 1;
} else {
  const { app, BrowserWindow } = require('electron');
  const dir = process.argv.at(-1);
  app.setPath('userData', dir);
  app.dock?.hide();
  app.whenReady().then(async () => {
    const window = new BrowserWindow({
      show: false, webPreferences: { sandbox:true, contextIsolation:true, backgroundThrottling:false },
    });
    const run = (js) => window.webContents.executeJavaScript(js);
    const read = (file) => fs.readFileSync(file).toString('base64');
    await window.loadFile(path.join(dir, 'index.html'));
    await run("init('" + read(path.join(root,'../../AvatarSample_A.vrm')) + "')");
    const poses = require('./seated.cjs');
    const catalog = require(root + '/catalog.json');
    const files = [...catalog.seats, ...catalog.basic, ...catalog.pairs.flatMap(p=>p.clips)];
    const images = new Map();
    let worst = 0;
    for (const { file } of files) {
      const p = poses.find(item=>item.file===file);
      const bytes = read(path.join(root,file));
      const result = await run("test('" + bytes + "'," + JSON.stringify(p?.points ?? null) + ")");
      if (!(result.duration>0) || result.max > 0.0001) throw Error(file + ' / ' + result.worst);
      worst = Math.max(worst,result.max);
      if (p) {
        for (const [i,angle] of ['front','angle','side'].entries()) {
          images.set('previews/'+p.id+'-'+angle+'.webp',Buffer.from(result.pics[i],'base64'));
        }
      }
    }
    if (images.size !== 33) throw Error('坐姿視角不完整');
    for (const [file, image] of images) save(file, image);
    console.log('已載入', files.length, '個動作。輸出', images.size, '張坐姿預覽。最大坐姿關節位置差', worst, 'm');
    app.exit(0);
  }).catch(error=>{ console.error(error); app.exit(1); });
}
