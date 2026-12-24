'use strict';
/* ---------- 快速跳转、学习记录、页内查找 ---------- */
const Jump = (() => {
  let box = null;
  const commands = () => {
    const inStudy = view === 'study', c = [];
    const add = (t, f, tip = '') => c.push({ g: '操作', t, s: tip, f });
    if (inStudy) { add('运行', () => run(), mac ? '⌘↵' : 'Ctrl+Enter'); if (Debug.can()) add('调试', () => debugRun()); add('在这一页里查找', () => Find.open(), mac ? '⌘F' : 'Ctrl+F'); add('新建文件', newFile); add('把选中的代码做成复习卡片', () => Cards.fromEditor()); add('格式化代码', () => ed.getAction('editor.action.formatDocument')?.run()); add('标记学完', () => $('#doneCh').click()); for (const [k, n] of [['term', '输出'], ['fig', '图像'], ['vars', '变量'], ['test', '测试用例'], ['prob', '问题'], ['note', '笔记'], ['shell', '命令行']]) add('打开' + n, () => tab(k)); add('切换阅读底色', () => $('#tPaper').click()); }
    add('回到线路图', () => go('map')); add('资料', () => go('lib')); add('复习卡片', () => go('cards')); add('学习记录和笔记', () => go('log')); add('环境', () => go('env')); add('切换昼夜', () => $('#themeTgl').click());
    return c;
  };
  function all() {
    const out = commands();
    if (view === 'study') files.forEach((f) => out.push({ g: '文件', t: f, s: '当前章节', f: () => openFile(f).then(() => ed.focus()) }));
    for (const b of Lib.books()) out.push({ g: '资料', t: b.title, s: [b.authors, b.category].filter(Boolean).join('，'), f: () => Lib.read(b) });
    for (const x of Lib.sites()) out.push({ g: '网站', t: x.title, s: x.category, f: () => Lib.site(x) });
    for (const x of Lib.tools()) if (!x.missing) out.push({ g: '软件', t: '打开 ' + x.name, s: x.version, f: () => call('lib:launch', x.id) });
    for (const c of courses) { out.push({ g: '线路', t: c.title, s: c.author, k: K(c.lang), f: () => start(c, curOf(c), true) }); c.flat.forEach((x, i) => out.push({ g: '章节', t: x.t, s: c.title, k: K(c.lang), f: () => start(c, i), low: 1 })); }
    return out;
  }
  function rank(items, q) {
    const ws = q.toLowerCase().split(/\s+/).filter(Boolean); const r = [];
    items.forEach((x, n) => { const t = x.t.toLowerCase(), all = `${t} ${(x.s || '').toLowerCase()}`; let s = x.low ? 0 : 2; for (const w of ws) { const i = t.indexOf(w); if (i === 0) s += 6; else if (i > 0) s += /[\s、，._\-（(]/.test(t[i - 1]) ? 5 : 3; else if (all.includes(w)) s += 1; else return; } r.push([s - t.length / 200, n, x]); });
    return r.sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, 60).map((x) => x[2]);
  }
  async function open() {
    if (box || $('#dlg').open) return; box = true; const list = h('div', { class: 'pal', role: 'listbox' }), items = all(); let hits = [], at = 0;
    const pick = await ask((end) => {
      const mark = () => [...list.children].forEach((e, i) => { e.classList.toggle('on', i === at); if (i === at) e.scrollIntoView({ block: 'nearest' }); });
      const show = (q) => { hits = q.trim() ? rank(items, q) : items.filter((x) => !x.low).slice(0, 40); at = 0; list.replaceChildren(...hits.map((x, i) => h('button', { k: x.k || 'var(--dim)', tabindex: '-1', role: 'option', onclick: () => end(x), onpointermove: (e) => { if ((e.movementX || e.movementY) && at !== i) { at = i; mark(); } } }, h('i', {}, x.g), h('b', {}, x.t), h('span', {}, x.s || '')))); if (!hits.length) list.append(h('p', { class: 'meta' }, '没有找到')); mark(); };
      const i = h('input', { placeholder: '章节、文件、资料、软件或操作', spellcheck: 'false', autocomplete: 'off', 'aria-label': '快速跳转', oninput: (e) => show(e.target.value), onkeydown: (e) => { const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (d) { e.preventDefault(); at = (at + d + hits.length) % (hits.length || 1); mark(); } else if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (hits[at]) end(hits[at]); } } });
      show(''); setTimeout(() => i.focus()); return h('div', { class: 'palbox' }, i, list);
    }, 'wide');
    box = null; if (pick) pick.f();
  }
  return { open, rank };
})();

