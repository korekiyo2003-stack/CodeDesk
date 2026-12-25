'use strict';
const $ = (s, r = document) => r.querySelector(s);
/** 建节点。文字一律走 textContent，教程页面传来的内容不会被当成 HTML */
function h(tag, a = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(a)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'k') e.style.setProperty('--k', v);
    else if (k === 'class') e.className = v;
    else if (k in e && typeof v !== 'string') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat().filter((x) => x != null && x !== false));
  return e;
}
const call = (n, ...a) => window.desk.call(n, ...a);
const LANGS = ['python', 'pytorch', 'c', 'cpp', 'rust', 'blender'];
const NAME = { python: 'Python', pytorch: 'PyTorch', c: 'C', cpp: 'C++', rust: 'Rust', blender: 'Blender' };
const EXT = { py: 'python', c: 'c', h: 'c', cpp: 'cpp', hpp: 'cpp', rs: 'rust' };
const K = (l) => `var(--${l})`;
let S, BASE, courses = [], view = 'map', filter = 'all', env = null, open = null;
let isWin = false, VERSION = '';
window.courseList = () => courses;
let C = null, cur = 0;                       // 当前课程与章节下标
let outline = { heads: [], blocks: [] }, drawerTab = 'toc', botTab = 'term';

/* ---------- 状态 ---------- */
const save = () => call('state:save', S);
function setup() {
  S.settings ||= {}; S.courses ||= {}; S.custom ||= []; S.tests ||= {}; S.lastFile ||= {};
  courses = [...BASE, ...S.custom, ...Lib.courses()].map((c) => {
    const flat = c.sections.flatMap((s, si) => s.c.map((x) => ({ ...x, si })));
    const top = flat.filter((x) => !x.d);
    const units = c.sections.length >= 8 ? c.sections.map((s) => ({ t: s.t, c: s.c })) : top.map((x, i) => {
      const a = flat.indexOf(x), b = i + 1 < top.length ? flat.indexOf(top[i + 1]) : flat.length;
      return { t: x.t, c: flat.slice(a, b) };
    });
    return { ...c, flat, units, index: new Map(flat.map((x, i) => [norm(x.u), i]).reverse()) };
  });
}
function norm(u) { try { const x = new URL(u); return (x.host.replace(/^www\./, '') + decodeURI(x.pathname)).replace(/(index)?\.html$/, '').replace(/\/+$/, '').replace(/^(vrm-addon-for-blender\.info)\/ja-jp/, '$1/en-us'); } catch { return u; } }
const prog = (id) => (S.courses[id] ||= { done: {} });
const isDone = (c, x) => !!(S.courses[c.id] && S.courses[c.id].done[norm(x.u)]);
const count = (c, xs = c.flat) => { const u = new Set(xs.map((x) => norm(x.u))); return [[...u].filter((n) => S.courses[c.id] && S.courses[c.id].done[n]).length, u.size]; };
const curOf = (c) => { const p = S.courses[c.id]; return p && p.u ? c.index.get(p.u) ?? 0 : 0; };
function slug(u) {
  let p; try { p = decodeURI(new URL(u).pathname); } catch { p = u; }
  let s = p.replace(/\.html?$/, '').replace(/\/index$/, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'home';
  if (s.length > 60 || /[^\x00-\x7f]/.test(p)) { let n = 0; for (const ch of p) n = (n * 31 + ch.codePointAt(0)) >>> 0; s = s.slice(-48).replace(/^_+/, '') + '_' + n.toString(36); }
  return s;
}
const key = () => `${C.id}/${slug(C.flat[cur].u)}`;
let toastT; function toast(t) { const e = $('#toast'); e.textContent = t; e.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (e.hidden = true), 3600); }
const oops = (e) => toast(String((e && e.message) || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''));
addEventListener('unhandledrejection', (e) => oops(e.reason));

/* ---------- 页面切换 ---------- */
function go(v) {
  view = v;
  document.querySelectorAll('#top .flat[data-go]').forEach((b) => b.classList.toggle('on', b.dataset.go === v));
  for (const n of ['map', 'study', 'env', 'lib', 'cards', 'log']) $('#' + n).hidden = n !== v;
  call('reader', 'visible', v === 'study' && $('#readerMsg').hidden);
  backdrop();
  if (v === 'map') { drawMap(); crumbs(); }
  if (v === 'env') { drawEnv(); crumbs('环境'); }
  if (v === 'lib') { Lib.draw(); crumbs('资料'); }
  if (v === 'cards') { Cards.draw(); crumbs('复习'); }
  if (v === 'log') { Log.draw(); crumbs('学习记录'); }
  if (v === 'study') { crumbs(C.title, C.flat[cur].t); layout(); }
  else if (C) $('#crumbs').append(h('button', { class: 'backto', onclick: () => go('study') }, `回到 ${C.flat[cur].t}`));
}
const mac = /Mac/.test(navigator.platform), modOf = (e) => (mac ? e.metaKey : e.ctrlKey);
const crumbs = (a, b) => $('#crumbs').replaceChildren(...(a ? [a, b ? ' ' : '', b ? h('b', {}, b) : ''] : []));
document.addEventListener('click', (e) => { const b = e.target.closest('[data-go]'); if (b) go(b.dataset.go); });

