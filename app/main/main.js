'use strict';
const { app, BrowserWindow, ipcMain, protocol, net, dialog, shell, nativeTheme, session, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const P = require('./paths');
app.setPath('userData', path.join(P.data, 'browser'));
app.setAppUserModelId('codedesk.app');
const store = require('./store');
const F = require('./files');
const T = require('./toolchains');
const R = require('./runner');
const G = require('./figures');
const L = require('./library');
const LSP = require('./lsp');
const D = require('./debug');
const docs = require('./docs');
const update = require('./update');
const createReader = require('./reader');

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
  { scheme: 'doc', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);
if (!app.requestSingleInstanceLock()) app.quit();
let win = null, reader = null;
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

const UI = path.join(__dirname, '..', 'ui');
const send = (ch, d) => { if (win && !win.isDestroyed()) win.webContents.send(ch, d); };
// 只接受主界面发来的调用，教程网页调不到这些接口
const handle = (name, fn) => ipcMain.handle(name, (e, ...a) => { if (!win || e.sender !== win.webContents) throw new Error('拒绝访问'); return fn(...a); });

function create() {
  const s = (store.get().settings) || {}; const w = s.window || {};
  nativeTheme.themeSource = s.theme || 'light';
  win = new BrowserWindow({ width: w.width || 1500, height: w.height || 920, minWidth: 980, minHeight: 620, show: false, title: 'CodeDesk', backgroundColor: '#14212b', icon: path.join(UI, 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'ui-preload.js'), sandbox: true, contextIsolation: true, nodeIntegration: false } });
  // Mac 的复制粘贴、退出快捷键依赖应用菜单，不能去掉
  Menu.setApplicationMenu(P.isMac ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }]) : null);
  if (w.max !== false) win.maximize();
  win.once('ready-to-show', () => win.show());
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  reader = createReader(win, send);
  win.on('close', () => { const st = store.get(); const b = win.getNormalBounds(); st.settings = { ...st.settings, window: { width: b.width, height: b.height, max: win.isMaximized() } }; store.save(st); store.flush(); store.cards.flush(); });
  win.on('closed', () => { win = null; });
  win.loadURL('app://ui/index.html');
}

handle('boot', () => ({ state: store.load(), catalog: JSON.parse(fs.readFileSync(path.join(UI, 'catalog.json'), 'utf8')), win: P.isWin, mac: P.isMac, home: P.home, root: pathToFileURL(P.workspace).href, version: app.getVersion() }));
handle('state:save', (s) => { const w = (store.get().settings || {}).window; if (s && s.settings && w) s.settings.window = w; store.save(s); });
handle('theme', (t) => { nativeTheme.themeSource = t === 'dark' ? 'dark' : 'light'; });
handle('open:home', () => shell.openPath(P.workspace));

handle('files:list', F.list); handle('files:read', F.read); handle('files:write', (k, n, t) => { F.write(k, n, t); });
handle('files:rename', F.rename); handle('files:trash', F.trash);
handle('files:reveal', (k) => { const d = F.dirOf(k); fs.mkdirSync(d, { recursive: true }); return shell.openPath(d); });

handle('run', (o) => { R.run(o, (type, d) => send('run:event', { type, d })); });
handle('run:stop', () => R.stop()); handle('run:write', (d) => R.write(d)); handle('run:resize', (c, r) => R.resize(c, r));
handle('test', (o) => R.test(o));
handle('shell:open', (k, size) => R.openShell(k, size, (d) => send('shell:data', d), () => send('shell:exit')));
handle('shell:write', (d) => R.shellWrite(d)); handle('shell:resize', (c, r) => R.shellResize(c, r));