const Find = (() => {
  let t = '';
  const go2 = (back) => { const v = $('#findIn').value; if (!v) { $('#findN').textContent = ''; call('reader', 'find', ''); t = ''; return; } t = v; call('reader', 'find', v, back); };
  function open() { if (view !== 'study') return; $('#findBar').hidden = false; $('#findIn').focus(); $('#findIn').select(); if ($('#findIn').value) { t = ''; go2(); } }
  function close() { $('#findBar').hidden = true; call('reader', 'find', ''); t = ''; }
  $('#findBar').onsubmit = (e) => { e.preventDefault(); go2(false); };
  let d; $('#findIn').oninput = () => { clearTimeout(d); d = setTimeout(() => go2(false), 180); };
  $('#findIn').onkeydown = (e) => { if (e.key === 'Escape') { close(); call('reader', 'focus'); } else if (e.key === 'Enter' && e.shiftKey) { e.preventDefault(); go2(true); } };
  $('#findPrev').onclick = () => go2(true); $('#findNext').onclick = () => go2(false); $('#findX').onclick = close;
  desk.on('reader:found', (r) => { $('#findN').textContent = t ? (r.n ? `${r.at} / ${r.n}` : '没有找到') : ''; });
  return { open, close };
})();

const Log = (() => {
  const day = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const today = () => ((S.log ||= {})[day()] ||= { m: 0, r: 0 });
  let act = Date.now(); const touch = () => { act = Date.now(); };
  for (const e of ['keydown', 'pointerdown', 'wheel']) addEventListener(e, touch, { passive: true, capture: true });
  // 学习台在前台、且两分半内有操作或翻页，才算学习时间
  setInterval(() => { if (S && view === 'study' && !document.hidden && Date.now() - act < 150e3) { today().m += 0.5; save(); } }, 30e3);
  const ran = () => { today().r++; save(); };
  const where = () => { const m = new Map(); for (const c of courses) c.flat.forEach((x, i) => { const k = `${c.id}/${slug(x.u)}`; if (!m.has(k)) m.set(k, [c, i]); }); return m; };
  const dur = (m) => (m >= 60 ? `${Math.floor(m / 60)} 小时 ${Math.round(m % 60)} 分` : `${Math.round(m)} 分钟`);
  async function draw() {
    const L = S.log || {}, d0 = new Date(); d0.setHours(12, 0, 0, 0); const dow = (d0.getDay() + 6) % 7, back = (n) => { const d = new Date(d0); d.setDate(d.getDate() - n); return d; };
    const sum = (n) => Array.from({ length: n }, (_, i) => (L[day(back(i))] || {}).m || 0).reduce((a, b) => a + b, 0);
    let streak = 0; for (let i = (L[day()] || {}).m ? 0 : 1; (L[day(back(i))] || {}).m; i++) streak++;
    const done = courses.reduce((a, c) => a + count(c)[0], 0), W = 53, cells = [];
    for (let i = (W - 1) * 7 + dow; i >= 0; i--) { const d = back(i), x = L[day(d)] || { m: 0, r: 0 }, lv = !x.m && !x.r ? 0 : x.m < 15 ? 1 : x.m < 45 ? 2 : x.m < 90 ? 3 : 4; cells.push(h('i', { class: 'l' + lv, title: `${d.getMonth() + 1} 月 ${d.getDate()} 日，${lv ? `${dur(x.m)}，运行 ${x.r} 次` : '没有记录'}` })); }
    const notes = await call('notes:all'), at = where(), list = h('div', { class: 'notes' }), q = h('input', { type: 'search', class: 'search', placeholder: '搜索全部笔记', oninput: () => show() });
    const show = () => { const ws = q.value.toLowerCase().split(/\s+/).filter(Boolean), r = notes.filter((n) => ws.every((w) => n.text.toLowerCase().includes(w))); list.replaceChildren(...(r.length ? r.slice(0, 200).map((n) => { const p = at.get(n.key), c = p && p[0]; return h('article', { k: c ? K(c.lang) : 'var(--dim)' }, h('h3', {}, p ? h('button', { onclick: async () => { await start(c, p[1]); tab('note'); } }, c.flat[p[1]].t) : n.key), h('small', {}, `${c ? c.title + '，' : ''}${new Date(n.t).toLocaleDateString('zh-CN')}`), h('pre', {}, n.text.trim().slice(0, 1200))); }) : [h('p', { class: 'meta' }, notes.length ? '没有匹配的笔记。' : '还没有笔记。学习时在下方“笔记”里写，或在教程里选中文字，右键点“摘录到笔记”。')])); };
    if (view !== 'log') return;
    $('#log').replaceChildren(h('div', {}, h('h1', {}, '学习记录'), h('div', { class: 'stats' }, [['今天', dur(sum(1))], ['最近七天', dur(sum(7))], ['连续学习', `${streak} 天`], ['学完章节', `${done} 章`]].map(([a, b]) => h('div', {}, h('small', {}, a), h('b', {}, b)))), h('div', { class: 'heat', role: 'img', 'aria-label': '过去一年每天的学习时间' }, cells), h('div', { class: 'lib-h' }, h('h2', {}, '全部笔记'), q), list)); show();
    $('#log .heat').scrollLeft = 1e5;
  }
  return { draw, touch, ran };
})();
