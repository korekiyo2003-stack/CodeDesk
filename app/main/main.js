'use strict';
const { app, BrowserWindow, ipcMain, protocol, net, dialog, shell, nativeTheme, Menu } = require('electron');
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
const createReader = require('./reader');

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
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
  win.on('close', () => { const st = store.get(); const b = win.getNormalBounds(); st.settings = { ...st.settings, window: { width: b.width, height: b.height, max: win.isMaximized() } }; store.save(st); store.flush(); });
  win.on('closed', () => { win = null; });
  win.loadURL('app://ui/index.html');
}

handle('boot', () => ({ state: store.load(), catalog: JSON.parse(fs.readFileSync(path.join(UI, 'catalog.json'), 'utf8')), win: P.isWin, mac: P.isMac, home: P.home }));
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
const selftest = require('./selftest');
handle('env:selftest', () => selftest());

handle('reader', async (cmd, ...a) => { if (!reader || !(cmd in reader) || cmd === 'view') throw new Error('未知阅读器命令'); return reader[cmd](...a); });

app.whenReady().then(async () => {
  if (process.argv.includes('--selftest')) { // 命令行自检：逐个语言真实编译运行，结果写到 data/selftest.json
    store.load(); await T.detect(); const r = { env: T.get(), selected: T.selected(), results: await selftest() };
    fs.writeFileSync(path.join(P.data, 'selftest.json'), JSON.stringify(r, null, 1)); app.exit(r.results.every((x) => x.ok) ? 0 : 1); return;
  }
  protocol.handle('app', (req) => {
    if (new URL(req.url).pathname === '/__bg') return fs.existsSync(BG) ? new Response(fs.readFileSync(BG)) : new Response('', { status: 404 });
    const f = path.normalize(path.join(UI, decodeURIComponent(new URL(req.url).pathname)));
    if (!f.startsWith(UI + path.sep)) return new Response('', { status: 403 });
    return net.fetch(pathToFileURL(f).toString());
  });
  store.load(); R.clearBuild(); create();
});
app.on('window-all-closed', () => { R.stop(); R.closeShell(); store.flush(); app.quit(); });
