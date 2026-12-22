'use strict';
const path = require('path');
const { WebContentsView, session, shell, ipcMain, Menu, clipboard } = require('electron');

/** 左侧阅读器：独立的浏览器视图，加载作者原站。原站禁止 iframe 嵌入也不影响，因为它是顶层页面。 */
module.exports = function createReader(win, send) {
  const ses = session.fromPartition('persist:reader');
  // 去掉 Electron 标识，避免部分站点把它当成不支持的浏览器
  ses.setUserAgent(ses.getUserAgent().replace(/\s(Electron|CodeDesk|codedesk)\/\S+/g, ''));
  ses.setPermissionRequestHandler((_w, perm, cb) => cb(perm === 'clipboard-sanitized-write' || perm === 'fullscreen'));
  const view = new WebContentsView({ webPreferences: { partition: 'persist:reader', preload: path.join(__dirname, 'reader-preload.js'), sandbox: true, contextIsolation: true, nodeIntegration: false } });
  view.setVisible(false);
  win.contentView.addChildView(view);
  const wc = view.webContents;
  const web = (u) => /^https?:\/\//i.test(u);
  let wantScroll = 0;

  wc.loadURL('about:blank'); // 预热渲染进程，第一次打开教程更快
  let warm = true;
  const status = (extra = {}) => send('reader:status', { url: wc.getURL(), title: wc.getTitle(), back: wc.navigationHistory.canGoBack(), forward: wc.navigationHistory.canGoForward(), loading: wc.isLoadingMainFrame(), ...extra });
  wc.setWindowOpenHandler(({ url }) => { if (web(url)) wc.loadURL(url).catch(() => {}); return { action: 'deny' }; });
  wc.on('will-navigate', (e) => { if (!web(e.url)) { e.preventDefault(); if (/^mailto:/i.test(e.url)) shell.openExternal(e.url); } });
  wc.on('did-start-loading', () => status());
  wc.on('did-stop-loading', () => { status(); if (wantScroll) { wc.send('reader:scrollTo', wantScroll); wantScroll = 0; } });
  wc.on('did-navigate', (_e, u) => { if (u === 'about:blank') return; if (warm) { warm = false; wc.navigationHistory.clear(); } status({ navigated: true }); });
  wc.on('did-navigate-in-page', (_e, _u, main) => { if (main) status({ navigated: true }); });
  wc.on('page-title-updated', () => status());
  wc.on('did-fail-load', (_e, code, desc, url, main) => { if (main && code !== -3) send('reader:fail', { code, desc, url }); });
  wc.on('render-process-gone', () => send('reader:fail', { code: 0, desc: '页面进程意外退出', url: wc.getURL() }));
  wc.on('before-input-event', (e, i) => {
    if (i.type !== 'keyDown') return;
    const mod = process.platform === 'darwin' ? i.meta : i.control;
    if (mod && i.key === 'Enter') { e.preventDefault(); send('ui:key', 'run'); }
    else if (mod && ['=', '+', '-', '0'].includes(i.key)) { e.preventDefault(); send('ui:key', 'zoom' + (i.key === '=' ? '+' : i.key)); }
    else if (i.alt && i.key === 'ArrowLeft') { e.preventDefault(); wc.navigationHistory.goBack(); }
    else if (i.alt && i.key === 'ArrowRight') { e.preventDefault(); wc.navigationHistory.goForward(); }
  });
  wc.on('context-menu', (_e, p) => {
    const items = [];
    if (p.selectionText.trim()) items.push(
      { label: '选中内容放进编辑器', click: () => send('reader:code', { code: p.selectionText, lang: null }) },
      { label: '复制', role: 'copy' });
    if (web(p.linkURL)) items.push({ label: '复制链接地址', click: () => clipboard.writeText(p.linkURL) }, { label: '在系统浏览器中打开链接', click: () => shell.openExternal(p.linkURL) });
    items.push({ label: '后退', enabled: wc.navigationHistory.canGoBack(), click: () => wc.navigationHistory.goBack() }, { label: '重新加载', click: () => wc.reload() });
    Menu.buildFromTemplate(items).popup({ window: win });
  });
  const own = (fn) => (e, d) => { if (e.sender === wc) fn(d); };
  ipcMain.on('page:code', own((d) => { if (d && typeof d.code === 'string') send('reader:code', { code: d.code.slice(0, 200000), lang: d.lang || null }); }));
  ipcMain.on('page:outline', own((d) => send('reader:outline', d)));
  ipcMain.on('page:scroll', own((y) => send('reader:scroll', { url: wc.getURL(), y: Number(y) || 0 })));

  return {
    view,
    load(url, scroll) { if (!web(url)) throw new Error('只支持 http 和 https 网址'); wantScroll = scroll || 0; wc.loadURL(url).catch(() => { /* did-fail-load 已处理 */ }); },
    bounds(b) { view.setBounds({ x: Math.round(b.x), y: Math.round(b.y), width: Math.max(0, Math.round(b.width)), height: Math.max(0, Math.round(b.height)) }); },
    visible(v) { view.setVisible(!!v); },
    async snapshot() { const i = await wc.capturePage(); return i.isEmpty() ? null : i.toDataURL(); },
    zoom(f) { wc.setZoomFactor(Math.min(2.5, Math.max(0.5, f))); },
    back: () => wc.navigationHistory.goBack(), forward: () => wc.navigationHistory.goForward(),
    reload: () => wc.reload(), stop: () => wc.stop(),
    external: () => { if (web(wc.getURL())) shell.openExternal(wc.getURL()); },
    goto: (id) => wc.send('reader:goto', id), flash: (i) => wc.send('reader:block', i),
  };
};
