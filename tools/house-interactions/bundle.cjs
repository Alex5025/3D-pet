// 使離線預覽不受桌寵應用的 tsconfig 設定影響。
const fs = require('node:fs');
const path = require('node:path');
const { outputFiles } = require('esbuild').buildSync({
  stdin: { contents: fs.readFileSync(0, 'utf8'), resolveDir: __dirname, sourcefile: 'run.js' },
  bundle: true, minify: true, format: 'iife', write: false,
  tsconfig: path.join(__dirname, 'esbuild.json'),
});
process.stdout.write(outputFiles[0].contents);
