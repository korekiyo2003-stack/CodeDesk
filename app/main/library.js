'use strict';
// 资料页的数据：资料文件夹（可带 library.json 清单）、教材文献、离线文档、外部软件
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { app, shell } = require('electron');
const P = require('./paths');
const FILE = path.join(P.data, 'library.json');
const LANGS = new Set(['python', 'pytorch', 'c', 'cpp', 'rust', 'blender']);
let conf = null, items = new Map(), tools = new Map();
const icons = new Map(); // 从程序里取出的图标，路径 → data 网址

const text = (v, n = 300) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, n) : '');
const exists = (f) => { try { fs.accessSync(f); return true; } catch { return false; } };
function config() {
  if (conf) return conf;
  try { conf = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { conf = {}; }
  conf.roots = (conf.roots || []).filter((r) => typeof r === 'string'); conf.tools ||= []; conf.books ||= [];
  return conf;
}
function saveConfig() { fs.writeFileSync(FILE + '.tmp', JSON.stringify(conf, null, 1)); fs.renameSync(FILE + '.tmp', FILE); }
/** 编号同时用作网址里的主机名和代码文件夹名，只留小写字母、数字和短横 */
const cleanId = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48).replace(/-+$/, '');
const hashId = (f) => crypto.createHash('sha1').update(P.isWin ? f.toLowerCase() : f).digest('hex').slice(0, 10);
const kindOf = (f) => ({ '.pdf': 'pdf', '.html': 'html', '.htm': 'html' })[path.extname(f).toLowerCase()] || 'file';

