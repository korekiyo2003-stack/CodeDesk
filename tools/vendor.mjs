// 把编辑器与终端的前端文件复制到 app/ui/vendor（由 npm install 自动执行）
import { cpSync, mkdirSync, existsSync, chmodSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
const app = fileURLToPath(new URL('../app/', import.meta.url)), nm = join(app, 'node_modules'), v = join(app, 'ui/vendor');
mkdirSync(join(v, 'monaco'), { recursive: true }); mkdirSync(join(v, 'xterm'), { recursive: true });
cpSync(join(nm, 'monaco-editor/min/vs'), join(v, 'monaco/vs'), { recursive: true, filter: (f) => !f.endsWith('.map') });
for (const [a, b] of [['xterm/lib/xterm.js', 'xterm.js'], ['xterm/css/xterm.css', 'xterm.css'], ['addon-fit/lib/addon-fit.js', 'addon-fit.js']]) cpSync(join(nm, '@xterm', a), join(v, 'xterm', b));
// npm 包里的 spawn-helper 有时丢失可执行权限，Mac 上会导致终端打不开
for (const a of ['arm64', 'x64']) { const f = join(nm, `node-pty/prebuilds/darwin-${a}/spawn-helper`); if (existsSync(f)) chmodSync(f, 0o755); }