/* ---------- 线路图 ---------- */
const badge = (c) => h('span', { class: 'num' + (c.code.length > 3 ? ' long' : ''), k: K(c.lang) }, c.code);
const arrow = () => { const t = document.createElement('template'); t.innerHTML = '<svg viewBox="0 0 14 15"><path fill="currentColor" d="M13.376 11.552l-.264-10.44-10.44-.24.024 2.28 6.96-.048L.2 12.56l1.488 1.488 9.432-9.432-.048 6.912 2.304.024z"/></svg>'; return t.content.cloneNode(true); };
function pills(el, name, items, value, on) {
  el.replaceChildren(...items.map(([v, t, k]) => h('label', { k }, h('input', { type: 'radio', name, value: v, checked: v === value, onchange: () => on(v) }), h('span', {}, t))));
}
function drawMap() {
  const last = courses.find((c) => c.id === S.last) || courses[0];
  const i = curOf(last), x = last.flat[i], fresh = !S.last;
  const side = (n) => (last.flat[n] ? h('button', { title: last.flat[n].t, onclick: () => start(last, n) }, last.flat[n].t) : h('span', {}, ''));
  $('#board').style.setProperty('--k', K(last.lang));
  $('#board').replaceChildren(
    h('div', { class: 'b-main' }, badge(last), h('div', {}, h('h1', {}, x.t), h('p', {}, `${last.title}，${last.author}。${fresh ? '还没有学习记录，可以从这里开始，也可以在下面另选一条线路。' : `已完成 ${count(last)[0]} / ${count(last)[1]} 章。`}`)),
      h('button', { class: 'goBtn', id: 'resume', onclick: () => start(last, i, true) }, fresh ? '开始学习' : '继续学习', h('em', {}, arrow(), arrow()))),
    h('div', { class: 'band' }, side(i - 1), h('i'), side(i + 1)));
  pills($('#langFilter'), 'lf', [['all', '全部', 'var(--ink)'], ...LANGS.map((l) => [l, NAME[l], K(l)])], filter, (v) => { filter = v; drawLines(); });
  drawLines(); backdrop();
}
/* ---------- 背景板 ---------- */
let heroScene, sideScene;
const bg = () => (S.settings.bg ||= { scene: 'city', tod: 'auto', side: false });
const lineColor = () => { const c = C && view === 'study' ? C : courses.find((x) => x.id === S.last) || courses[0]; return { python: '#1f66b3', pytorch: '#d9480f', c: '#00808a', cpp: '#7b3fa0', rust: '#b07400', blender: '#c2447a' }[c.lang]; };
const sceneOpt = (deck) => () => ({ scene: bg().scene === 'custom' ? 'city' : bg().scene, tod: bg().tod, color: lineColor(), deck });
/** 按当前页面启停动画：离开首页或窗口在后台时不绘制 */
function backdrop() {
  const custom = bg().scene === 'custom', side = $('#sceneR'), img = custom ? `url("__bg?${bg().v || 0}")` : '';
  heroScene ||= Scene.mount($('#scene'), sceneOpt(0.5)); sideScene ||= Scene.mount(side, sceneOpt(0.78), false);
  $('#hero').style.backgroundImage = img; $('#scene').hidden = custom;
  view === 'map' && !custom && !document.hidden ? heroScene.start() : heroScene.stop();
  side.hidden = !bg().side || custom; $('#right').classList.toggle('scenic', bg().side); $('#right').style.setProperty('--bgimg', bg().side && custom ? img : 'none');
  if (window.monaco) monaco.editor.setTheme(bg().side ? 'cab-clear' : 'cab');
  if (bg().side && !custom && view === 'study') sideScene.once();
}
document.addEventListener('visibilitychange', backdrop);
// 站牌用两根吊杆挂在高架桥下，吊杆长度随窗口高度变化
new ResizeObserver(() => { const H = $('#hero').clientHeight; if (H) $('#hang').style.setProperty('--rod', Math.max(0, $('#hang').offsetTop - H * 0.5 - 14) + 'px'); }).observe($('#hang'));
function drawPanel() {
  const set = (o) => { Object.assign(bg(), o); save(); backdrop(); heroScene.once(); drawPanel(); };
  const tile = (id, name) => { const cv = h('canvas', {}); const b = h('button', { class: 'tile' + (bg().scene === id ? ' on' : ''), 'aria-pressed': String(bg().scene === id), onclick: () => set({ scene: id }) }, cv, name); Scene.mount(cv, () => ({ scene: id, tod: bg().tod, color: lineColor(), deck: 0.6, zoom: 0.28 }), false); return b; };
  const own = h('button', { class: 'tile own' + (bg().scene === 'custom' ? ' on' : ''), onclick: async () => { if (await call('bg:pick')) set({ scene: 'custom', v: Date.now() }); } }, h('span', {}, '＋'), '自选图片');
  if (bg().v) own.firstChild.style.backgroundImage = `url("__bg?${bg().v}")`;
  const times = h('div', { class: 'pills' }); pills(times, 'tod', Object.entries(Scene.times).map(([k, t]) => [k, t, 'var(--ink)']), bg().tod, (v) => set({ tod: v }));
  $('#bgPanel').replaceChildren(h('div', { class: 'tiles' }, Object.entries(Scene.names).map(([k, n]) => tile(k, n)), own), times,
    h('label', { class: 'rowl' }, h('span', { class: 'skew' }, h('input', { type: 'checkbox', checked: bg().side, onchange: (e) => set({ side: e.target.checked }) }), h('span', { 'data-on': '开', 'data-off': '关' })), '写代码的区域也用这幅背景'));
}
$('#bgBtn').onclick = () => { const p = $('#bgPanel'); p.hidden = !p.hidden; $('#bgBtn').setAttribute('aria-expanded', String(!p.hidden)); if (!p.hidden) drawPanel(); };
document.addEventListener('pointerdown', (e) => { if (!$('#bgPanel').hidden && !e.target.closest('#bgPanel,#bgBtn')) $('#bgBtn').click(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#bgPanel').hidden) { $('#bgBtn').click(); $('#bgBtn').focus(); } });
function drawLines() {
  $('#lines').replaceChildren(...courses.filter((c) => !c.book && (filter === 'all' || c.lang === filter)).map((c) => {
    const [d, n] = count(c), ci = curOf(c), started = !!(S.courses[c.id] && S.courses[c.id].u);
    const track = h('div', { class: 'track' + (c.units.length > 22 ? ' dense' : ''), role: 'group', 'aria-label': `${c.title} 的章节` }, c.units.map((u) => {
      const [a, b] = count(c, u.c); const here = started && u.c.some((x) => norm(x.u) === norm(c.flat[ci].u));
      const e = h('button', { class: 'st' + (here ? ' here' : ''), 'data-t': u.t, 'aria-label': u.t, onclick: () => start(c, c.flat.findIndex((x) => x.u === u.c[0].u)) });
      e.style.setProperty('--p', (100 * a) / b + '%'); return e;
    }));
    const box = h('article', { class: 'line', k: K(c.lang) }, h('div', { class: 'line-h' }, badge(c),
      h('div', {}, h('h2', {}, h('button', { onclick: () => { open = open === c.id ? null : c.id; drawLines(); }, 'aria-expanded': String(open === c.id) }, c.title)), h('small', {}, `${c.author}，${c.level}，${d} / ${n} 章`)),
      track,
      h('div', { class: 'line-a' }, h('button', { class: 'flat', onclick: () => { open = open === c.id ? null : c.id; drawLines(); } }, open === c.id ? '收起' : '概要'), h('button', { class: 'flat', onclick: () => start(c, ci, true) }, started ? '继续' : '开始'))));
    if (open === c.id) box.append(h('div', { class: 'board2' }, h('div', {},
      h('p', {}, c.intro), c.learn && c.learn.length ? [h('h3', {}, '你会学到'), h('ul', {}, c.learn.map((t) => h('li', {}, t)))] : null,
      c.before ? [h('h3', {}, '开始之前'), h('p', {}, c.before)] : null,
      h('p', { class: 'meta' }, `许可：${c.license}`, h('br'), c.site),
      c.custom ? h('button', { class: 'flat', onclick: () => removeSite(c) }, '移除这个网站') : null),
      h('div', { class: 'chs' }, c.sections.map((s, si) => h('details', { open: c.sections.length < 4 || c.flat[ci].si === si }, h('summary', {}, s.t),
        s.c.map((x) => h('button', { class: isDone(c, x) ? 'ok' : '', onclick: () => start(c, c.flat.findIndex((y) => y.u === x.u)) }, x.t, x.ex ? h('em', { class: 'ex' }, '练习') : null)))))));
    return box;
  }));
}
$('#q').addEventListener('input', (e) => {
  const words = e.target.value.trim().toLowerCase().split(/\s+/).filter(Boolean); const box = $('#hits');
  box.hidden = !words.length; if (!words.length) return;
  const r = [];
  for (const c of courses) if (filter === 'all' || c.lang === filter) c.flat.forEach((x, i) => { const t = `${x.t} ${c.sections[x.si].t}`.toLowerCase(); if (words.every((w) => t.includes(w))) r.push([c, x, i]); });
  box.replaceChildren(h('p', { class: 'meta' }, r.length ? `找到 ${r.length} 章${r.length > 40 ? '，显示前 40 个' : ''}` : '没有匹配的章节，换个词试试'),
    ...r.slice(0, 40).map(([c, x, i]) => h('button', { k: K(c.lang), onclick: () => start(c, i) }, badge(c), h('span', {}, x.t), h('span', { class: 'meta' }, `${c.title}，${c.sections[x.si].t}`))));
});

/* ---------- 对话框（先把阅读器换成截图，原生视图会盖住网页层） ---------- */
async function cover() { if (view !== 'study') return; try { const s = await Promise.race([call('reader', 'snapshot'), new Promise((r) => setTimeout(r, 250))]); if (s) { $('#snap').src = s; $('#snap').hidden = false; } } catch { /* 没有画面可截 */ } await call('reader', 'visible', false); }
function uncover() { $('#snap').hidden = true; if (view === 'study') call('reader', 'visible', $('#readerMsg').hidden); }
async function ask(build, cls = '') {
  await cover(); const d = $('#dlg'); d.className = cls;
  return new Promise((res) => { d.returnValue = ''; d.replaceChildren(build((v) => { res(v); d.close(); })); d.onclose = () => { res(null); uncover(); }; d.showModal(); });
}
const askText = (title, label, value, ok) => ask((end) => { const i = h('input', { value, spellcheck: 'false' }); setTimeout(() => { i.focus(); i.setSelectionRange(0, value.lastIndexOf('.') > 0 ? value.lastIndexOf('.') : value.length); }); return h('form', { onsubmit: (e) => { e.preventDefault(); if (i.value.trim()) end(i.value.trim()); } }, h('h2', {}, title), h('label', { class: 'f' }, label, i), h('div', { class: 'row' }, h('button', { class: 'flat', type: 'button', onclick: () => end(null) }, '取消'), h('button', { class: 'flat' }, ok))); });
const confirmBox = (title, text, ok) => ask((end) => h('div', {}, h('h2', {}, title), h('p', {}, text), h('div', { class: 'row' }, h('button', { class: 'flat', onclick: () => end(false) }, '取消'), h('button', { class: 'flat', onclick: () => end(true) }, ok))));
$('#addSite').onclick = async () => {
  let lang = 'python';
  const v = await ask((end) => {
    const t = h('input', { required: true, maxlength: '60' }), u = h('input', { type: 'url', required: true, placeholder: 'https://' }), p = h('div', { class: 'pills' });
    pills(p, 'al', LANGS.map((l) => [l, NAME[l], K(l)]), lang, (x) => (lang = x));
    return h('form', { onsubmit: (e) => { e.preventDefault(); end({ t: t.value.trim(), u: u.value.trim() }); } }, h('h2', {}, '添加网站'), h('label', { class: 'f' }, '名称', t), h('label', { class: 'f' }, '网址', u), p, h('div', { class: 'row' }, h('button', { class: 'flat', type: 'button', onclick: () => end(null) }, '取消'), h('button', { class: 'flat' }, '添加')));
  });
  if (!v) return;
  if (!/^https?:\/\//i.test(v.u)) return toast('网址要以 http:// 或 https:// 开头');
  const n = S.custom.reduce((m, c) => Math.max(m, +c.code.slice(1)), 0) + 1;
  S.custom.push({ id: 'my-' + Date.now().toString(36), code: 'X' + n, lang, title: v.t, author: new URL(v.u).host, license: '见原站', level: '自选', site: v.u, intro: '你添加的网站。阅读时可以把任意页面加入目录。', learn: [], before: '', custom: true, sections: [{ t: '收藏的页面', c: [{ t: v.t, u: v.u }] }] });
  setup(); save(); drawMap(); toast('已添加到线路图');
};
async function removeSite(c) {
  if (!(await confirmBox('移除 ' + c.title, '目录和进度会从线路图移除，已写的代码仍保留在 workspace 文件夹。', '移除'))) return;
  S.custom = S.custom.filter((x) => x.id !== c.id); delete S.courses[c.id]; if (S.last === c.id) delete S.last; setup(); save(); drawMap();
}

/* ---------- 学习台：阅读 ---------- */
async function start(c, i, resume) {
  await flushFile();
  C = c; cur = i; // 两个一起换：旧下标可能超出新课程的章节数
  const p = prog(c.id), x = c.flat[i];
  const same = resume && p.url && p.u === norm(x.u);
  $('#study').style.setProperty('--k', K(c.lang));
  $('#readerMsg').hidden = true;
  go('study'); await enter(i, true);
  applyPaper(); call('reader', 'zoom', S.settings.zoom || 1);
  call('reader', 'load', same ? p.url : x.u, same ? p.scroll : 0);
}
/** 切到第 i 章：目录、上一章下一章、对应的代码文件夹 */
async function enter(i, force) {
  if (!force && i === cur) return;
  await flushFile();
  cur = i; const x = C.flat[i], p = prog(C.id);
  p.u = norm(x.u); p.t = Date.now(); S.last = C.id; save();
  crumbs(C.title, x.t);
  drawStation(); drawDrawer(); await openFolder();
}
function drawStation() {
  const a = C.flat[cur - 1], b = C.flat[cur + 1], d = isDone(C, C.flat[cur]);
  $('#prevCh').textContent = a ? '← ' + a.t : ''; $('#prevCh').disabled = !a;
  $('#nextCh').textContent = b ? b.t + ' →' : ''; $('#nextCh').disabled = !b;
  $('#doneCh').textContent = d ? '✓ 已学完' : '标记学完'; $('#doneCh').classList.toggle('on', d);
}
const jump = async (i) => { const x = C.flat[i], b = C.book; await enter(i); if (b && x.p && String(status.url).startsWith(`doc://book/${b}/`)) call('reader', 'page', x.p); else call('reader', 'load', x.u, 0); };
$('#prevCh').onclick = () => jump(cur - 1); $('#nextCh').onclick = () => jump(cur + 1);
$('#doneCh').onclick = () => { const p = prog(C.id), u = norm(C.flat[cur].u); if (p.done[u]) delete p.done[u]; else p.done[u] = Date.now(); save(); drawStation(); drawDrawer(); };
function drawDrawer() {
  document.querySelectorAll('#drawerTabs button').forEach((b) => b.classList.toggle('on', b.dataset.d === drawerTab));
  const box = $('#drawerBody'); const y = box.scrollTop;
  if (drawerTab === 'toc') {
    const seen = new Set();
    box.replaceChildren(h('div', { class: 'toc' }, C.sections.flatMap((s) => [h('h4', {}, s.t), ...s.c.map((x) => { const i = C.flat.findIndex((q) => q.u === x.u); const on = i === cur && !seen.has(i); seen.add(i); return h('button', { class: `d${Math.min(2, x.d || 0)}${isDone(C, x) ? ' ok' : ''}${on ? ' on' : ''}${i === readAt() ? ' at' : ''}`, onclick: () => jump(i) }, h('i'), x.t, x.ex ? h('em', { class: 'ex' }, '练习') : null); })])),
      C.custom ? h('div', { style: 'padding:14px 8px' }, h('button', { class: 'flat', onclick: addPage }, '把当前页加入目录')) : '');
    box.scrollTop = y; const on = $('.toc .at') || $('.toc .on'); if (on) on.scrollIntoView({ block: 'nearest' });
  } else if (drawerTab === 'outline') box.replaceChildren(outline.heads.length ? h('div', { class: 'ol' }, outline.heads.map((x) => { const b = h('button', { onclick: () => call('reader', 'goto', x.i) }, x.t); b.style.paddingLeft = 8 + (x.l - 1) * 13 + 'px'; return b; })) : h('p', { class: 'meta', style: 'padding:8px' }, '这一页没有标题。'));
  else box.replaceChildren(...(outline.blocks.length ? outline.blocks.map((b) => h('div', { class: 'blk' }, h('pre', {}, b.code.split('\n').slice(0, 5).join('\n')), h('div', {}, `${b.lang ? NAME[b.lang] : '文本'}，${b.n} 行`, h('span', {}, h('button', { onclick: () => call('reader', 'flash', b.i) }, '定位'), h('button', { onclick: () => receive(b) }, '放进编辑器'))))) : [h('p', { class: 'meta', style: 'padding:8px' }, '这一页没有代码块。')]));
}
$('#drawerTabs').onclick = (e) => { const d = e.target.dataset.d; if (d) { drawerTab = d; $('#drawerBody').scrollTop = 0; drawDrawer(); } };
let status = {};
/** 本地 PDF 正在读的章节。滚动不会切换右侧文件夹，免得正在写的代码突然换掉 */
const readAt = () => (C && C.book && C.kind === 'pdf' ? Lib.chapterAt(C, Lib.pageOf(status.url)) : -1);
const applyPaper = () => { const t = S.settings.theme === 'dark' ? 'dark' : 'light', v = (S.settings.paper ||= { light: 'normal', dark: 'night' })[t]; $('#tPaper').dataset.v = v; $('#tPaper').title = `阅读底色：${{ normal: '原色', sepia: '护眼', night: '夜间' }[v]}，点一下切换`; return call('reader', 'paper', v); };
$('#tPaper').onclick = () => { const t = S.settings.theme === 'dark' ? 'dark' : 'light', l = ['normal', 'sepia', 'night']; S.settings.paper[t] = l[(l.indexOf(S.settings.paper[t]) + 1) % 3]; save(); applyPaper(); };
function addPage() {
  const c = S.custom.find((x) => x.id === C.id); if (!status.url || C.index.has(norm(status.url))) return toast('这一页已经在目录里');
  c.sections[0].c.push({ t: status.title || status.url, u: status.url }); save(); setup(); C = courses.find((x) => x.id === c.id); enter(C.flat.length - 1, true); toast('已加入目录');
}
let lastAt = -1;
function drawTitle(s) {
  const e = $('#pageTitle'), at = readAt(); e.title = s.url; e.classList.toggle('link', at >= 0 && at !== cur);
  if (at < 0) { e.textContent = s.title; e.onclick = null; return; }
  e.textContent = `第 ${Lib.pageOf(s.url)} 页，${C.flat[at].t}`; e.title = at === cur ? C.title : '点一下，右侧切换到这一章的代码文件夹'; e.onclick = at === cur ? null : () => enter(at).then(() => drawTitle(status));
}
desk.on('reader:pdf', (d) => Lib.gotPdf(d));
desk.on('reader:quote', async (q) => {
  if (!C) return; const n = $('#note'), page = /^doc:\/\/book/.test(q.url) ? `，第 ${Lib.pageOf(q.url)} 页` : '', from = /^https?:/.test(q.url) ? `[${q.title}](${q.url})` : C.title + page;
  n.value = `${n.value.trimEnd()}${n.value.trim() ? '\n\n' : ''}${q.text.split('\n').map((l) => '> ' + l).join('\n')}\n（${from}）\n`; noteDirty = true; await flushNote(); tab('note'); n.scrollTop = n.scrollHeight; toast('已摘录到这一章的笔记');
});
desk.on('reader:card', (q) => Cards.fromReader(q));
desk.on('reader:status', (s) => {
  status = s; if (!C) return;
  $('#rail').classList.toggle('move', s.loading); drawTitle(s);
  $('#tBack').disabled = !s.back; $('#tFwd').disabled = !s.forward;
  if (s.navigated) {
    if (!$('#readerMsg').hidden) { $('#readerMsg').hidden = true; if (view === 'study' && !$('#dlg').open) call('reader', 'visible', true); }
    // 有的站点加载完会再报告一次同一网址（页内导航），这时大纲仍然有效，不能清空
    const page = (u) => String(u || '').split('#')[0].replace(/^(doc:\/\/book\/[^/]+)\/.*/, '$1');
    if (page(outline.url) !== page(s.url)) { outline = { heads: [], blocks: [] }; if (drawerTab !== 'toc') drawDrawer(); }
    const i = C.index.get(norm(s.url)), p = prog(C.id);
    // 在正文里点链接走到目录中的另一章时，右侧代码文件夹跟着切换；目录外的页面只记住位置
    call('reader', 'zoom', S.settings.zoom || 1); Log.touch();
    if (C.kind === 'pdf') { const a = readAt(); if (a !== lastAt) { lastAt = a; if (drawerTab === 'toc') drawDrawer(); } }
    else if (i != null && norm(C.flat[cur].u) !== norm(s.url)) enter(i);
    if (p.url !== s.url) { p.url = s.url; p.scroll = 0; save(); }
  }
});
desk.on('reader:scroll', (d) => { Log.touch(); if (C) { const p = prog(C.id); if (p.url === d.url) { p.scroll = d.y; save(); } } });
desk.on('reader:outline', (o) => { outline = o; if (C && drawerTab !== 'toc') drawDrawer(); });
desk.on('reader:fail', (f) => {
  if (!C) return; call('reader', 'visible', false); const m = $('#readerMsg'); m.hidden = false;
  m.replaceChildren(h('h2', {}, '这一页没有打开'), h('p', {}, `${f.url}`), h('p', {}, `浏览器给出的原因是 ${f.desc || f.code}。先确认网络或代理能访问这个网站，再重试。右侧仍可正常写代码。`), h('button', { class: 'flat', onclick: () => call('reader', 'load', f.url, 0) }, '重试'));
});
$('#tBack').onclick = () => call('reader', 'back'); $('#tFwd').onclick = () => call('reader', 'forward'); $('#tReload').onclick = () => call('reader', 'reload'); $('#tExt').onclick = () => call('reader', 'external');
const zoom = (d) => { S.settings.zoom = d ? Math.min(2.5, Math.max(0.5, (S.settings.zoom || 1) + d)) : 1; save(); call('reader', 'zoom', S.settings.zoom); };
$('#tZoomIn').onclick = () => zoom(0.1); $('#tZoomOut').onclick = () => zoom(-0.1);
$('#tDrawer').onclick = () => { S.settings.nodrawer = !S.settings.nodrawer; save(); layout(); };
desk.on('ui:key', (k) => { if (k === 'run') run(); else if (k === 'zoom+') zoom(0.1); else if (k === 'zoom-') zoom(-0.1); else if (k === 'zoom0') zoom(0); else if (k === 'find') Find.open(); else if (k === 'palette') Jump.open(); });

/* ---------- 布局 ---------- */
function layout() {
  const s = $('#study'), r = S.settings.ratio || 0.52;
  s.classList.toggle('nodrawer', !!S.settings.nodrawer);
  s.style.setProperty('--lf', r + 'fr'); s.style.setProperty('--rf', 1 - r + 'fr');
  s.style.setProperty('--bh', (S.settings.bh || 38) + '%'); place(); fitAll();
}
const place = () => { if (view === 'study') { const b = $('#reader').getBoundingClientRect(); call('reader', 'bounds', { x: b.x, y: b.y, width: b.width, height: b.height }); } };
new ResizeObserver(place).observe($('#reader'));
function splitter(el, move) {
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault(); el.classList.add('drag'); document.body.classList.add('drag'); const covered = cover();
    const ac = new AbortController(), o = { signal: ac.signal, capture: true };
    const up = () => { ac.abort(); el.classList.remove('drag'); document.body.classList.remove('drag'); save(); layout(); covered.then(uncover); };
    addEventListener('pointermove', (ev) => (ev.buttons ? move(ev) : up()), o); addEventListener('pointerup', up, o); addEventListener('pointercancel', up, o); addEventListener('blur', up, o);
  });
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const setX = (r) => { S.settings.ratio = clamp(r, 0.22, 0.78); layout(); };
const setY = (r) => { S.settings.bh = clamp(r, 15, 80); layout(); };
splitter($('#splitX'), (e) => { const a = $('#left').getBoundingClientRect().left; setX((e.clientX - a) / (innerWidth - a - 7)); });
splitter($('#splitY'), (e) => { const b = $('#right').getBoundingClientRect(); setY((100 * (b.bottom - e.clientY)) / b.height); });
$('#splitX').onkeydown = (e) => { const d = { ArrowLeft: -0.03, ArrowRight: 0.03 }[e.key]; if (d) setX((S.settings.ratio || 0.52) + d); };
$('#splitY').onkeydown = (e) => { const d = { ArrowUp: 4, ArrowDown: -4 }[e.key]; if (d) setY((S.settings.bh || 38) + d); };

/* ---------- 编辑器与文件 ---------- */
let ed, monacoReady, files = [], file = null, dirty = null, loadSeq = 0; const models = new Map(), views = new Map();
function initEditor() {
  require.config({ paths: { vs: new URL('vendor/monaco/vs', location.href).href } });
  return (monacoReady = new Promise((res) => require(['vs/editor/editor.main'], () => {
    const theme = { base: 'vs-dark', inherit: true, rules: [{ token: 'comment', foreground: '7f97a5' }, { token: 'keyword', foreground: 'ffb45e' }, { token: 'string', foreground: '8fd6a8' }, { token: 'number', foreground: 'ff9d8a' }, { token: 'type', foreground: '7cc7f2' }], colors: { 'editor.background': '#14212b', 'editor.lineHighlightBackground': '#1c2d39', 'editorLineNumber.foreground': '#4f6675', 'editorLineNumber.activeForeground': '#ffc400', 'editorCursor.foreground': '#ffc400' } };
    monaco.editor.defineTheme('cab', theme);
    monaco.editor.defineTheme('cab-clear', { ...theme, colors: { ...theme.colors, 'editor.background': '#14212b00', 'editor.lineHighlightBackground': '#2a3f4d88' } });
    ed = monaco.editor.create($('#editor'), { theme: 'cab', model: null, automaticLayout: true, fontFamily: 'Cascadia Code, Consolas, DejaVu Sans Mono, monospace', fontSize: 15, fontLigatures: false, minimap: { enabled: false }, scrollBeyondLastLine: false, smoothScrolling: true, padding: { top: 10 }, tabSize: 4, bracketPairColorization: { enabled: true }, unicodeHighlight: { ambiguousCharacters: false }, glyphMargin: true, fixedOverflowWidgets: true, quickSuggestions: { other: true, comments: false, strings: false }, parameterHints: { enabled: true }, inlayHints: { fontSize: 12, padding: true } });
    ed.addAction({ id: 'run', label: '运行', keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter], run: () => run() });
    ed.addAction({ id: 'f5', label: '运行，或调试时继续', keybindings: [monaco.KeyCode.F5], run: () => (Debug.paused() ? Debug.act('continue') : run()) });
    ed.addAction({ id: 'card', label: '做成复习卡片', contextMenuGroupId: '9_cutcopypaste', contextMenuOrder: 9, run: () => Cards.fromEditor() });
    Lsp.providers(); Debug.attach();
    ed.addAction({ id: 'save', label: '保存', keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS], run: async () => { await flushFile(); toast('已保存'); } });
    res();
  })));
}
let saveT;
/** 把未保存的改动写盘。dirty 里记住目标文件夹，切换章节时不会写错地方 */
async function flushFile() { clearTimeout(saveT); if (noteDirty) await flushNote(); if (!dirty) return; const d = dirty; dirty = null; await call('files:write', d.k, d.name, d.model.getValue()); Debug.sync(); Lsp.saved(d.model); }
/** 这一章配的练习。取到之后作为 scene.py 的初始内容，用户改过的文件不受影响 */
let practice = {};
async function loadPractice() {
  const ex = C.flat[cur].ex, k = key(); if (practice.k === k) return;
  const code = ex ? await fetch(`practice/${C.lang}/${ex}.py`).then((r) => (r.ok ? r.text() : null)).catch(() => null) : null;
  if (key() === k) practice = { k, code };
}
async function openFolder() {
  await monacoReady; const n = ++loadSeq, k = key();
  const names = await call('files:list', k); if (n !== loadSeq) return;
  files = names; $('#note').value = (await call('files:read', k, 'notes.md')) || ''; $('#note').dataset.k = k;
  drawProblems([]); drawTests();
  const want = S.lastFile[k];
  if (want && files.includes(want)) return openFile(want);
  const st = STARTERS[C.lang]; await loadPractice();
  if (n !== loadSeq) return;
  await openFile(files.includes(st.file) ? st.file : files[0] || st.file);
}
async function openFile(name) {
  await flushFile(); const n = ++loadSeq, k = key(), id = `${k}/${name}`;
  let m = models.get(id);
  if (!m) {
    let text = await call('files:read', k, name); if (n !== loadSeq) return;
    if (text == null) { const s = Object.values(STARTERS).find((x) => x.file === name); text = name === 'scene.py' && practice.k === k && practice.code ? practice.code : s ? s.code : ''; }
    const lang = EXT[name.split('.').pop()] || 'plaintext';
    m = models.get(id) || monaco.editor.createModel(text, lang, monaco.Uri.parse(Lsp.uriFor(k, name)));
    if (!models.has(id)) { models.set(id, m); m.onDidChangeContent(() => { dirty = { k, name, model: m }; Lsp.changed(m); monaco.editor.setModelMarkers(m, 'run', []); if (runProblems.length) drawProblems([]); clearTimeout(saveT); saveT = setTimeout(flushFile, 500); if (!files.includes(name)) { files.push(name); drawFiles(); } }); }
  }
  if (file && ed.getModel()) views.set(file.id, ed.saveViewState());
  // Blender 练习的说明写在行尾，换行后才看得全
  file = { id, k, name, model: m }; ed.setModel(m); ed.updateOptions({ wordWrap: usesBpy(m.getValue()) ? 'on' : 'off' }); if (views.has(id)) ed.restoreViewState(views.get(id));
  S.lastFile[k] = name; save(); drawFiles(); drawTests(); drawProblems([]); Debug.refresh();
  // 语言服务按磁盘上的文件分析，新文件先存下来
  Lsp.open(file);
}
const langNow = () => { if (!file) return 'python'; const l = EXT[file.name.split('.').pop()]; return l !== 'python' ? l : usesBpy(file.model.getValue()) ? 'blender' : usesTorch() ? 'pytorch' : l; };
const usesBpy = (t) => /^\s*(import|from)\s+bpy\b/m.test(t);
const usesTorch = () => file.name === 'torch_main.py' || /^\s*(import|from)\s+(torch|torchvision|d2l)\b/m.test(file.model.getValue());
const wantsTorchEnv = () => usesTorch() || (env && env.selected.torch && /^\s*(import|from)\s+(numpy|matplotlib|pandas)\b/m.test(file.model.getValue()));
function drawFiles() {
  const l = langNow();
  pills($('#langPick'), 'lp', LANGS.map((x) => [x, NAME[x], K(x)]), l, (v) => openFile(STARTERS[v].file).then(() => ed.focus()));
  const shown = files.includes(file.name) ? files : [...files, file.name];
  const ext = file.name.split('.').pop(), same = shown.filter((f) => f.endsWith('.' + ext)).length;
  $('#fileTabs').replaceChildren(...shown.flatMap((f) => [h('button', { class: f === file.name ? 'on' : '', onclick: () => openFile(f), ondblclick: () => renameFile(f), title: '双击改名' }, f), f === file.name && files.includes(f) ? h('button', { class: 'x', title: '移到回收站', 'aria-label': `删除 ${f}`, onclick: () => trashFile(f) }, '×') : null]).filter(Boolean),
    h('button', { title: '新建文件', 'aria-label': '新建文件', onclick: newFile }, '＋'), h('span', { class: 'grow' }),
    (ext === 'c' || ext === 'cpp') && same > 1 ? h('label', { title: `把这个文件夹里所有 .${ext} 文件一起编译链接` }, h('input', { type: 'checkbox', checked: !!S.settings.multi, onchange: (e) => { S.settings.multi = e.target.checked; save(); } }), '编译全部文件') : '',
    h('button', { title: '打开这一章的代码文件夹', onclick: () => call('files:reveal', key()) }, '打开文件夹'));
  $('#strictWrap').hidden = !(ext === 'c' || ext === 'cpp');
}
const freeName = (base, ext) => { let n = 1, f; do f = `${base}${n++}.${ext}`; while (files.includes(f)); return f; };
async function newFile() { const ext = file.name.split('.').pop(); const n = await askText('新建文件', '文件名', freeName('demo', ext), '新建'); if (!n) return; if (files.includes(n)) return toast(n + ' 已存在'); await flushFile(); await call('files:write', key(), n, ''); files.push(n); await openFile(n); ed.focus(); }
async function renameFile(f) {
  const n = await askText('重命名', '新的文件名', f, '重命名'); if (!n || n === f) return; await flushFile(); const k = key();
  if (!files.includes(f)) await call('files:write', k, f, file.model.getValue());
  await call('files:rename', k, f, n); forget(`${k}/${f}`); if (S.tests[`${k}/${f}`]) { S.tests[`${k}/${n}`] = S.tests[`${k}/${f}`]; delete S.tests[`${k}/${f}`]; }
  files = await call('files:list', k); await openFile(n);
}
function forget(id) { const m = models.get(id); if (!m) return; if (dirty && dirty.model === m) dirty = null; if (file && file.id === id) { ed.setModel(null); file = null; } models.delete(id); views.delete(id); Lsp.forget(m); m.dispose(); }
async function trashFile(f) {
  if (!(await confirmBox('删除 ' + f, '文件会移到回收站，可以从那里恢复。', '删除'))) return; const k = key();
  await call('files:trash', k, f); forget(`${k}/${f}`); files = files.filter((x) => x !== f); await openFile(files[0] || STARTERS[C.lang].file);
}
/** 收到教程里的代码。不会覆盖你写过的内容：起始文件没动过就替换，否则新建 snippetN */
async function receive({ code, lang }) {
  if (!C) return; await flushFile();
  const l0 = lang || (['pytorch', 'blender'].includes(langNow()) ? 'python' : langNow()); let text = wrapSnippet(code, l0);
  const torch = l0 === 'python' && /^\s*(import|from)\s+(torch|d2l)/m.test(text);
  // Blender 教程里的 Python 片段常常省略 import bpy，补上才会交给 Blender 运行
  const blend = l0 === 'python' && (usesBpy(text) || /\b(bpy|bmesh|mathutils)\./.test(text));
  if (blend && !usesBpy(text)) text = 'import bpy\n' + text;
  const st = STARTERS[torch ? 'pytorch' : blend ? 'blender' : l0]; let name = st.file;
  if (files.includes(name)) { const old = await call('files:read', key(), name); if (old.trim() && old !== st.code && old !== practice.code) name = freeName('snippet', st.ext); }
  await openFile(name);
  ed.pushUndoStop(); ed.executeEdits('tutorial', [{ range: file.model.getFullModelRange(), text }]); ed.pushUndoStop();
  await flushFile(); if (!files.includes(name)) files.push(name); drawFiles(); ed.setScrollTop(0); ed.focus();
  toast(text === code ? `已放进 ${name}` : blend ? `已放进 ${name}，并补上 import bpy` : `已放进 ${name}，并补上 main 外壳`);
}
desk.on('reader:code', receive);
let noteDirty = false, noteT;
async function flushNote() { clearTimeout(noteT); if (!noteDirty) return; noteDirty = false; const n = $('#note'); await call('files:write', n.dataset.k, 'notes.md', n.value); }
$('#note').oninput = () => { noteDirty = true; clearTimeout(noteT); noteT = setTimeout(flushNote, 600); };

/* ---------- 运行 ---------- */
let term, fit, sh, shFit, running = false, shellOn = null;
const TT = { background: '#101b23', foreground: '#d7e1e6', cursor: '#ffc400', selectionBackground: '#3a5666', blue: '#5b9ee6', red: '#ff8d7d', green: '#3cc794', yellow: '#ffc857', cyan: '#5cc8d1' };
function mkTerm(el, onData) {
  const t = new Terminal({ theme: TT, fontFamily: 'Cascadia Code, Consolas, DejaVu Sans Mono, monospace', fontSize: 14, cursorBlink: true, scrollback: 8000, convertEol: false }); const f = new FitAddon.FitAddon();
  t.loadAddon(f); t.open(el); t.onData(onData);
  t.attachCustomKeyEventHandler((e) => {
    if (e.defaultPrevented) return false; // 已被调试快捷键用掉，不再发给程序 // Ctrl+C 有选区时复制，没有选区时中断；Ctrl+V 粘贴
    if (e.type !== 'keydown') return true;
    if (modOf(e) && e.key === 'Enter') { run(); e.preventDefault(); return false; }
    if (mac || !e.ctrlKey) return true;
    if (e.key === 'c' && t.hasSelection()) { navigator.clipboard.writeText(t.getSelection()); t.clearSelection(); e.preventDefault(); return false; }
    if (e.key === 'v') return false;
    return true;
  });
  return [t, f];
}
function fitAll() {
  if (view !== 'study') return;
  if (term && !$('#paneTerm').hidden) { fit.fit(); call('run:resize', term.cols, term.rows); }
  if (sh && botTab === 'shell') { shFit.fit(); call('shell:resize', sh.cols, sh.rows); }
}
new ResizeObserver(() => fitAll()).observe($('#bottom'));
function tab(t) {
  botTab = t; const P = { term: 'Term', fig: 'Fig', vars: 'Vars', test: 'Test', prob: 'Prob', note: 'Note', shell: 'Shell' };
  // 图像和变量要和程序输出对照着看，够宽时并排显示
  const duo = (t === 'fig' || t === 'vars') && $('#bottom').clientWidth >= 640; $('#bottom').classList.toggle('duo', duo);
  for (const k in P) $('#pane' + P[k]).hidden = k !== t && !(duo && k === 'term');
  document.querySelectorAll('#botTabs button').forEach((b) => b.classList.toggle('on', b.dataset.b === t));
  fitAll(); if (t === 'shell') openShell();
}
$('#botTabs').onclick = (e) => { if (e.target.dataset.b) tab(e.target.dataset.b); };
async function openShell() {
  if (!sh) { [sh, shFit] = mkTerm($('#paneShell'), (d) => call('shell:write', d)); }
  fitAll(); if (shellOn === key()) return sh.focus(); shellOn = key(); sh.reset();
  await call('shell:open', shellOn, { cols: sh.cols, rows: sh.rows }); sh.focus();
}
desk.on('shell:data', (d) => sh && sh.write(d)); desk.on('shell:exit', () => { shellOn = null; sh && sh.write('\r\n命令行已退出，再点一次“命令行”重新打开。\r\n'); });
const busy = (b) => { running = b; const r = $('#runBtn'); r.classList.toggle('busy', b); $('span', r).textContent = b ? '停止' : '运行'; $('#dbgBtn').hidden = b || !Debug.can(); };
const info = (t, c = '') => { const e = $('#runInfo'); e.textContent = t; e.style.color = c; e.title = t; };
const ms = (x) => (x >= 1000 ? (x / 1000).toFixed(2) + ' 秒' : Math.round(x) + ' 毫秒');
const debugRun = () => { if (!running) run(Debug.plan()); };
$('#dbgBtn').onclick = debugRun;
async function run(debug) {
  if (view !== 'study' || !file) return; if (running) return call('run:stop');
  busy(true); Log.ran(); if (debug) { Debug.begin(); tab('vars'); } else if (botTab !== 'fig' || !$('#bottom').classList.contains('duo')) tab('term'); term.reset(); drawProblems([]); info('准备运行');
  try {
    await flushFile(); await call('files:write', file.k, file.name, file.model.getValue()); if (!files.includes(file.name)) { files.push(file.name); drawFiles(); }
    if (!env) env = await call('env:detect');
    await call('run', { key: file.k, name: file.name, torch: wantsTorchEnv(), strict: S.settings.strict, multi: S.settings.multi, cols: term.cols, rows: term.rows, debug: debug || null }); term.focus();
  } catch (e) { busy(false); Debug.end(); info('没有运行'); oops(e); }
}
$('#runBtn').onclick = () => run();
desk.on('run:event', ({ type, d }) => {
  if (type === 'data') return term.write(d);
  if (type === 'fig') return Figs.add(d);
  if (type === 'debug') return Debug.event(d);
  if (type === 'phase') { term.write(`\x1b[90m$ ${d.cmd}\x1b[0m\r\n`); info(d.phase === 'compile' ? '正在编译' : '正在运行，需要输入时直接在这里打字'); if (d.problems && d.problems.length) drawProblems(d.problems); return; }
  busy(false); drawProblems(d.problems || []); Debug.end();
  if (d.blend) Figs.blend({ id: d.blend, key: file.k, from: file.name });
  const say = (t, c) => term.write(`\r\n\x1b[${c}m${t}\x1b[0m\r\n`);
  if (d.error) { say(d.error, 33); info('没有运行', '#ffc857'); return; }
  if (d.stopped) { say('已停止', 33); info('已停止', '#ffc857'); return; }
  if (d.compileFailed) { say('编译没有通过，“问题”里可以点击跳到出错的行', 31); info(`编译失败，用时 ${ms(d.compileMs)}`, '#ff8d7d'); return; }
  const t = (d.compileMs ? `编译 ${ms(d.compileMs)}，` : '') + `运行 ${ms(d.runMs)}`;
  if (d.code === 0 && !d.hint) { info(`正常结束，${t}`, '#3cc794'); say(`正常结束，返回值 0`, 90); } else { say(d.hint || `程序返回 ${d.code}`, 31); info(`${d.signal ? `被信号 ${d.signal} 终止` : `返回值 ${d.code}`}，${t}`, '#ff8d7d'); }
});
let runProblems = [];
/** 不带参数时只刷新列表：运行得到的问题优先，没有时列出边写边查到的 */
function drawProblems(given) {
  if (given) runProblems = given; const list = runProblems.length ? runProblems : file ? Lsp.problems(file) : [];
  if (monacoReady && window.monaco && file) for (const m of [file]) monaco.editor.setModelMarkers(m.model, 'run', runProblems.filter((p) => p.file === m.name).map((p) => { const line = Math.min(p.line, m.model.getLineCount()); return { startLineNumber: line, startColumn: p.col > 1 ? p.col : m.model.getLineFirstNonWhitespaceColumn(line) || 1, endLineNumber: line, endColumn: m.model.getLineMaxColumn(line), message: p.msg, severity: { error: 8, warning: 4, info: 2 }[p.sev] }; }));
  $('[data-b=prob]').textContent = list.length ? `问题 ${list.length}` : '问题';
  $('#paneProb').replaceChildren(...(list.length ? list.map((p) => h('button', { onclick: async () => { if (p.file !== file.name && files.includes(p.file)) await openFile(p.file); ed.revealLineInCenter(p.line); ed.setPosition({ lineNumber: p.line, column: p.col }); ed.focus(); } }, h('b', { class: p.sev }, { error: '错误', warning: '警告', info: '提示' }[p.sev]), h('code', {}, `${p.file}:${p.line}`), h('span', {}, p.msg))) : [h('p', { class: 'empty' }, '没有问题。写代码时查到的错误，以及运行后的编译错误、警告和 Python 异常会列在这里，点一下跳到对应的行。')]));
}

/* ---------- 测试用例 ---------- */
const casesOf = () => (file ? (S.tests[file.id] ||= []) : []);
const ST = { pass: '通过', fail: '输出不一致', crash: '运行出错', timeout: '超过 10 秒，已停止', toolong: '输出过长，已停止' };
let testMsg = '', testing = false;
function drawTests() {
  if (!file) return; const cs = file ? S.tests[file.id] || [] : [];
  const box = (c, i) => { const r = c.r; return h('section', { class: 'case ' + (r ? (r.status === 'pass' ? 'pass' : 'bad') : '') },
    h('header', {}, h('span', {}, `用例 ${i + 1}`, r ? `：${ST[r.status]}，${ms(r.ms)}` : ''), h('button', { 'aria-label': `删除用例 ${i + 1}`, onclick: () => { cs.splice(i, 1); save(); drawTests(); } }, '×')),
    h('label', {}, '输入', h('textarea', { spellcheck: 'false', oninput: (e) => { c.in = e.target.value; c.r = null; save(); } })), h('label', {}, '期望输出', h('textarea', { spellcheck: 'false', oninput: (e) => { c.out = e.target.value; c.r = null; save(); } })),
    h('div', { class: 'out' }, '实际输出', h('pre', {}, r ? [r.out, r.hint, r.err].filter(Boolean).join('\n') : ''))); };
  const nodes = cs.map((c, i) => { const n = box(c, i); const [a, b] = n.querySelectorAll('textarea'); a.value = c.in; b.value = c.out; return n; });
  $('#paneTest').replaceChildren(h('div', { class: 'cases' }, h('div', { class: 'row' }, h('button', { class: 'dbtn', disabled: testing, onclick: runTests }, testing ? '正在测试' : '运行全部用例'), h('button', { class: 'dbtn', onclick: () => { casesOf().push({ in: '', out: '' }); save(); drawTests(); } }, '添加用例'), h('span', {}, testMsg)), cs.length ? '' : h('p', { class: 'empty', style: 'padding:0' }, '给程序准备一组输入和期望输出，一次跑完所有用例。比较时忽略行尾空格和末尾空行。'), ...nodes));
}
async function runTests() {
  const cs = casesOf(), f = file; if (!cs.length) return toast('先添加一个用例'); testing = true; testMsg = ''; drawTests();
  try {
    await flushFile(); await call('files:write', f.k, f.name, f.model.getValue()); if (!env) env = await call('env:detect');
    const r = await call('test', { key: f.k, name: f.name, torch: wantsTorchEnv(), strict: S.settings.strict, multi: S.settings.multi, cases: cs.map((c) => ({ in: c.in, out: c.out })) });
    if (r.error) testMsg = r.error; else if (r.compileLog != null) { testMsg = '编译没有通过'; term.reset(); term.write(r.compileLog.replace(/\n/g, '\r\n')); if (file === f) { drawProblems(r.problems); tab('prob'); } }
    else { r.results.forEach((x, i) => { if (cs[i]) cs[i].r = x; }); testMsg = `${r.results.filter((x) => x.status === 'pass').length} / ${r.results.length} 通过`; }
  } finally { testing = false; save(); drawTests(); }
}

/* ---------- 环境 ---------- */
let log = null, logFit;
function markEnv() { const s = env && env.selected; $('#envBtn').classList.toggle('warn', !!env && !(env.gcc && env.gxx && env.rustc && s.python && s.torch)); }
async function detect() { env = await call('env:detect'); markEnv(); await Lsp.detect(); if (file) { Lsp.setPython(); Lsp.open(file); } return env; }
async function drawEnv(result) {
  const box = h('div', {}); $('#env').replaceChildren(box);
  if (!env) { box.append(h('h1', {}, '环境'), h('p', {}, '正在检测')); await detect(); if (view === 'env') return drawEnv(result); return; }
  const row = (t, v, path, extra) => h('div', { class: 'eq' }, h('h2', {}, t), h('div', {}, v ? h('span', { class: 'good' }, v) : h('span', { class: 'bad' }, '没有找到'), path ? h('code', {}, path) : ''), extra || '');
  const pick = (k, list, sel, fmt) => list.length ? h('select', { 'aria-label': '选择解释器', onchange: async (e) => { S.settings[k] = e.target.value; await save(); await detect(); drawEnv(); } }, list.map((p) => h('option', { value: p.path, selected: p.path === sel }, fmt(p)))) : '';
  const py = env.pythons.find((p) => p.path === env.selected.python), tor = env.pythons.find((p) => p.path === env.selected.torch);
  box.append(h('h1', {}, '环境'), h('p', {}, `软件、代码和缓存都在 ${env.home}。${mac ? 'C 和 C++ 使用苹果命令行工具里的 Clang，Rust 自带' : 'C、C++、Rust 工具链自带'}，不改动系统的 PATH。`),
    row('C', env.gcc && env.gcc.v, env.gcc && env.gcc.path, env.clt ? '' : h('button', { class: 'flat', onclick: async () => { await call('env:clt'); toast('请在系统弹出的窗口里完成安装，再点重新检测'); } }, '安装编译器')), row('C++', env.gxx && env.gxx.v, env.gxx && env.gxx.path), row('Rust', env.rustc && `rustc ${env.rustc.v}`, env.rustc && env.rustc.path),
    h('div', { class: 'eq' }, h('h2', {}, 'Python'), h('div', {}, py ? h('span', { class: 'good' }, 'Python ' + py.v) : h('span', { class: 'bad' }, '没有找到，可从 python.org 安装，或手动选择'), pick('pythonPath', env.pythons, env.selected.python, (p) => `${p.v}  ${p.path}`)), h('button', { class: 'flat', onclick: async () => { const f = await call('env:pick'); if (!f) return; S.settings.pythonPath = f; await save(); await detect(); if (env.selected.python !== f) toast('这个文件不能作为 Python 运行'); drawEnv(); } }, '手动选择')),
    h('div', { class: 'eq' }, h('h2', {}, 'PyTorch'), h('div', {}, tor ? h('span', { class: 'good' }, `torch ${tor.torch}，Python ${tor.v}`) : h('span', { class: 'bad' }, '还没有安装'), pick('torchPath', env.pythons.filter((p) => p.torch), env.selected.torch, (p) => `torch ${p.torch}  ${p.path}`), h('code', {}, env.gpu ? env.gpu.mps ? 'Apple GPU，PyTorch 里用 mps 设备加速' : `显卡 ${env.gpu.name}，驱动支持 CUDA ${env.gpu.cuda || '未知'}` : '没有检测到 NVIDIA 显卡，将使用 CPU')), tor ? '' : h('button', { class: 'flat', id: 'instTorch', onclick: installTorch }, '安装 PyTorch')),
    lspRow(), verRow(),
    h('div', { class: 'actions' }, h('button', { class: 'flat', id: 'selftest', onclick: async (e) => { e.target.disabled = true; e.target.textContent = '正在逐个编译运行'; const r = await call('env:selftest'); drawEnv(r); } }, '全部自检'), h('button', { class: 'flat', onclick: async () => { env = null; drawEnv(); } }, '重新检测'), h('button', { class: 'flat', onclick: () => call('open:home') }, '打开代码文件夹')));
  if (result) box.append(...result.map((r) => h('div', { class: 'eq' }, h('h2', {}, r.label), h('div', {}, h('span', { class: r.ok ? 'good' : 'bad' }, r.ok ? `通过，运行 ${ms(r.ms)}` : '没有通过'), r.detail ? h('code', {}, r.detail) : ''))));
}
function lspRow() {
  const s = Lsp.status();
  return h('div', { class: 'eq' }, h('h2', {}, '智能提示'), h('div', {}, ...['python', 'c', 'rust'].map((k) => h('span', { class: (s.has[k] ? 'good' : 'bad') + ' chip' }, `${{ python: 'Python', c: 'C 和 C++', rust: 'Rust' }[k]}：${s.has[k] ? s.LABEL[k] : '未安装'}`)), h('code', {}, Object.values(s.has).every(Boolean) ? '补全、悬停说明、参数提示、边写边查错' : '缺少的部分重新运行一次安装命令即可补上')),
    h('label', { class: 'skew' }, h('input', { type: 'checkbox', checked: s.on, onchange: (e) => Lsp.toggle(e.target.checked) }), h('span', { 'data-on': '开', 'data-off': '关' })));
}
function verRow() {
  const cmd = mac ? 'curl -fsSL https://raw.githubusercontent.com/korekiyo2003-stack/CodeDesk/main/install/get.sh | bash' : 'irm https://raw.githubusercontent.com/korekiyo2003-stack/CodeDesk/main/install/get.ps1 | iex', out = h('span', {}, `CodeDesk ${VERSION}`), code = h('code', {});
  const b = h('button', { class: 'flat', onclick: async () => { b.disabled = true; try { const r = await call('update:check'); out.textContent = r.newer ? `有新版本 ${r.latest}，当前是 ${r.now}` : `已是最新版 ${r.now}`; if (r.newer) { code.textContent = `退出软件后，在${mac ? '终端' : ' PowerShell '}里运行：${cmd}`; b.replaceWith(h('button', { class: 'flat', onclick: () => navigator.clipboard.writeText(cmd).then(() => toast('命令已复制')) }, '复制更新命令')); } } catch (e) { oops(e); } finally { b.disabled = false; } } }, '检查更新');
  return h('div', { class: 'eq' }, h('h2', {}, '版本'), h('div', {}, out, code), b);
}
async function installTorch() {
  if (!(await confirmBox('安装 PyTorch', `会在 toolchains 里的 pytorch-venv 新建独立环境，从 pytorch.org 与 PyPI 下载。${mac ? '大约几百 MB。' : '带显卡加速的版本有好几 GB，请留出时间。'}其他项目的 Python 不受影响。`, '开始安装'))) return;
  $('#instTorch').disabled = true; const el = h('div', { id: 'instLog' }); $('#env>div').append(el); [log, logFit] = mkTerm(el, () => {}); logFit.fit(); el.scrollIntoView();
  const r = await call('env:installTorch'); await detect();
  if (r.error || !r.ok) { log.write('\r\n\x1b[31m' + (r.error || '安装没有完成。上面最后几行写明了原因，修正后可以再点一次，已下载的部分会复用。') + '\x1b[0m\r\n'); $('#instTorch').disabled = false; } else { toast('PyTorch 已安装'); drawEnv(); }
}
desk.on('install:event', ({ d }) => log && log.write(d));

/* ---------- 启动 ---------- */
(async () => {
  const b = await call('boot'); S = b.state || {}; BASE = b.catalog; isWin = b.win; VERSION = b.version; Lsp.init(b.root); setup();
  document.documentElement.dataset.theme = S.settings.theme || 'light';
  $('#themeTgl').checked = S.settings.theme === 'dark'; $('#strictTgl').checked = !!S.settings.strict;
  $('#themeTgl').onchange = (e) => { S.settings.theme = e.target.checked ? 'dark' : 'light'; document.documentElement.dataset.theme = S.settings.theme; call('theme', S.settings.theme); applyPaper(); save(); };
  $('#strictTgl').onchange = (e) => { S.settings.strict = e.target.checked; save(); };
  $('#jumpBtn kbd').textContent = mac ? '⌘P' : 'Ctrl P'; $('#jumpBtn').onclick = () => Jump.open(); $('#tFind').onclick = () => ($('#findBar').hidden ? Find.open() : Find.close());
  $('#runBtn kbd').textContent = mac ? '⌘ ↵' : 'Ctrl ↵';
  for (const [id, k] of [['tBack', '←'], ['tFwd', '→']]) $('#' + id).title = $('#' + id).title.replace('Alt', mac ? '⌥' : 'Alt');
  initEditor().then(backdrop); [term, fit] = mkTerm($('#paneTerm'), (d) => running && call('run:write', d));
  tab('term'); go('map'); Figs.draw(); Debug.draw(); detect(); Lib.load(); Cards.load();
  addEventListener('beforeunload', () => { flushFile(); flushNote(); });
  addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase(), inCode = e.target.closest && e.target.closest('#editor,.xterm');
    if (Debug.paused() && !e.defaultPrevented && { F5: 1, F10: 1, F11: 1 }[e.key]) { e.preventDefault(); return Debug.act(e.key === 'F5' ? 'continue' : e.key === 'F10' ? 'next' : e.shiftKey ? 'stepOut' : 'stepIn'); }
    if (modOf(e) && k === 'p' && !(e.target.closest && e.target.closest('.xterm'))) { e.preventDefault(); return Jump.open(); }
    if (modOf(e) && k === 'f' && view === 'study' && !inCode) { e.preventDefault(); return Find.open(); }
  }, true);
  addEventListener('keydown', (e) => { if (e.key === 'F5' || (modOf(e) && e.key === 'Enter')) { if (view === 'study' && !e.defaultPrevented) { e.preventDefault(); run(); } } });
})();
