'use strict';
/* ---------- 资料页：教材、文献、参考网站、外部软件 ---------- */
const Lib = (() => {
  let data = null, more = false, cat = '全部', word = '', pdfjs = null, busyCover = false; const queue = [], tried = new Set();
  const HUE = ['--python', '--pytorch', '--c', '--cpp', '--rust', '--blender', '--go'];
  const cats = () => [...new Set([...(data ? data.books : []), ...(data ? data.sites : [])].map((b) => b.category))];
  const color = (c) => { const i = cats().indexOf(c); return `var(${HUE[(i < 0 ? 0 : i) % HUE.length]})`; };
  const url = (b, p = 1) => (b.kind === 'pdf' ? `doc://book/${b.id}/p/${p}` : `doc://${b.id}/`);

  /* 打开过的资料会变成一条线路，和网站教程一样有目录、进度和代码文件夹 */
  function courseOf([id, r]) {
    const u = (p) => url({ id, kind: r.kind }, p), one = [{ t: r.t, u: u(1), p: 1, d: 0 }];
    const o = r.o && r.o.length ? r.o.map((x) => ({ t: x.t, u: u(x.p), p: x.p, d: x.d })) : r.kind === 'pdf' && r.pages > 30 ? Array.from({ length: Math.ceil(r.pages / 20) }, (_, i) => ({ t: `第 ${i * 20 + 1} 到 ${Math.min(r.pages, i * 20 + 20)} 页`, u: u(i * 20 + 1), p: i * 20 + 1, d: 0 })) : one;
    return { id: 'lib-' + id, book: id, kind: r.kind, code: r.kind === 'pdf' ? 'PDF' : 'WEB', lang: r.lang || 'python', title: r.t, author: r.a || '本地资料', license: '', level: '资料', site: '', intro: '', learn: [], before: '', sections: [{ t: r.t, c: o }] };
  }
  const courses = () => Object.entries(S.books || {}).map(courseOf);
  async function read(b) {
    if (b.missing) return toast('文件不在原来的位置，可能换了文件夹或硬盘没有连接');
    if (b.kind === 'file') return call('lib:openFile', b.id);
    const old = (S.books ||= {})[b.id]; S.books[b.id] = { ...old, t: b.title, a: b.authors, lang: b.lang, kind: b.kind, cat: b.category }; setup(); save();
    const c = window.courseList().find((x) => x.book === b.id); await start(c, curOf(c), true);
  }
  /** 阅读页读出目录后，把占位的一章换成完整目录 */
  async function gotPdf({ id, pages, outline }) {
    call('reader', 'zoom', S.settings.zoom || 1); const r = (S.books || {})[id]; if (!r) return;
    const o = outline.filter((x) => x.d < 3).slice(0, 700); if (r.pages === pages && JSON.stringify(r.o) === JSON.stringify(o)) return;
    r.pages = pages; r.o = o; setup(); save(); if (!C || C.book !== id) return;
    C = window.courseList().find((x) => x.book === id); await enter(chapterAt(C, pageOf(status.url)), true); drawTitle(status);
  }
  const pageOf = (u) => +((/^doc:\/\/book\/[^/]+\/p\/(\d+)/.exec(u || '') || [])[1] || 1);
  /** 这一页属于哪一章：最后一个起始页不超过它的条目 */
  const chapterAt = (c, p) => { let k = 0; c.flat.forEach((x, i) => { if (x.p <= p && x.p >= c.flat[k].p && x.p !== c.flat[k].p) k = i; }); return k; };

  /* 封面：第一次看到时用 PDF 第一页画一张缩略图并存下来 */
  async function cover(b, img) {
    img.onerror = () => { img.onerror = null; img.removeAttribute('src'); if (!tried.has(b.id)) { tried.add(b.id); queue.push([b, img]); pump(); } };
    img.src = `__cover/${b.id}?${b.size}`;
  }
  async function pump() {
    if (busyCover) return; busyCover = true;
    try {
      if (!pdfjs) { pdfjs = await import('./vendor/pdfjs/build/pdf.min.mjs'); pdfjs.GlobalWorkerOptions.workerSrc = new URL('vendor/pdfjs/build/pdf.worker.min.mjs', location.href).href; }
      while (queue.length && view === 'lib') {
        const [b, img] = queue.shift(); let task;
        try {
          task = pdfjs.getDocument({ url: `__book/${b.id}`, disableAutoFetch: true, disableStream: true, rangeChunkSize: 262144, cMapUrl: new URL('vendor/pdfjs/cmaps/', location.href).href, cMapPacked: true, standardFontDataUrl: new URL('vendor/pdfjs/standard_fonts/', location.href).href, wasmUrl: new URL('vendor/pdfjs/wasm/', location.href).href, isEvalSupported: false });
          const pdf = await task.promise, pg = await pdf.getPage(1), v0 = pg.getViewport({ scale: 1 }), v = pg.getViewport({ scale: 300 / v0.width }), c = h('canvas', { width: 300, height: Math.min(460, Math.round(v.height)) });
          await pg.render({ canvas: c, viewport: v, background: '#fff' }).promise;
          const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.82)); await call('lib:cover', b.id, new Uint8Array(await blob.arrayBuffer())); img.src = `__cover/${b.id}?${b.size}`;
        } catch { /* 有密码或已损坏，保留文字封面 */ } finally { if (task) task.destroy(); }
      }
    } finally { busyCover = false; }
  }
  const seen = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { seen.unobserve(e.target); e.target.load(); } }), { rootMargin: '200px' });

  function card(b) {
    const r = (S.books || {})[b.id], c = r && window.courseList().find((x) => x.book === b.id), p = S.courses['lib-' + b.id], pg = r && r.pages && p ? pageOf(p.url) : 0;
    const img = b.kind === 'pdf' && !b.missing ? h('img', { alt: '' }) : null;
    const card = h('article', { class: 'book' + (b.missing ? ' gone' : ''), k: color(b.category) },
      h('button', { class: 'cov', title: `打开 ${b.title}`, onclick: () => read(b) }, h('span', {}, b.title), img, pg ? h('i', { style: `width:${(100 * pg) / r.pages}%` }) : ''),
      h('div', {}, h('h3', { title: b.title }, h('button', { onclick: () => read(b) }, b.title)), h('small', {}, [b.authors, b.year].filter(Boolean).join('，') || { pdf: 'PDF', html: '离线网页', file: '文件' }[b.kind]),
        b.note ? h('p', { title: b.note }, b.note) : '',
        h('div', { class: 'bk-a' }, pg ? h('span', { class: 'meta' }, `读到 ${pg} / ${r.pages} 页${c ? `，学完 ${count(c)[0]} 章` : ''}`) : b.missing ? h('span', { class: 'bad' }, '找不到文件') : h('span', { class: 'meta' }, b.license || ''), h('button', { title: '用系统默认程序打开', onclick: () => call('lib:openFile', b.id) }, '外部打开'), h('button', { onclick: () => call('lib:reveal', b.id) }, '所在文件夹'))));
    if (img) { card.load = () => cover(b, img); seen.observe(card); }
    return card;
  }
  function tile(t) {
    const img = h('img', { alt: '', hidden: true }); if (!t.missing) call('lib:icon', t.id).then((u) => { if (u) { img.src = u; img.hidden = false; img.nextSibling.hidden = true; } });
    return h('div', { class: 'app' }, h('button', { disabled: t.missing, title: t.path, onclick: async () => { await call('lib:launch', t.id); toast(`正在打开 ${t.name}`); } }, h('span', { class: 'ico' }, img, h('b', {}, t.name.slice(0, 1))), h('span', {}, h('strong', {}, t.name), h('small', {}, t.missing ? '找不到程序' : t.version || t.note || '点一下打开'))), t.from === 'user' ? h('button', { class: 'x', title: '从列表移除', 'aria-label': `移除 ${t.name}`, onclick: async () => { data = await call('lib:removeTool', t.id); draw(); } }, '×') : '');
  }
  async function load() { data = await call('lib:load'); return data; }
  const act = async (name, ...a) => { const r = await call(name, ...a); if (r) { data = r; draw(); } };
  function shelves() {
    const ws = word.toLowerCase().split(/\s+/).filter(Boolean), hit = (x) => (cat === '全部' || x.category === cat) && ws.every((w) => `${x.title} ${x.authors || ''} ${x.year || ''} ${x.note} ${x.category}`.toLowerCase().includes(w));
    const bs = data.books.filter(hit), ss = data.sites.filter(hit), out = [];
    for (const c of cats()) {
      const b = bs.filter((x) => x.category === c), s = ss.filter((x) => x.category === c); if (!b.length && !s.length) continue;
      out.push(h('section', { class: 'shelf', k: color(c) }, h('h2', {}, c, h('small', {}, `${b.length ? b.length + ' 份资料' : ''}${b.length && s.length ? '，' : ''}${s.length ? s.length + ' 个网站' : ''}`)), b.length ? h('div', { class: 'books' }, b.map(card)) : '', s.length ? h('div', { class: 'sites' }, s.map((x) => h('button', { title: x.url, onclick: () => site(x) }, h('b', {}, x.title), h('span', {}, x.note || new URL(x.url).host)))) : ''));
    }
    $('#shelves').replaceChildren(...(out.length ? out : [h('p', { class: 'meta' }, data.books.length || data.sites.length ? '没有匹配的资料，换个词试试。' : '还没有资料。点“添加文件夹”，选一个放教材和论文的文件夹，里面的 PDF 会全部列出来。')]));
  }
  /** 清单里的网站：加进线路图后和其他教程一样使用 */
  async function site(x) {
    let c = window.courseList().find((q) => q.site === x.url);
    if (!c) { const n = S.custom.reduce((m, q) => Math.max(m, +q.code.slice(1)), 0) + 1; S.custom.push({ id: 'my-' + x.id, code: 'X' + n, lang: x.lang || 'python', title: x.title, author: new URL(x.url).host, license: '见原站', level: '自选', site: x.url, intro: x.note, learn: [], before: '', custom: true, sections: [{ t: '收藏的页面', c: [{ t: x.title, u: x.url }] }] }); setup(); save(); c = window.courseList().find((q) => q.site === x.url); }
    start(c, curOf(c), true);
  }
  async function draw() {
    const box = $('#lib'); if (!data) { box.replaceChildren(h('div', {}, h('p', { class: 'meta' }, '正在读取'))); await load(); if (view !== 'lib') return; }
    else { const was = JSON.stringify(data); load().then(() => { if (view === 'lib' && JSON.stringify(data) !== was) draw(); }); } // 清单可能已重新生成
    if (cat !== '全部' && !cats().includes(cat)) cat = '全部';
    const n = (c) => [...data.books, ...data.sites].filter((x) => c === '全部' || x.category === c).length, side = h('nav', { class: 'cats', 'aria-label': '分类' });
    const list = () => side.replaceChildren(...['全部', ...cats()].map((c) => h('button', { class: c === cat ? 'on' : '', k: c === '全部' ? 'var(--ink)' : color(c), 'aria-pressed': String(c === cat), onclick: () => { cat = c; list(); shelves(); $('#shelves').scrollIntoView({ block: 'nearest' }); } }, h('i'), h('span', {}, c), h('small', {}, String(n(c))))));
    list(); const q = h('input', { type: 'search', class: 'search', value: word, placeholder: '搜索书名、作者、说明', spellcheck: 'false', oninput: (e) => { word = e.target.value; shelves(); } });
    box.replaceChildren(h('div', {},
      h('div', { class: 'lib-h' }, h('h1', {}, '资料'), h('div', { class: 'actions' }, h('button', { class: 'flat', onclick: () => act('lib:addRoot') }, '添加文件夹'), h('button', { class: 'flat', onclick: () => act('lib:addBooks') }, '添加文件'), h('button', { class: 'flat', onclick: async () => { await load(); draw(); toast('已重新读取'); } }, '刷新'))),
      h('section', { class: 'apps' }, (more ? data.tools : data.tools.slice(0, 9)).map(tile), data.tools.length > 9 ? h('button', { class: 'addapp', onclick: () => { more = !more; draw(); } }, more ? '收起' : `全部 ${data.tools.length} 个软件`) : '', h('button', { class: 'addapp', onclick: () => act('lib:addTool') }, '＋ 添加软件')),
      h('div', { class: 'lib-b' }, h('div', {}, q, side), h('div', { id: 'shelves' })),
      data.roots.length ? h('div', { class: 'roots' }, h('h2', {}, '资料文件夹'), data.roots.map((r) => h('div', {}, h('b', {}, r.title), h('code', {}, r.path), r.error ? h('span', { class: 'bad' }, r.error) : h('span', { class: 'meta' }, `${r.books} 份`), h('button', { class: 'flat', onclick: async () => { if (await confirmBox('移除 ' + r.title, '只是不再列出这个文件夹，里面的文件不会动。', '移除')) act('lib:removeRoot', r.path); } }, '移除')))) : ''));
    shelves(); if (queue.length) pump();
  }
  return { courses, draw, load, read, gotPdf, pageOf, chapterAt, books: () => (data ? data.books : []), tools: () => (data ? data.tools : []), sites: () => (data ? data.sites : []), site };
})();