handle('env:detect', () => T.detect());
handle('env:pick', async () => {
  const r = await dialog.showOpenDialog(win, { title: '选择 python.exe', properties: ['openFile'], filters: P.isWin ? [{ name: 'Python', extensions: ['exe'] }] : [] });
  return r.canceled ? null : r.filePaths[0];
});
// 自选背景图片：复制到数据文件夹，界面通过 app://ui/__bg 读取
const BG = path.join(P.data, 'background');
handle('bg:pick', async () => {
  const r = await dialog.showOpenDialog(win, { title: '选择背景图片', properties: ['openFile'], filters: [{ name: '图片', extensions: ['jpg', 'jpeg', 'png', 'webp', 'avif'] }] });
  if (r.canceled) return false;
  fs.copyFileSync(r.filePaths[0], BG); return true;
});
handle('env:clt', () => T.run('/usr/bin/xcode-select', ['--install']));
let installing = false;
handle('env:installTorch', async () => {
  if (installing) return { error: '正在安装，请等待完成。' };
  const plan = T.torchPlan(); if (plan.error) return plan;
  installing = true;
  try { const r = await R.install(plan.steps, (type, d) => send('install:event', { type, d })); await T.detect(); return { ...r, channel: plan.channel }; } finally { installing = false; }
});
// 图像
const image = (id) => { const f = G.file(id); if (!f || !fs.existsSync(f)) throw new Error('这张图已被清理，请再运行一次'); return f; };
handle('fig:open', (id) => shell.openPath(image(id)));
handle('fig:save', async (id, name) => {
  const f = image(id), ext = path.extname(f), r = await dialog.showSaveDialog(win, { title: '保存图片', defaultPath: path.join(app.getPath('pictures'), String(name).replace(/[\\/:*?"<>|]/g, '_') + ext) });
  if (r.canceled) return false; fs.copyFileSync(f, r.filePath); return true;
});
handle('fig:blend', (id, key, name) => R.openBlend(id, key, name));

// 资料
const pickPath = async (title, properties, filters) => { const r = await dialog.showOpenDialog(win, { title, properties, filters }); return r.canceled ? null : r.filePaths; };
handle('lib:load', () => L.load());
handle('lib:addRoot', async () => { const r = await pickPath('选择放教材和文献的文件夹', ['openDirectory']); return r && L.addRoot(r[0]); });
handle('lib:removeRoot', (d) => L.removeRoot(d));
handle('lib:addBooks', async () => { const r = await pickPath('选择教材或文献', ['openFile', 'multiSelections'], [{ name: 'PDF 或网页', extensions: ['pdf', 'html', 'htm', 'epub'] }]); return r && L.addBooks(r); });
handle('lib:removeBook', (id) => L.removeBook(id));
handle('lib:addTool', async () => { const r = await pickPath('选择软件', ['openFile'], P.isWin ? [{ name: '程序', extensions: ['exe', 'bat', 'lnk'] }] : []); return r && L.addTool(r[0]); });
handle('lib:removeTool', (id) => L.removeTool(id));
handle('lib:launch', (id) => L.launch(id)); handle('lib:icon', (id) => L.icon(id));
handle('lib:openFile', (id) => L.openFile(id)); handle('lib:reveal', (id) => L.reveal(id));
const COVERS = path.join(P.cache, 'covers'); const coverFile = (id) => { if (!/^[a-z0-9-]{1,48}$/.test(id)) throw new Error('编号不合法'); return path.join(COVERS, id + '.jpg'); };
handle('lib:cover', (id, bytes) => { fs.mkdirSync(COVERS, { recursive: true }); fs.writeFileSync(coverFile(id), Buffer.from(bytes)); });

// 智能提示与调试
handle('lsp:start', (id) => LSP.start(id, (d) => send('lsp:msg', d)));
handle('lsp:send', (id, m) => LSP.send(id, m)); handle('lsp:stop', (id) => LSP.stop(id)); handle('lsp:available', async () => { if (!T.get()) await T.detect(); return LSP.available(); });
const DAP = new Set(['continue', 'next', 'stepIn', 'stepOut', 'pause', 'stackTrace', 'scopes', 'variables', 'evaluate', 'threads']);
handle('debug:vars', (frameId) => D.declared(frameId));
handle('debug:do', (c, a) => { if (!DAP.has(c)) throw new Error('未知调试命令'); return R.die(c) ? { success: true } : D.request(c, a); });
handle('debug:breaks', (key, name, lines) => D.active() && D.setBreakpoints(F.fileOf(key, name), lines));

// 复习卡片
handle('cards:load', () => store.cards.load());
handle('cards:save', (l) => { if (!Array.isArray(l)) throw new Error('卡片数据不对'); store.cards.save(l); });
handle('cards:export', async () => {
  const r = await dialog.showSaveDialog(win, { title: '导出到 Anki', defaultPath: path.join(P.home, 'CodeDesk 复习卡片.txt'), filters: [{ name: '文本', extensions: ['txt'] }] }); if (r.canceled) return null;
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const html = (s, shown) => s.split(/```[\w+#]*[ \t]*\n([\s\S]*?)\n?```/).map((x, i) => { const t = esc(x).replace(/\{\{([\s\S]+?)\}\}/g, (_m, a) => (shown ? `<b>${a}</b>` : '[……]')); return i % 2 ? `<pre style="text-align:left">${t}</pre>` : t.trim().replace(/\n/g, '<br>'); }).join('');
  const cell = (s) => `"${s.replace(/"/g, '""')}"`;
  const rows = store.cards.get().map((x) => [html(x.front, false), (/\{\{/.test(x.front) ? html(x.front, true) + '<hr>' : '') + html(x.back, true), x.src ? esc(`${x.src.t}，${x.src.x}`) : ''].map(cell).join('\t'));
  fs.writeFileSync(r.filePath, ['#separator:tab', '#html:true', '#columns:正面\t背面\t来源', ...rows].join('\n') + '\n'); return path.basename(r.filePath);
});

// 笔记汇总与检索
handle('notes:all', () => F.notes());
handle('update:check', () => update.check());
handle('update:open', () => shell.openExternal(update.PAGE));

const selftest = require('./selftest');
handle('env:selftest', () => selftest());

handle('reader', async (cmd, ...a) => { if (!reader || !(cmd in reader) || cmd === 'view') throw new Error('未知阅读器命令'); return reader[cmd](...a); });

app.whenReady().then(async () => {
  if (process.argv.includes('--selftest')) { // 命令行自检：逐个语言真实编译运行，结果写到 data/selftest.json
    store.load(); R.preparePy(); await T.detect(); const r = { version: app.getVersion(), env: T.get(), selected: T.selected(), results: await selftest() };
    fs.writeFileSync(path.join(P.data, 'selftest.json'), JSON.stringify(r, null, 1)); app.exit(r.results.every((x) => x.ok) ? 0 : 1); return;
  }
  protocol.handle('app', (req) => {
    const at = new URL(req.url).pathname;
    if (at.startsWith('/__fig/')) return G.response(at.slice(7));
    if (at.startsWith('/__book/')) return docs.book(at.slice(8), req);
    if (at.startsWith('/__cover/')) { try { return new Response(fs.readFileSync(coverFile(at.slice(9))), { headers: { 'content-type': 'image/jpeg' } }); } catch { return new Response(''); } } // 还没有封面，由界面去画
    if (at === '/__bg') return fs.existsSync(BG) ? new Response(fs.readFileSync(BG)) : new Response('', { status: 404 });
    const f = path.normalize(path.join(UI, decodeURIComponent(at)));
    if (!f.startsWith(UI + path.sep)) return new Response('', { status: 403 });
    return net.fetch(pathToFileURL(f).toString());
  });
  session.fromPartition('persist:reader').protocol.handle('doc', docs.handler);
  store.load(); R.clearBuild(); R.preparePy(); create();
});
app.on('window-all-closed', () => app.quit());
// 用 Cmd+Q 退出时不会触发 window-all-closed，收尾要放在这里
app.on('will-quit', () => { D.quit(); R.stop(); R.closeShell(); LSP.stopAll(); store.flush(); store.cards.flush(); });