function addBook(b, file, root) {
  let id = cleanId(b.id); if (!id || items.has(id)) id = (id ? id.slice(0, 37) + '-' : 'f-') + hashId(file);
  if (items.has(id)) return;
  const ok = exists(file); let size = 0; if (ok) try { size = fs.statSync(file).size; } catch { /* 列目录时恰好被删 */ }
  items.set(id, { id, file, root, kind: ['pdf', 'html', 'file'].includes(b.kind) ? b.kind : kindOf(file), title: text(b.title) || path.basename(file).replace(/\.[^.]+$/, ''), authors: text(b.authors || b.author), year: text(b.year, 12), category: text(b.category, 40) || '未分类', lang: LANGS.has(b.lang) ? b.lang : '', note: text(b.note, 600), url: /^https?:\/\//i.test(b.url || '') ? text(b.url, 1000) : '', license: text(b.license, 80), missing: !ok, size });
}
/** 找出文件夹里没写进清单的 PDF。最多向下五层，避免误选整个硬盘时卡住 */
function scan(root, listed) {
  let n = 0; const walk = (d, depth) => {
    let es; try { es = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of es) {
      if (n >= 3000 || e.name.startsWith('.')) continue;
      const f = path.join(d, e.name);
      if (e.isDirectory()) { if (depth < 5 && e.name !== 'node_modules') walk(f, depth + 1); } else if (/\.pdf$/i.test(e.name) && !listed.has(path.normalize(f).toLowerCase())) { n++; const rel = path.relative(root, d).split(path.sep)[0]; addBook({ category: rel || '未分类' }, f, root); }
    }
  };
  walk(root, 0);
}

// 常见安装位置里的软件。清单或手动添加的优先
function detectTools() {
  const out = []; const add = (id, name, p) => { if (p && exists(p)) out.push({ id, name, path: p }); };
  const dirs = (d, re) => { try { return fs.readdirSync(d).filter((n) => re.test(n)).sort((a, b) => b.localeCompare(a, undefined, { numeric: true })).map((n) => path.join(d, n)); } catch { return []; } };
  if (P.isWin) {
    const roots = []; for (const L of 'CDEF') for (const r of ['Program Files', 'Programs', 'Apps', '']) roots.push(path.join(`${L}:\\`, r));
    const first = (list) => list.find(exists);
    add('blender', 'Blender', first(roots.flatMap((r) => [...dirs(path.join(r, 'Blender Foundation'), /^Blender/i), ...dirs(r, /^Blender/i)].map((d) => path.join(d, 'blender.exe')))));
    add('unity-hub', 'Unity Hub', first(roots.flatMap((r) => [path.join(r, 'Unity Hub', 'Unity Hub.exe'), path.join(r, 'Unity', 'Unity Hub', 'Unity Hub.exe')])));
  } else if (P.isMac) for (const r of ['/Applications', path.join(os.homedir(), 'Applications')]) { add('blender', 'Blender', path.join(r, 'Blender.app')); add('unity-hub', 'Unity Hub', path.join(r, 'Unity Hub.app')); } else for (const d of (process.env.PATH || '').split(':')) add('blender', 'Blender', path.join(d, 'blender'));
  return out;
}

function load() {
  const c = config(); items = new Map(); tools = new Map(); const sites = [], roots = [];
  const addTool = (t, from) => { const id = cleanId(t.id || t.name); const p = text(t.path, 1000); if (!id || !p || tools.has(id)) return; tools.set(id, { id, name: text(t.name, 60) || id, path: path.normalize(p), version: text(t.version, 40), note: text(t.note, 300), missing: !exists(p), from }); };
  c.tools.forEach((t) => addTool(t, 'user'));
  for (const root of c.roots) {
    const r = { path: root, title: path.basename(root) || root, books: 0, error: '' }; roots.push(r);
    if (!exists(root)) { r.error = '找不到这个文件夹'; continue; }
    const listed = new Set(), before = items.size; let m = null; const mf = path.join(root, 'library.json');
    if (exists(mf)) try { m = JSON.parse(fs.readFileSync(mf, 'utf8').replace(/^\uFEFF/, '')); } catch (e) { r.error = 'library.json 格式有误：' + e.message; }
    if (m) {
      r.title = text(m.title, 60) || r.title;
      for (const b of Array.isArray(m.books) ? m.books : []) {
        if (!b || typeof b.path !== 'string') continue;
        const f = path.resolve(root, b.path);
        if (f !== root && !f.startsWith(path.resolve(root) + path.sep)) continue; // 清单只能指向资料文件夹里面
        listed.add(path.normalize(f).toLowerCase()); addBook(b, f, root);
      }
      for (const s of Array.isArray(m.sites) ? m.sites : []) if (s && /^https?:\/\//i.test(s.url || '')) sites.push({ id: 'site-' + hashId(s.url), title: text(s.title) || s.url, url: text(s.url, 1000), category: text(s.category, 40) || '网站', lang: LANGS.has(s.lang) ? s.lang : '', note: text(s.note, 600) });
      (Array.isArray(m.tools) ? m.tools : []).forEach((t) => t && addTool(t, 'list'));
    }
    scan(root, listed); r.books = items.size - before;
  }
  for (const f of c.books) addBook({}, f, null);
  detectTools().forEach((t) => addTool(t, 'auto'));
  const pub = ({ file, root, ...b }) => ({ ...b, path: file });
  return { books: [...items.values()].map(pub), sites, tools: [...tools.values()], roots };
}
const ready = () => { if (!conf) load(); };
/** 可执行文件路径。Mac 的 .app 是文件夹，命令行运行要用里面的程序 */
function blender() {
  ready(); const t = tools.get('blender') || [...tools.values()].find((x) => /blender/i.test(x.id + x.name)); if (!t || t.missing) return null;
  return t.path.endsWith('.app') ? path.join(t.path, 'Contents', 'MacOS', 'Blender') : t.path;
}
module.exports = {
  load, blender,
  item: (id) => { ready(); return items.get(id); },
  addRoot(d) { const c = config(); if (!c.roots.includes(d)) c.roots.push(d); saveConfig(); return load(); },
  removeRoot(d) { const c = config(); c.roots = c.roots.filter((x) => x !== d); saveConfig(); return load(); },
  addBooks(fsList) { const c = config(); for (const f of fsList) if (!c.books.includes(f)) c.books.push(f); saveConfig(); return load(); },
  removeBook(id) { const b = items.get(id), c = config(); if (b) c.books = c.books.filter((f) => f !== b.file); saveConfig(); return load(); },
  addTool(p) { const c = config(), name = path.basename(p).replace(/\.(exe|app|lnk|bat)$/i, ''); c.tools = c.tools.filter((t) => t.path !== p); c.tools.push({ id: name, name: name.charAt(0).toUpperCase() + name.slice(1), path: p }); saveConfig(); return load(); },
  removeTool(id) { const c = config(); c.tools = c.tools.filter((t) => cleanId(t.id || t.name) !== id); saveConfig(); return load(); },
  async launch(id) {
    ready(); const t = tools.get(id); if (!t) throw new Error('没有这个软件'); if (!exists(t.path)) throw new Error(`${t.name} 不在原来的位置`);
    // 脚本和程序都以自己所在的文件夹为工作目录启动，很多启动脚本依赖这一点
    if (P.isWin && /\.(exe|cmd|bat)$/i.test(t.path)) {
      const ok = await new Promise((res) => { const dir = path.dirname(t.path), p = spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `"start "" /D "${dir}" "${t.path}""`], { cwd: dir, windowsHide: true, windowsVerbatimArguments: true, stdio: 'ignore' }); p.on('error', () => res(false)); p.on('exit', (c) => res(c === 0)); });
      if (ok) return;
    }
    const e = await shell.openPath(t.path); if (e) throw new Error(`${t.name} 没有打开：${e}`);
  },
  async openFile(id) { ready(); const b = items.get(id); if (!b) throw new Error('没有这份资料'); const e = await shell.openPath(b.file); if (e) throw new Error(e); },
  reveal(id) { ready(); const b = items.get(id); if (b) shell.showItemInFolder(b.file); },
  /** 软件自己的图标。只有系统通用图标时返回空，界面会改用名字的首字母 */
  async icon(id) { ready(); const t = tools.get(id); if (!t || t.missing || /\.(cmd|bat)$/i.test(t.path)) return null; try { const get = async (f) => (await app.getFileIcon(f, { size: 'large' })).toDataURL(); const a = await get(t.path); if (!P.isWin || a !== (await get(path.join(P.tmp, 'none.exe')))) return a;
    // Unity、Unreal 的图标上面的接口取不到，只给通用图标。改用系统自带的 PowerShell 从程序里取
    if (!icons.has(t.path)) {
      const cmd = "Add-Type -AssemblyName System.Drawing; $m = New-Object IO.MemoryStream; [Drawing.Icon]::ExtractAssociatedIcon($env:CODEDESK_ICON).ToBitmap().Save($m, [Drawing.Imaging.ImageFormat]::Png); [Convert]::ToBase64String($m.ToArray())";
      const out = await new Promise((res) => { let s = ''; const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', cmd], { env: { ...process.env, CODEDESK_ICON: path.normalize(t.path) }, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }); p.stdout.on('data', (d) => { s += d; }); p.on('error', () => res('')); p.on('close', () => res(s.trim())); });
      icons.set(t.path, /^iVBOR/.test(out) ? 'data:image/png;base64,' + out : null);
    }
    return icons.get(t.path); } catch { return null; } },
};
