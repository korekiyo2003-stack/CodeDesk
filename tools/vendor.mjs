// 把编辑器、终端和 PDF 阅读的前端文件复制到 app/ui/vendor（由 npm install 自动执行）
import { cpSync, mkdirSync, existsSync, chmodSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
const app = fileURLToPath(new URL('../app/', import.meta.url)), nm = join(app, 'node_modules'), v = join(app, 'ui/vendor');
mkdirSync(join(v, 'monaco'), { recursive: true }); mkdirSync(join(v, 'xterm'), { recursive: true });
cpSync(join(nm, 'monaco-editor/min/vs'), join(v, 'monaco/vs'), { recursive: true, filter: (f) => !f.endsWith('.map') });
for (const [a, b] of [['xterm/lib/xterm.js', 'xterm.js'], ['xterm/css/xterm.css', 'xterm.css'], ['addon-fit/lib/addon-fit.js', 'addon-fit.js']]) cpSync(join(nm, '@xterm', a), join(v, 'xterm', b));
// PDF 阅读：只取用到的部分
const pj = join(nm, 'pdfjs-dist'), pv = join(v, 'pdfjs');
for (const d of ['cmaps', 'standard_fonts', 'wasm', 'iccs', 'web/images', 'web/pdf_viewer.css', 'web/pdf_viewer.mjs', 'build/pdf.min.mjs', 'build/pdf.worker.min.mjs', 'LICENSE']) cpSync(join(pj, d), join(pv, d), { recursive: true });
mkdirSync(join(v, 'fsrs'), { recursive: true }); for (const f of ['dist/index.umd.js', 'LICENSE']) cpSync(join(nm, 'ts-fsrs', f), join(v, 'fsrs', f.split('/').pop()));
// npm 包里的 spawn-helper 有时丢失可执行权限，Mac 上会导致终端打不开
for (const a of ['arm64', 'x64']) { const f = join(nm, `node-pty/prebuilds/darwin-${a}/spawn-helper`); if (existsSync(f)) chmodSync(f, 0o755); }
// 单步调试（debugpy）和 Blender 的代码提示，下载项与安装脚本共用一份清单
const list = readFileSync(join(app, '../install/packages.txt'), 'utf8').split('\n').map((l) => l.trim().split(' '));
for (const [name, dir] of [['debugpy', 'pylib'], ['bpy-stubs', 'stubs']]) {
  if (existsSync(join(app, dir))) continue;
  const [, , url, sum] = list.find((x) => x[1] === name), buf = Buffer.from(await (await fetch(url)).arrayBuffer());
  if (createHash('sha256').update(buf).digest('hex') !== sum) throw new Error('校验不一致：' + name);
  const f = join(app, name + '.zip'); writeFileSync(f, buf); execFileSync(process.platform === 'win32' ? 'python' : 'python3', ['-m', 'zipfile', '-e', f, join(app, dir)]); rmSync(f);
}
