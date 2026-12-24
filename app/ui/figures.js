'use strict';
/* ---------- 图像页：程序画出或存下的图片 ---------- */
const Figs = (() => {
  let list = [], at = -1, real = false, runNo = 0, blend = null, menu = 0;
  const src = (f) => `__fig/${f.id}?${f.v}`;
  const label = (f) => f.name || `${f.from.replace(/\.\w+$/, '')} 图 ${f.no}`;
  const hhmm = (t) => new Date(t).toTimeString().slice(0, 5);
  async function copy(f) {
    const i = new Image(); i.src = src(f); await i.decode();
    const c = h('canvas', { width: i.naturalWidth || 800, height: i.naturalHeight || 600 }); c.getContext('2d').drawImage(i, 0, 0);
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': new Promise((r) => c.toBlob(r, 'image/png')) })]); toast('图片已复制');
  }
  const move = (d) => { if (list.length) { at = clamp(at + d, 0, list.length - 1); draw(); } };
  function draw() {
    const box = $('#paneFig'), f = list[at]; $('[data-b=fig]').textContent = list.length ? `图像 ${list.length}` : '图像';
    if (!f) { box.replaceChildren(h('p', { class: 'empty' }, 'matplotlib 的图、训练曲线，以及程序存在代码文件夹里的图片会出现在这里。用 Blender 的 bpy 写的脚本会直接交给 Blender 渲染。')); return; }
    const img = h('img', { alt: label(f), src: src(f) }), stage = h('div', { class: 'stage' + (real ? ' real' : ''), tabindex: '0', onclick: () => { real = !real; draw(); }, title: real ? '点一下适应窗口' : '点一下看原始大小',
      onkeydown: (e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); move(d); $('#paneFig .stage').focus(); } } }, img);
    const size = h('span', { class: 'meta' }); img.onload = () => { size.textContent = `${img.naturalWidth} × ${img.naturalHeight}，${hhmm(f.t)}`; }; img.onerror = () => { size.textContent = '这张图读不出来'; };
    const strip = h('div', { class: 'strip', role: 'listbox', 'aria-label': '历史图片' }, list.map((x, i) => h('button', { class: i === at ? 'on' : '', role: 'option', 'aria-selected': String(i === at), title: `${label(x)}，${hhmm(x.t)}`, onclick: () => { at = i; draw(); } }, h('img', { src: src(x), alt: '', loading: 'lazy' }))));
    box.replaceChildren(h('div', { class: 'figbar' }, h('b', {}, label(f)), size, h('span', { class: 'grow' }),
      blend && f.run === blend.id ? h('button', { class: 'dbtn hot', onclick: async () => toast(`已存为 ${await call('fig:blend', blend.id, blend.key, blend.from)}，正在打开 Blender`) }, '在 Blender 里打开') : '',
      h('button', { class: 'dbtn', onclick: () => copy(f) }, '复制'), h('button', { class: 'dbtn', onclick: async () => { if (await call('fig:save', f.id, label(f).replace(/\.\w+$/, ''))) toast('已保存'); } }, '另存为'),
      h('button', { class: 'dbtn', onclick: () => call('fig:open', f.id) }, '看大图'), h('button', { class: 'dbtn', onclick: () => { list = []; at = -1; draw(); } }, '清空')), stage, list.length > 1 ? strip : '');
    const on = $('.strip .on', box); if (on) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function add(d) {
    let i = list.findIndex((x) => x.id === d.id);
    if (i >= 0 && list[i].run === d.run) list[i].v = d.v; // 同一张图被刷新，例如训练曲线
    else {
      if (i >= 0) list.splice(i, 1);
      if (d.run !== runNo) { runNo = d.run; menu = 0; }
      list.push({ ...d, t: Date.now(), no: ++menu }); if (list.length > 60) list.shift(); i = list.length - 1;
      if (botTab === 'term') tab('fig');
    }
    at = i; clearTimeout(add.t); add.t = setTimeout(draw, 30);
  }
  return { add, draw, blend: (b) => { blend = b; draw(); } };
})();
