'use strict';
/* ---------- Python 单步调试 ---------- */
const Debug = (() => {
  const marks = new Map(); // 文件 → 断点装饰，行号随编辑移动
  let on = false, stopped = null, stack = [], frame = 0, line = null, last = new Map(), now = new Map(), opened = new Set(), watch = '', watched = null, seqNo = 0;
  const lines = (id = file && file.id) => { const d = marks.get(id); return d ? [...new Set(d.getRanges().map((r) => r.startLineNumber))].sort((a, b) => a - b) : []; };
  const isPy = () => file && file.name.endsWith('.py');
  const DECO = { isWholeLine: false, glyphMarginClassName: 'bp', glyphMarginHoverMessage: { value: '断点：调试时程序会在这一行执行之前停下' }, stickiness: 1 };
  function set(ls) {
    let d = marks.get(file.id); if (d) d.clear();
    marks.set(file.id, ed.createDecorationsCollection(ls.map((n) => ({ range: new monaco.Range(n, 1, n, 1), options: DECO }))));
    S.breaks ||= {}; if (ls.length) S.breaks[file.id] = ls; else delete S.breaks[file.id]; save(); if (on) call('debug:breaks', file.k, file.name, ls);
  }
  const toggle = (n) => { if (!isPy()) return; const l = lines(); set(l.includes(n) ? l.filter((x) => x !== n) : [...l, n]); };
  function attach() {
    ed.onMouseDown((e) => { if (e.target.type === monaco.editor.MouseTargetType.GUTTER_GLYPH_MARGIN) toggle(e.target.position.lineNumber); });
    ed.addAction({ id: 'bp', label: '切换断点', keybindings: [monaco.KeyCode.F9], run: () => toggle(ed.getPosition().lineNumber) });
    const step = (id, label, k, c) => ed.addAction({ id, label, keybindings: [k], run: () => act(c) });
    step('next', '调试：下一行', monaco.KeyCode.F10, 'next'); step('stepIn', '调试：进入函数', monaco.KeyCode.F11, 'stepIn'); step('stepOut', '调试：跳出函数', monaco.KeyMod.Shift | monaco.KeyCode.F11, 'stepOut');
    monaco.languages.registerHoverProvider('python', { async provideHover(m, p) {
      if (!stopped || !file || m !== file.model) return null; const t = m.getLineContent(p.lineNumber), w = m.getWordAtPosition(p); if (!w) return null;
      const pre = /[\w.]*$/.exec(t.slice(0, w.startColumn - 1))[0], r = await call('debug:do', 'evaluate', { expression: pre + w.word, frameId: (stack[frame] || {}).id, context: 'hover' });
      return r.success ? { contents: [{ value: '```python\n' + `${pre + w.word}: ${r.body.type || ''} = ${r.body.result}`.slice(0, 3000) + '\n```' }] } : null;
    } });
  }
  /** 换文件后重新画出它的断点 */
  function refresh() { if (!file) return; $('#dbgBtn').hidden = !isPy() || running; ed.updateOptions({ glyphMargin: isPy() }); marks.delete(file.id); if (isPy()) { const ls = ((S.breaks || {})[file.id] || []).filter((n) => n <= file.model.getLineCount()); marks.set(file.id, ed.createDecorationsCollection(ls.map((n) => ({ range: new monaco.Range(n, 1, n, 1), options: DECO })))); } showLine(); }
  const sync = () => { if (file && marks.has(file.id) && (S.breaks || {})[file.id]) { S.breaks[file.id] = lines(); } };
  function showLine() { if (line) line.clear(); const f = stack[frame]; if (stopped && f && file && f.source && f.source.path.replace(/\\/g, '/').endsWith(`${file.k}/${file.name}`)) { line = ed.createDecorationsCollection([{ range: new monaco.Range(f.line, 1, f.line, 1), options: { isWholeLine: true, className: 'dbgLine', glyphMarginClassName: 'dbgArrow' } }]); ed.revealLineInCenterIfOutsideViewport(f.line); } }
  const act = (c) => { if (!stopped) return; const t = stopped.threadId; resume(); call('debug:do', c, { threadId: t }); };
  function resume() { stopped = null; stack = []; if (line) line.clear(); draw(); }
  async function vars(ref) { const r = await call('debug:do', 'variables', { variablesReference: ref }); return r.success ? r.body.variables : []; }
  async function event({ event: e, body }) {
    if (e === 'failed') return toast('调试器没有连上，程序会停在等待状态，请先停止');
    if (e === 'continued') return resume();
    if (e !== 'stopped') return;
    const n = ++seqNo, st = await call('debug:do', 'stackTrace', { threadId: body.threadId, levels: 50 }); if (n !== seqNo || !on || !st.success) return;
    stopped = body; stack = st.body.stackFrames; frame = Math.max(0, stack.findIndex((f) => f.source && f.source.path && f.source.path.replace(/\\/g, '/').includes(`/${key()}/`)));
    const f = stack[frame], nm = f && f.source && f.source.path.replace(/\\/g, '/').split('/').pop(); if (nm && file && nm !== file.name && files.includes(nm)) await openFile(nm);
    last = now; now = new Map(); showLine(); if (botTab !== 'vars') tab('vars'); await draw(); info(body.reason === 'exception' ? '出现异常，停在出错的行' : `停在第 ${f ? f.line : '?'} 行`, '#ffc857');
  }
  async function draw() {
    const box = $('#paneVars'), n = seqNo; const b = (t, k, c) => h('button', { class: 'dbtn', disabled: !stopped, title: k, onclick: () => act(c) }, t);
    const bar = h('div', { class: 'figbar' }, b('继续', '运行到下一个断点（F5）', 'continue'), b('下一行', 'F10', 'next'), b('进入函数', 'F11', 'stepIn'), b('跳出函数', 'Shift+F11', 'stepOut'));
    if (!on) return box.replaceChildren(h('p', { class: 'empty' }, '在行号左边点一下设断点，再点“调试”。程序会停在断点处，这里列出每个变量的值，刚变化的会标成黄色。没有断点时停在第一行，可以从头单步看完整个过程。'));
    if (!stopped) return box.replaceChildren(bar, h('p', { class: 'empty' }, '程序正在运行，到断点时会停下。需要输入时在“输出”里打字。'));
    const f = stack[frame], sc = f ? await call('debug:do', 'scopes', { frameId: f.id }) : null; if (n !== seqNo) return;
    const row = (v, d, path) => {
      const id = path + '/' + v.name, was = last.get(id); now.set(id, v.value); const kids = h('div', { class: 'kids' });
      const open = async () => { kids.replaceChildren(...(await vars(v.variablesReference)).slice(0, 300).map((x) => row(x, d + 1, id))); };
      const t = h('button', { class: 'var' + (was !== undefined && was !== v.value ? ' new' : ''), disabled: !v.variablesReference, onclick: () => { if (opened.delete(id)) kids.replaceChildren(); else { opened.add(id); open(); } t.classList.toggle('open', opened.has(id)); } }, h('i', {}, v.variablesReference ? '▸' : ''), h('b', {}, v.name), h('em', {}, v.type || ''), h('code', { title: v.value }, v.value));
      t.style.paddingLeft = 8 + d * 16 + 'px'; if (v.variablesReference && opened.has(id)) { t.classList.add('open'); open(); } return h('div', {}, t, kids);
    };
    const groups = []; for (const s of (sc && sc.success ? sc.body.scopes : [])) { if (f.name === '<module>' && s.name === 'Globals' && groups.length) continue; const vs = await vars(s.variablesReference); if (n !== seqNo) return; groups.push(h('h4', {}, { Locals: f.name === '<module>' ? '变量' : `${f.name} 里的变量`, Globals: '全局变量' }[s.name] || s.name), vs.length ? h('div', {}, vs.map((v) => row(v, 0, f.name + s.name))) : h('p', { class: 'meta', style: 'padding:0 10px' }, '还没有变量')); }
    const inp = h('input', { value: watch, placeholder: '输入表达式，例如 x.shape 或 len(a)，回车求值', spellcheck: 'false', 'aria-label': '求值' }), out = h('code', {}, watched || '');
    const evalIt = async () => { watch = inp.value.trim(); if (!watch) { watched = null; out.textContent = ''; return; } const r = await call('debug:do', 'evaluate', { expression: watch, frameId: f && f.id, context: 'repl' }); watched = r.success ? r.body.result || '（没有返回值）' : String(r.message).trim().split('\n').pop(); out.textContent = watched; out.className = r.success ? '' : 'bad'; };
    const ex = stopped.reason === 'exception' ? h('p', { class: 'exc' }, `${stopped.description || ''} ${stopped.text || ''}`) : '';
    const y = box.scrollTop; box.replaceChildren(bar, ex, stack.length > 1 ? h('div', { class: 'frames' }, stack.slice(0, 12).map((x, i) => h('button', { class: i === frame ? 'on' : '', onclick: () => { frame = i; showLine(); draw(); } }, `${x.name}:${x.line}`))) : '', h('form', { class: 'watch', onsubmit: (e) => { e.preventDefault(); evalIt(); } }, inp, out), ...groups); box.scrollTop = y; if (watch) evalIt();
  }
  return {
    attach, refresh, sync, event, draw, act, toggle, paused: () => !!stopped, active: () => on,
    /** 调试启动参数：断点行号。没有断点时停在第一条语句 */
    plan() { sync(); const l = lines(); if (l.length) return l; const n = file.model.getLinesContent().findIndex((t) => /^\s*[^\s#]/.test(t) && !/^\s*("""|''')/.test(t)); return [Math.max(1, n + 1)]; },
    begin() { on = true; seqNo++; stopped = null; last = new Map(); now = new Map(); opened = new Set(); watched = null; draw(); },
    end() { if (!on) return; on = false; seqNo++; resume(); if (botTab === 'vars') tab('term'); },
  };
})();
