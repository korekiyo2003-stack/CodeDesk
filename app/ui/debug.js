'use strict';
/* ---------- 单步调试：Python 用 debugpy，C、C++、Rust 用 CodeLLDB ---------- */
const Debug = (() => {
  const marks = new Map(); // 文件 → 断点装饰，行号随编辑移动
  let on = false, stopped = null, stack = [], frame = 0, line = null, last = new Map(), now = new Map(), opened = new Set(), watch = '', watched = null, seqNo = 0, skips = 0, pausing = false;
  const lines = (id = file && file.id) => { const d = marks.get(id); return d ? [...new Set(d.getRanges().map((r) => r.startLineNumber))].sort((a, b) => a - b) : []; };
  const ext = () => (file ? file.name.split('.').pop() : ''), can = () => ['py', 'c', 'cpp', 'rs'].includes(ext()), canBreak = () => can() || ['h', 'hpp'].includes(ext());
  const native = () => can() && ext() !== 'py';
  const inHere = (f) => f && f.source && f.source.path && f.source.path.replace(/\\/g, '/').includes(`/${key()}/`);
  const DECO = { isWholeLine: false, glyphMarginClassName: 'bp', glyphMarginHoverMessage: { value: '断点：调试时程序会在这一行执行之前停下' }, stickiness: 1 };
  function set(ls) {
    let d = marks.get(file.id); if (d) d.clear();
    marks.set(file.id, ed.createDecorationsCollection(ls.map((n) => ({ range: new monaco.Range(n, 1, n, 1), options: DECO }))));
    S.breaks ||= {}; if (ls.length) S.breaks[file.id] = ls; else delete S.breaks[file.id]; save(); if (on) call('debug:breaks', file.k, file.name, ls);
  }
  const toggle = (n) => { if (!canBreak()) return; const l = lines(); set(l.includes(n) ? l.filter((x) => x !== n) : [...l, n]); };
  function attach() {
    ed.onMouseDown((e) => { if (e.target.type === monaco.editor.MouseTargetType.GUTTER_GLYPH_MARGIN) toggle(e.target.position.lineNumber); });
    ed.addAction({ id: 'bp', label: '切换断点', keybindings: [monaco.KeyCode.F9], run: () => toggle(ed.getPosition().lineNumber) });
    const step = (id, label, k, c) => ed.addAction({ id, label, keybindings: [k], run: () => act(c) });
    step('next', '调试：下一行', monaco.KeyCode.F10, 'next'); step('stepIn', '调试：进入函数', monaco.KeyCode.F11, 'stepIn'); step('stepOut', '调试：跳出函数', monaco.KeyMod.Shift | monaco.KeyCode.F11, 'stepOut');
    monaco.languages.registerHoverProvider(['python', 'c', 'cpp', 'rust'], { async provideHover(m, p) {
      if (!stopped || !file || m !== file.model) return null; const t = m.getLineContent(p.lineNumber), w = m.getWordAtPosition(p); if (!w) return null;
      const pre = (native() ? /(?:\w+(?:\.|->))*$/ : /[\w.]*$/).exec(t.slice(0, w.startColumn - 1))[0], r = await call('debug:do', 'evaluate', { expression: pre + w.word, frameId: (stack[frame] || {}).id, context: 'hover' });
      return r.success ? { contents: [{ value: '```' + (native() ? 'cpp' : 'python') + '\n' + `${pre + w.word}: ${short(r.body.type)} = ${r.body.result}`.slice(0, 3000) + '\n```' }] } : null;
    } });
  }
  /** 换文件后重新画出它的断点 */
  function refresh() { if (!file) return; $('#dbgBtn').hidden = !can() || running; ed.updateOptions({ glyphMargin: canBreak() }); marks.delete(file.id); if (canBreak()) { const ls = ((S.breaks || {})[file.id] || []).filter((n) => n <= file.model.getLineCount()); marks.set(file.id, ed.createDecorationsCollection(ls.map((n) => ({ range: new monaco.Range(n, 1, n, 1), options: DECO })))); } showLine(); }
  const sync = () => { if (file && marks.has(file.id) && (S.breaks || {})[file.id]) { S.breaks[file.id] = lines(); } };
  function showLine() { if (line) line.clear(); const f = stack[frame]; if (stopped && f && file && f.source && f.source.path && f.source.path.replace(/\\/g, '/').endsWith(`${file.k}/${file.name}`)) { line = ed.createDecorationsCollection([{ range: new monaco.Range(f.line, 1, f.line, 1), options: { isWholeLine: true, className: 'dbgLine', glyphMarginClassName: 'dbgArrow' } }]); ed.revealLineInCenterIfOutsideViewport(f.line); } }
  const act = (c) => { if (!stopped) return; const t = stopped.threadId; resume(); call('debug:do', c, { threadId: t }); };
  function resume() { seqNo++; stopped = null; stack = []; if (line) line.clear(); draw(); }
  async function vars(ref) { const r = await call('debug:do', 'variables', { variablesReference: ref }); return r.success ? r.body.variables.filter((v) => v.name !== '[raw]') : []; }
  /** 去掉类型里标准库的内部写法，只留平时会写的部分 */
  const RUST = { 'unsigned long long': 'usize/u64', 'unsigned long': 'usize/u64', 'long long': 'isize/i64', long: 'isize/i64', 'unsigned int': 'u32', int: 'i32', 'unsigned short': 'u16', short: 'i16', 'unsigned char': 'u8', 'signed char': 'i8', char: 'i8', double: 'f64', float: 'f32', char32_t: 'char' };
  const short = (t = '') => (ext() === 'rs' ? t.replace(/\b(unsigned (long long|long|int|short|char)|long long|signed char|long|int|short|char32_t|char|double|float)\b/g, (x) => RUST[x]) : t).replace(/, (alloc::alloc::Global|std::hash::random::RandomState|std::default_delete<[^<>]*(<[^<>]*>)?[^<>]*>|std::allocator<[^<>]*>)(?=\s*[,>])/g, '').replace(/\b(alloc|core|std)::(\w+::)+(?=[A-Z])/g, '').replace(/std::(__cxx11::)?basic_string<char>/g, 'std::string').replace(/ >/g, '>');
  /** 暂停正在跑的程序，用来看死循环卡在哪里 */
  async function pause() { pausing = true; const r = await call('debug:do', 'threads', {}); if (r.success && r.body.threads.length) call('debug:do', 'pause', { threadId: r.body.threads[0].id }); }
  async function evaluate(expression) {
    const o = { expression, frameId: (stack[frame] || {}).id, context: native() ? 'watch' : 'repl' }; let r = await call('debug:do', 'evaluate', o); if (r.success || !native()) return r;
    if (ext() !== 'rs') { const n = await call('debug:do', 'evaluate', { ...o, expression: '/nat ' + expression }); if (n.success) return n; r = n; }
    const m = /error: (?:<[^>]*>:\d+:\d+: )?(.*)/.exec(r.message || '');
    return { success: false, message: ext() === 'rs' ? '读不出来。Rust 里可以看变量、成员和下标，例如 v[0]，不能调用函数' : /look up symbols/.test(r.message) ? '这个函数没有编进程序里，不能在这里调用' : m ? m[1] : r.message };
  }
  const fname = (f) => (native() ? f.name.replace(/\(.*$/, '').replace(/^main::/, '') : f.name);
  async function event({ event: e, body }) {
    if (e === 'waiting') { info('等 macOS 允许调试', '#ffc857'); return toast('正在等 macOS 允许调试。看看有没有要求输入密码的系统窗口，可能被别的窗口挡住了'); }
    if (e === 'continued') return resume();
    if (e !== 'stopped') return;
    const n = ++seqNo, st = await call('debug:do', 'stackTrace', { threadId: body.threadId, levels: 50 }); if (n !== seqNo || !on || !st.success) return;
    let all = st.body.stackFrames, mine = all.filter(inHere);
    // Windows 暂停时停在系统插进来的线程里，自己的代码在别的线程，要找出来
    if (native() && pausing && !mine.length) {
      const r = await call('debug:do', 'threads', {});
      for (const t of r.success ? r.body.threads : []) {
        const o = await call('debug:do', 'stackTrace', { threadId: t.id, levels: 50 }); if (n !== seqNo || !on) return;
        if (o.success && o.body.stackFrames.some(inHere)) { all = o.body.stackFrames; mine = all.filter(inHere); body.threadId = t.id; break; }
      }
    }
    // 单步走进了标准库就自动走出来，只停在自己写的代码里
    const thrown = native() && all.slice(0, 4).some((f) => /rust_panic|rust_start_panic|__cxa_throw|_CxxThrow/.test(f.name));
    if (native() && body.reason !== 'exception' && !thrown && !inHere(all[0]) && skips++ < 40) return call('debug:do', mine.length ? 'stepOut' : 'continue', { threadId: body.threadId });
    skips = 0; const asked = pausing && !body.hint; pausing = false;
    // 异常和 panic 停在库的内部，往上找到自己写的那一行
    body.oops = asked ? '' : body.hint || (thrown ? (ext() === 'rs' ? '发生 panic，原因见左边的输出' : '抛出了异常。继续运行，可以看它在哪里被接住') : body.reason === 'exception' ? `${body.description || ''} ${body.text || ''}` : '');
    stopped = body; stack = native() && mine.length ? mine : all; frame = Math.max(0, stack.findIndex(inHere));
    const f = stack[frame], nm = f && f.source && f.source.path && f.source.path.replace(/\\/g, '/').split('/').pop(); if (nm && file && nm !== file.name && files.includes(nm)) await openFile(nm);
    last = now; now = new Map(); showLine(); if (botTab !== 'vars') tab('vars'); info(body.oops ? '出现异常，停在出错的行' : `停在第 ${f ? f.line : '?'} 行`, '#ffc857'); await draw();
  }
  async function draw() {
    const box = $('#paneVars'), n = seqNo; const b = (t, k, c) => h('button', { class: 'dbtn', disabled: !stopped, title: k, onclick: () => act(c) }, t);
    const bar = h('div', { class: 'figbar' }, b('继续', '运行到下一个断点（F5）', 'continue'), b('下一行', 'F10', 'next'), b('进入函数', 'F11', 'stepIn'), b('跳出函数', 'Shift+F11', 'stepOut'));
    if (!on) return box.replaceChildren(h('p', { class: 'empty' }, '在行号左边点一下设断点，再点“调试”。程序会停在断点处，这里列出每个变量的值，刚变化的会标成黄色。没有断点时停在第一行，可以从头单步看完整个过程。'));
    if (!stopped) bar.append(h('button', { class: 'dbtn', title: '停下来看看程序正执行到哪一行', onclick: pause }, '暂停'));
    if (!stopped) return box.replaceChildren(bar, h('p', { class: 'empty' }, '程序正在运行，到断点时会停下。需要输入时在“输出”里打字。'));
    const f = stack[frame], nat = native(), decl = nat && f ? await call('debug:vars', f.id) : [], sc = f ? await call('debug:do', 'scopes', { frameId: f.id }) : null; if (n !== seqNo) return;
    // C 和 C++ 的变量在执行到声明之前是随机内容，不能当真。循环头里声明的变量在循环中是有效的，不算
    const text = f && file && inHere(f) && f.source.path.replace(/\\/g, '/').endsWith('/' + file.name) ? file.model.getLineContent(Math.min(f.line, file.model.getLineCount())) : '';
    const unset = new Set(nat && ext() !== 'rs' && f ? decl.filter((x) => !x.param && x.file === f.source?.path?.replace(/\\/g, '/').split('/').pop() && (x.line > f.line || (x.line === f.line && !/^\s*(for|while|if|switch)\b/.test(text)))).map((x) => x.name) : []);
    const row = (v, d, path) => {
      const id = path + '/' + v.name, was = last.get(id); if (nat && !d && unset.has(v.name)) return h('div', { class: 'var unset' }, h('i'), h('b', {}, v.name), h('em', {}, short(v.type)), h('code', {}, '还没有赋值')); now.set(id, v.value); const kids = h('div', { class: 'kids' });
      const open = async () => { kids.replaceChildren(...(await vars(v.variablesReference)).slice(0, 300).map((x) => row(x, d + 1, id))); };
      const t = h('button', { class: 'var' + (was !== undefined && was !== v.value ? ' new' : ''), disabled: !v.variablesReference, onclick: () => { if (opened.delete(id)) kids.replaceChildren(); else { opened.add(id); open(); } t.classList.toggle('open', opened.has(id)); } }, h('i', {}, v.variablesReference ? '▸' : ''), h('b', {}, v.name), h('em', { title: v.type || '' }, short(v.type)), h('code', { title: v.value }, v.value));
      t.style.paddingLeft = 8 + d * 16 + 'px'; if (v.variablesReference && opened.has(id)) { t.classList.add('open'); open(); } return h('div', {}, t, kids);
    };
    const groups = []; const own = new Set(decl.filter((x) => files.includes(x.file)).map((x) => x.name)); for (const s of (sc && sc.success ? sc.body.scopes : [])) { if ((f.name === '<module>' && s.name === 'Globals' && groups.length) || s.name === 'Registers') continue; let vs = await vars(s.variablesReference); if (n !== seqNo) return; if (/^(Static|Global)$/.test(s.name)) { vs = vs.filter((v) => own.has(v.name) || own.has(v.name.split('::').pop())); if (!vs.length) continue; } groups.push(h('h4', {}, { Locals: f.name === '<module>' ? '变量' : `${fname(f)} 里的变量`, Local: `${fname(f)} 里的变量`, Globals: '全局变量', Global: '全局变量', Static: '静态变量和全局变量' }[s.name] || s.name), vs.length ? h('div', {}, vs.map((v) => row(v, 0, f.name + s.name))) : h('p', { class: 'meta', style: 'padding:0 10px' }, '还没有变量')); }
    const inp = h('input', { value: watch, placeholder: `输入表达式，例如 ${{ py: 'x.shape 或 len(a)', rs: 'v[0] 或 p.x' }[ext()] || 'a[i] 或 p->next'}，回车求值`, spellcheck: 'false', 'aria-label': '求值' }), out = h('code', {}, watched || '');
    const evalIt = async () => { watch = inp.value.trim(); if (!watch) { watched = null; out.textContent = ''; return; } const r = await evaluate(watch); watched = r.success ? r.body.result || '（没有返回值）' : String(r.message).trim().split('\n').pop(); out.textContent = watched; out.className = r.success ? '' : 'bad'; };
    const ex = stopped.oops ? h('p', { class: 'exc' }, stopped.oops, stopped.hint ? h('small', {}, stopped.description || '') : '') : '';
    const y = box.scrollTop; box.replaceChildren(bar, ex, stack.length > 1 ? h('div', { class: 'frames' }, stack.slice(0, 12).map((x, i) => h('button', { class: i === frame ? 'on' : '', onclick: () => { frame = i; showLine(); draw(); } }, `${fname(x)}:${x.line}`))) : '', h('form', { class: 'watch', onsubmit: (e) => { e.preventDefault(); evalIt(); } }, inp, out), ...groups); box.scrollTop = y; if (watch) evalIt();
  }
  return {
    attach, refresh, sync, event, draw, act, toggle, paused: () => !!stopped, active: () => on, can,
    /** 调试启动参数：断点行号。没有断点时停在第一条语句 */
    plan() {
      sync(); const at = Object.fromEntries(files.map((n) => [n, n === file.name ? lines() : (S.breaks || {})[`${file.k}/${n}`] || []]).filter(([n, l]) => l.length && (n.endsWith('.py') === !native()) && (!native() || S.settings.multi || n === file.name || /\.(h|hpp)$/.test(n))));
      if (Object.keys(at).length) return at; if (native()) { const t = file.model.getLinesContent(), m = t.findIndex((x) => /\bmain\s*\(/.test(x) && !/;\s*$/.test(x)), one = m + 1 + t.slice(m + 1).findIndex((x) => /[^\s{}]/.test(x) && !/^\s*\/\//.test(x)); return m < 0 ? {} : { [file.name]: [(ext() === 'rs' && one > m ? one : m) + 1] }; }
      const n = file.model.getLinesContent().findIndex((t) => /^\s*[^\s#]/.test(t) && !/^\s*("""|''')/.test(t)); return { [file.name]: [Math.max(1, n + 1)] };
    },
    begin() { on = true; seqNo++; skips = 0; pausing = false; stopped = null; last = new Map(); now = new Map(); opened = new Set(); watched = null; draw(); },
    end() { if (!on) return; on = false; seqNo++; resume(); if (botTab === 'vars') tab('term'); },
  };
})();
