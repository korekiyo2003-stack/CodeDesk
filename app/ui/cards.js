'use strict';
/* ---------- 复习卡片：正反面由自己写，什么时候再看由 FSRS 决定 ---------- */
const Cards = (() => {
  let list = null, sched = null, word = '', now = null; // now：正在进行的一轮复习
  const DAY = 864e5, dates = (c) => ({ ...c, dueAt: new Date(c.dueAt), lastReviewAt: c.lastReviewAt && new Date(c.lastReviewAt) });
  const lateToday = () => { const d = new Date(); d.setHours(23, 59, 59, 999); return +d; };
  // 间隔在一天以上的卡片，当天任何时候都可以复习；几分钟后再看的卡片要等到时间
  const due = (x, t = Date.now()) => x.c.scheduleStatus === 'new' || +new Date(x.c.dueAt) <= (x.c.scheduledDays >= 1 ? lateToday() : t);
  const dues = () => (list || []).filter((x) => due(x));
  const keep = () => { badge(); return call('cards:save', list); };
  function badge() { const n = dues().length; $('#cardsBtn b').textContent = n > 99 ? '99+' : n || ''; $('#cardsBtn').title = n ? `有 ${n} 张卡片该复习了` : '今天没有要复习的卡片'; }
  async function load() { list = await call('cards:load'); sched = await FSRS.DefaultScheduler({ desiredRetention: 0.9, enableFuzz: true, maximumInterval: 365 }); badge(); setInterval(() => { if (!document.hidden) badge(); }, 60e3); }
  const away = (ms) => (ms < 36e5 ? `${Math.max(1, Math.round(ms / 6e4))} 分钟` : ms < DAY * 0.96 ? `${Math.round(ms / 36e5)} 小时` : ms < 60 * DAY ? `${Math.round(ms / DAY)} 天` : `${Math.round(ms / DAY / 30.4)} 个月`);

  /* 卡片正文：``` 包代码，` 包行内代码，** 加粗，{{ }} 挖空 */
  const HOLE = /\{\{([\s\S]+?)\}\}/g;
  function inline(t, shown) {
    return t.split(/(\{\{[\s\S]+?\}\}|`[^`\n]+`|\*\*[^*\n]+\*\*)/).filter(Boolean).map((s) => {
      if (/^\{\{/.test(s)) return shown ? h('mark', {}, s.slice(2, -2)) : h('mark', { class: 'hole', 'aria-label': '挖空' }, '\u2003?\u2003');
      if (s.length > 2 && s[0] === '`') return h('code', {}, s.slice(1, -1)); if (/^\*\*[^*]+\*\*$/.test(s)) return h('strong', {}, s.slice(2, -2)); return s;
    });
  }
  function body(text, shown) {
    const out = [], parts = text.split(/```([\w+#]*)[ \t]*\n([\s\S]*?)\n?```/);
    for (let i = 0; i < parts.length; i += 3) {
      if (parts[i].trim()) out.push(h('div', { class: 'txt' }, inline(parts[i].trim(), shown)));
      if (parts[i + 2] == null) continue;
      const lang = { py: 'python', pytorch: 'python', rs: 'rust', 'c++': 'cpp' }[parts[i + 1]] || parts[i + 1] || 'plaintext', code = parts[i + 2].replace(HOLE, (_m, a) => (shown ? a : '▢'.repeat(Math.min(8, Math.max(3, a.length))))), pre = h('pre', {}, code);
      // colorize 的结果由 Monaco 生成，其中的代码文字已转义
      monacoReady.then(() => monaco.editor.colorize(code, lang, {})).then((x) => { pre.innerHTML = x; }).catch(() => {}); out.push(pre);
    }
    return out;
  }
  const first = (x) => (x.front.replace(/```[\w+#]*|\*\*|`/g, ' ').replace(HOLE, '▢').trim().split('\n').find((l) => l.trim()) || '（空）').slice(0, 120);

  /** 新建或修改一张卡片 */
  async function edit(card, title = '新的复习卡片') {
    const v = await ask((end) => {
      const box = (label, val, rows, hint) => { const t = h('textarea', { rows: String(rows), spellcheck: 'false', placeholder: hint }); t.value = val; return [h('label', {}, h('span', {}, label), t), t]; };
      const [la, a] = box('正面：要考自己的问题', card.front, 5, '一张卡片只问一件事。例如：为什么 v[i] 会 panic，而 v.get(i) 不会？'), [lb, b] = box('背面：答案', card.back, 6, '正面用了挖空时可以留空');
      const say = h('p', { class: 'bad', role: 'alert' }), hole = h('button', { type: 'button', class: 'flat', title: '先在正面选中要遮住的文字', onclick: () => { const [s, e] = [a.selectionStart, a.selectionEnd]; if (s === e) { say.textContent = '先在正面选中要遮住的文字'; return a.focus(); } a.setRangeText(`{{${a.value.slice(s, e)}}}`, s, e, 'end'); say.textContent = ''; a.focus(); } }, '挖空');
      const done = (e) => { e.preventDefault(); if (!a.value.trim()) { say.textContent = '正面还是空的'; return a.focus(); } if (!b.value.trim() && !a.value.match(HOLE)) { say.textContent = '写上答案，或者在正面挖空'; return b.focus(); } end({ front: a.value.trim(), back: b.value.trim() }); };
      setTimeout(() => (card.front && !card.back && !card.id ? (a.focus(), a.setSelectionRange(0, 0)) : (card.front ? b : a).focus()));
      return h('form', { onsubmit: done, onkeydown: (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) done(e); } }, h('h2', {}, title), la, lb, h('p', { class: 'meta' }, '代码用 ``` 包起来会着色，挖空的地方复习时会遮住。'), say, h('div', { class: 'row' }, hole, h('div', { class: 'grow' }), h('button', { type: 'button', class: 'flat', onclick: () => end(null) }, '取消'), h('button', { class: 'flat' }, '保存')));
    }, 'cardDlg');
    if (!v) return null;
    if (card.id) Object.assign(card, v); else { const c = sched.newCard({ now: new Date() }); card = { id: c.cardId, ...v, src: card.src || null, at: Date.now(), c, log: [] }; list.push(card); }
    await keep(); if (view === 'cards' && !now) draw(); return card;
  }
  const here = (url) => (C ? { c: C.id, t: C.title, x: C.flat[cur].t, lang: C.lang, u: url || C.flat[cur].u } : null);
  /** 阅读器里选中的文字作为答案，问题留给自己写。自己提问比照抄更容易记住 */
  const fromReader = async (q) => { if (await edit({ front: '', back: q.text, src: here(q.url) })) toast('已放进复习卡片'); };
  /** 编辑器里选中的代码放在正面，用来挖空 */
  const fromEditor = async () => { const s = ed.getSelection(), m = ed.getModel(); if (!m) return; const t = (s.isEmpty() ? m.getLineContent(s.startLineNumber) : m.getValueInRange(s)).replace(/\s+$/, ''); if (!t.trim()) return toast('先选中一段代码'); if (await edit({ front: '```' + (EXT[file.name.split('.').pop()] || '') + '\n' + t + '\n```', back: '', src: here() })) toast('已放进复习卡片'); };

  /** 回到做这张卡片时读的那一页 */
  async function origin(x) {
    const c = x.src && courses.find((y) => y.id === x.src.c); if (!c) return toast('这套教程已经从线路图移除');
    const u = x.src.u, pdf = /^doc:\/\/book\/[^/]+\/p\//.test(u); let i = pdf ? Lib.chapterAt(c, Lib.pageOf(u)) : c.flat.findIndex((y) => norm(y.u) === norm(u)); if (i < 0) i = Math.max(0, c.flat.findIndex((y) => y.t === x.src.x));
    await start(c, i); if (pdf || norm(c.flat[i].u) !== norm(u)) call('reader', 'load', u, 0);
  }

  /* 复习 */
  function begin() { const l = dues(); if (!l.length) return; l.sort((a, b) => +new Date(a.c.dueAt) - +new Date(b.c.dueAt)); now = { queue: l, shown: false, done: 0, undo: [] }; draw(); }
  function next() {
    const t = Date.now(); now.shown = false; now.queue = now.queue.filter((x) => list.includes(x));
    // 几分钟后还要再看的卡片回到队尾，剩下的都没到时间时提前看，不用干等
    if (now.queue.length > 1) { const i = now.queue.findIndex((x) => due(x, t)); if (i > 0) now.queue.unshift(...now.queue.splice(i, 1)); }
    if (!now.queue.length) { const n = now.done; now = null; toast(`这一轮复习了 ${n} 次`); } draw();
  }
  async function grade(g) {
    if (!now || !now.shown || now.busy) return; now.busy = true; const x = now.queue[0], t = new Date(), old = { c: x.c, n: x.log.length };
    const r = sched.review({ card: dates(x.c), grade: g, now: t }); x.c = JSON.parse(JSON.stringify(r.card)); x.log.push([+t, g, Math.round(r.card.scheduledDays * 100) / 100]);
    now.undo.push({ x, ...old }); now.done++; now.queue.shift(); if (x.c.scheduledDays < 1 && +r.card.dueAt - t < 36e5) now.queue.push(x);
    keep(); const el = $('#cards .ticket'); if (el && !matchMedia('(prefers-reduced-motion:reduce)').matches) { el.classList.add(g === 1 ? 'again' : 'gone'); await new Promise((res) => setTimeout(res, 260)); }
    if (now) { now.busy = false; next(); }
  }
  function undo() { const u = now && now.undo.pop(); if (!u) return; u.x.c = u.c; u.x.log.length = u.n; now.done--; now.queue = [u.x, ...now.queue.filter((x) => x !== u.x)]; now.shown = false; keep(); draw(); }
  const reveal = () => { if (now && !now.shown) { now.shown = true; draw(); } };
  function key(e) {
    if (view !== 'cards' || !now || $('#dlg').open || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (now.shown) grade(3); else reveal(); } else if (now.shown && /^[1-4]$/.test(e.key)) { e.preventDefault(); grade(+e.key); } else if (e.key.toLowerCase() === 'z') undo(); else if (e.key === 'Escape') { now = null; draw(); }
  }
  addEventListener('keydown', key);

  function session() {
    const x = now.queue[0], t = new Date(), src = x.src, left = now.queue.length; let marks = null;
    if (now.shown) { const p = {}; for (const r of sched.preview({ card: dates(x.c), now: t })) p[r.grade] = away(+r.card.dueAt - t); marks = h('div', { class: 'punch' }, [[1, '忘了'], [2, '费劲'], [3, '记得'], [4, '很熟']].map(([g, n]) => h('button', { class: 'g' + g, onclick: () => grade(g) }, h('kbd', {}, String(g)), h('b', {}, n), h('small', {}, p[g] + '后')))); }
    return h('div', { class: 'review' },
      h('div', { class: 'lib-h' }, h('h1', {}, `还剩 ${left} 张`), h('div', { class: 'actions' }, now.undo.length ? h('button', { class: 'flat', onclick: undo }, '撤销上一张') : '', h('button', { class: 'flat', onclick: () => edit(x, '修改卡片').then((r) => r && draw()) }, '修改'), h('button', { class: 'flat', onclick: () => { now = null; draw(); } }, '结束'))),
      h('article', { class: 'ticket', k: src ? K(src.lang) : 'var(--ink)' },
        h('header', {}, h('i'), h('b', {}, src ? src.t : '自己写的卡片'), src ? h('button', { onclick: () => { now = null; origin(x); }, title: '打开做这张卡片时读的那一页' }, src.x) : ''),
        h('section', { class: 'front' }, body(x.front, now.shown)),
        now.shown ? (x.back ? h('section', { class: 'back' }, body(x.back, true)) : '') : h('button', { class: 'open', onclick: reveal }, '显示答案', h('kbd', {}, '空格'))),
      marks || h('p', { class: 'meta tip' }, '先自己想出答案，再翻开。'));
  }
  function draw() {
    const box = $('#cards'); if (!list) return; badge(); if (now) { box.replaceChildren(h('div', {}, session())); $('#cards .punch .g3, #cards .open')?.focus({ preventScroll: true }); return; }
    const n = dues().length, t0 = new Date(); t0.setHours(0, 0, 0, 0); const log = list.flatMap((x) => x.log.filter((l, i) => i > 0 && l[0] > Date.now() - 30 * DAY)), done = list.reduce((a, x) => a + x.log.filter((l) => l[0] >= +t0).length, 0);
    const days = Array.from({ length: 14 }, (_, i) => list.filter((x) => { const d = +new Date(x.c.dueAt); return i ? d >= +t0 + i * DAY && d < +t0 + (i + 1) * DAY && !due(x) : due(x) || d < +t0 + DAY; }).length), max = Math.max(...days, 1), rows = h('div', { class: 'cardrows' });
    const show = () => { const ws = word.toLowerCase().split(/\s+/).filter(Boolean), r = list.filter((x) => { const s = `${x.front}\n${x.back}\n${x.src ? x.src.t + x.src.x : ''}`.toLowerCase(); return ws.every((w) => s.includes(w)); }).sort((a, b) => +new Date(a.c.dueAt) - +new Date(b.c.dueAt));
      rows.replaceChildren(...(r.length ? r.slice(0, 300).map((x) => h('div', { k: x.src ? K(x.src.lang) : 'var(--dim)' }, h('i'), h('button', { class: 'name', title: '修改', onclick: () => edit(x, '修改卡片') }, h('b', {}, first(x)), h('span', {}, x.src ? `${x.src.t}，${x.src.x}` : '自己写的')), h('time', {}, due(x) ? '现在' : away(+new Date(x.c.dueAt) - Date.now()) + '后'), x.src ? h('button', { class: 'flat', onclick: () => origin(x) }, '原文') : h('span'), h('button', { class: 'flat', onclick: async () => { if (await confirmBox('删除这张卡片', first(x), '删除')) { list.splice(list.indexOf(x), 1); await keep(); draw(); } } }, '删除'))) : [h('p', { class: 'meta' }, '没有找到')]), r.length > 300 ? h('p', { class: 'meta' }, `只显示前 300 张，共 ${r.length} 张`) : ''); };
    box.replaceChildren(h('div', {},
      h('div', { class: 'lib-h' }, h('h1', {}, '复习'), h('div', { class: 'actions' }, list.length ? h('button', { class: 'flat', title: '存成文本，在 Anki 里选“文件 → 导入”', onclick: async () => { const f = await call('cards:export'); if (f) toast('已导出 ' + f); } }, '导出到 Anki') : '', h('button', { class: 'flat', onclick: () => edit({ front: '', back: '' }) }, '新建卡片'))),
      !list.length ? h('div', { class: 'none' }, h('p', {}, '还没有卡片。读到值得记住的地方，选中文字，右键点“做成复习卡片”，再写一个问题来考自己。编辑器里选中代码也可以。'), h('p', {}, '到该看的时候这里会亮起数字。每次按记得的程度选一档，下次出现的时间由此决定，快忘记时才会再出现。'))
        : [h('div', { class: 'stats' }, [['现在要复习', `${n} 张`], ['今天已复习', `${done} 次`], ['全部卡片', `${list.length} 张`], ['最近 30 天记得的比例', log.length ? `${Math.round((100 * log.filter((l) => l[1] > 1).length) / log.length)}%` : '还没有数据']].map(([a, b]) => h('div', {}, h('small', {}, a), h('b', {}, b)))),
          h('div', { class: 'duebar' }, h('button', { class: 'go', disabled: !n, onclick: begin }, n ? '开始复习' : '今天没有要复习的'), h('div', { class: 'fore', role: 'img', 'aria-label': '接下来 14 天每天要复习的张数：' + days.join('、') }, days.map((d, i) => { const w = new Date(+t0 + i * DAY + 432e5), b = h('i', { class: d ? '' : 'zero' }); b.style.height = `${(d / max) * 46}px`; return h('div', { title: `${w.getMonth() + 1} 月 ${w.getDate()} 日，${d} 张` }, h('em', {}, d ? String(d) : ''), b, h('span', {}, i ? `${w.getDate()}` : '今天')); }))),
          h('input', { type: 'search', class: 'search', value: word, placeholder: '搜索卡片', spellcheck: 'false', oninput: (e) => { word = e.target.value; show(); } }), rows]));
    if (list.length) show();
  }
  return { load, draw, edit, fromReader, fromEditor, begin, count: () => dues().length, all: () => list };
})();
