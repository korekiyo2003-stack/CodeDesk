'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const pty = require('node-pty');
const P = require('./paths');
const T = require('./toolchains');
const F = require('./files');
const G = require('./figures');
const L = require('./library');
const D = require('./debug');
const { isWin } = P;

let current = null; // 正在运行的 { stop }
let shellPty = null;
let seq = 0;
let runId = 0; // 只有最新一次运行的消息会送到界面
const q = (s) => (/[\s"&|<>^()]/.test(s) || s === '' ? `"${s.replace(/"/g, '\\"')}"` : s);
const show = (f, a) => [path.basename(f), ...a.map((x) => (x.startsWith(P.home) ? path.basename(x) : x))].map(q).join(' ');

// 图像后端和 Blender 启动脚本复制到数据文件夹再用：Python 会在旁边写缓存，不能写进已签名的程序包
const PY = path.join(P.data, 'py');
function preparePy() { const src = path.join(__dirname, '..', 'py'); fs.mkdirSync(PY, { recursive: true }); for (const n of fs.readdirSync(src)) if (n.endsWith('.py')) fs.copyFileSync(path.join(src, n), path.join(PY, n)); }
const usesBpy = (src) => { try { return /^[ \t]*(import|from)[ \t]+bpy\b/m.test(fs.readFileSync(src, 'utf8')); } catch { return false; } };

function langOf(name) { return { '.py': 'python', '.c': 'c', '.cpp': 'cpp', '.rs': 'rust' }[path.extname(name)] || null; }

function clearBuild() {
  for (const n of fs.readdirSync(P.build)) { try { fs.rmSync(path.join(P.build, n), { force: true, recursive: true }); } catch { /* 仍被占用，下次启动再清 */ } }
}

/** 生成编译与执行命令。返回 { compile, file, args } 或 { error } */
function plan(o) {
  const src = F.fileOf(o.key, o.name);
  const cwd = path.dirname(src);
  const lang = langOf(o.name);
  const t = T.get() || {};
  if (!lang) return { error: `${o.name} 不是可运行的源文件` };
  if (lang === 'python') {
    if (usesBpy(src)) {
      const b = L.blender(); if (!b) return { error: '这段代码要用 Blender 运行，但没有找到它。安装后重新打开“资料”页，或在那里手动添加 Blender 的位置。' };
      return { cwd, blender: true, file: b, args: ['--background', '--factory-startup', '--python-exit-code', '1', '--python', path.join(PY, 'blender_run.py'), '--', src, o.figs || P.tmp] };
    }
    const s = T.selected();
    const py = o.torch ? s.torch : s.python;
    if (!py) return { error: o.torch ? '还没有装 PyTorch。打开右上角“环境”，点“安装 PyTorch”。' : '没有找到 Python。打开右上角“环境”查看。' };
    return { cwd, file: py, args: [src], env: { MPLBACKEND: o.figs ? 'module://codedesk_mpl' : 'agg', CODEDESK_FIG_DIR: o.figs || P.tmp, PYTHONPATH: [PY, process.env.PYTHONPATH].filter(Boolean).join(path.delimiter) } };
  }
  const id = crypto.createHash('sha1').update(src).digest('hex').slice(0, 10) + '-' + ++seq;
  const out = path.join(P.build, id + (isWin ? '.exe' : ''));
  if (lang === 'rust') {
    if (!t.rustc) return { error: '没有找到 rustc。打开右上角“环境”查看。' };
    return { cwd, file: out, args: [], compile: [t.rustc.path, ['--edition', '2024', '-g', '-C', `incremental=${path.join(P.build, 'inc-' + id.slice(0, 10))}`, '-o', out, src]] };
  }
  const cc = lang === 'c' ? t.gcc : t.gxx;
  if (!cc) return { error: '没有找到 GCC。打开右上角“环境”查看。' };
  const ext = path.extname(o.name);
  const srcs = o.multi ? fs.readdirSync(cwd).filter((n) => path.extname(n) === ext).map((n) => path.join(cwd, n)) : [src];
  const args = [lang === 'c' ? '-std=c17' : /^Clang/.test(cc.v) ? '-std=c++2b' : '-std=c++23', '-Wall', '-Wextra', '-g'];
  if (o.strict) args.push('-Wconversion', '-Wshadow', '-fsanitize=undefined', '-fsanitize-trap=undefined');
  args.push('-o', out, ...srcs, '-lm');
  if (isWin && lang === 'cpp') args.push('-lstdc++exp'); // std::print 在 MinGW 上需要
  return { cwd, file: out, args: [], compile: [cc.path, args] };
}

function explain(code, signal) {
  const c = code >>> 0;
  const m = {
    0xc0000005: '访问了无权访问的内存（段错误）。常见原因：空指针、野指针、数组越界。',
    0xc00000fd: '栈溢出。常见原因：递归没有终止条件，或局部数组过大。',
    0xc0000094: '整数除以零。',
    0xc000001d: '执行到陷阱指令。开着“严格检查”时，说明发生了未定义行为，例如有符号整数溢出、越界或空指针。',
    0xc0000409: '程序主动中止（abort）。常见原因：未捕获的异常、assert 失败。',
    0xc0000374: '堆被破坏。常见原因：重复 free、写越界。',
    0xc0000135: '缺少 DLL，程序没能启动。',
    0xc000013a: '程序被 Ctrl+C 中断。',
  };
  const s = { 5: m[0xc000001d], 10: m[0xc0000005], 11: m[0xc0000005], 6: m[0xc0000409], 8: m[0xc0000094], 4: m[0xc000001d] };
  if (signal) return s[signal] || `程序被信号 ${signal} 终止。`;
  if (m[c]) return m[c];
  if (s[code - 128]) return s[code - 128];
  if (code === 101) return 'Rust 程序 panic。上面以 panicked at 开头的一行写明了位置和原因。';
  return null;
}

function compile(pl, onData) {
  return new Promise((res) => {
    const t0 = performance.now();
    const p = spawn(pl.compile[0], pl.compile[1], { cwd: pl.cwd, env: T.env(), windowsHide: true });
    let log = '';
    const f = (d) => { log += d; onData && onData(d); };
    p.stdout.setEncoding('utf8').on('data', f); p.stderr.setEncoding('utf8').on('data', f);
    current = { stop: () => { current && (current.killed = true); p.kill(); } };
    const me = current;
    p.on('error', (e) => res({ code: -1, log: log + e.message, ms: 0 }));
    p.on('close', (code) => { const killed = me.killed; if (current === me) current = null; res({ code, log, killed, ms: performance.now() - t0 }); });
  });
}
const strip = (s) => s.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07]*(\x07|\x1b\\)/g, '').replace(/\r/g, '');

/** 从编译器与解释器输出里提取问题位置 */
function diagnose(log, lang, name) {
  const out = []; const text = strip(log); let m;
  const add = (file, line, col, sev, msg) => out.push({ file: path.basename(file.replace(/\\/g, '/')), line: +line, col: +col || 1, sev: /error/.test(sev) ? 'error' : /warn/.test(sev) ? 'warning' : 'info', msg });
  if (lang === 'c' || lang === 'cpp') {
    const re = /^(.+?):(\d+):(\d+): (fatal error|error|warning): (.*)$/gm;
    while ((m = re.exec(text))) add(m[1], m[2], m[3], m[4], m[5]);
    if (/undefined reference to/.test(text)) add(name, 1, 1, 'error', '链接失败：' + text.match(/undefined reference to .*/)[0] + '（声明了但没有定义，或缺少 main / 没有编译其他文件）');
    const u = text.match(/Undefined symbols[^\n]*\n\s*"_?([^"]+)"/);
    if (u) add(name, 1, 1, 'error', `链接失败：找不到 ${u[1]} 的定义（声明了但没有定义，或缺少 main / 没有编译其他文件）`);
  } else if (lang === 'rust') {
    const re = /^(error|warning)(\[E\d+\])?: (.*)\n\s*--> (.+?):(\d+):(\d+)/gm;
    while ((m = re.exec(text))) add(m[4], m[5], m[6], m[1], (m[2] || '') + m[3]);
    const p = /panicked at (.+?):(\d+):(\d+):\s*\n?(.*)/g;
    while ((m = p.exec(text))) add(m[1], m[2], m[3], 'error', 'panic: ' + m[4]);
  } else {
    const all = [...text.matchAll(/File "(.+?)", line (\d+)/g)].filter((x) => path.basename(x[1].replace(/\\/g, '/')) === name);
    const err = [...text.matchAll(/^([A-Za-z_][\w.]*(?:Error|Exception|Interrupt|Exit|Warning|Iteration)\b.*)$/gm)].pop();
    if (all.length && err) add(name, all[all.length - 1][2], 1, 'error', err[1]);
  }
  return out.slice(0, 50);
}

function spawnPty(file, args, cwd, size, extra) {
  const opt = { name: 'xterm-256color', cols: Math.max(20, size.cols | 0), rows: Math.max(4, size.rows | 0), cwd, env: T.env({ TERM: 'xterm-256color', ...extra }) };
  if (!isWin) return pty.spawn(file, args, opt);
  // chcp 65001 让 C/C++/Rust 直接输出的 UTF-8 中文正常显示（日文、中文系统默认不是 UTF-8）
  const line = [file, ...args].map((x) => `"${x}"`).join(' ');
  return pty.spawn(process.env.ComSpec || 'cmd.exe', `/d /s /c "chcp 65001>nul & ${line}"`, opt);
}

/** 程序因为出错而停住时，把系统给的原因换成说明 */
function whyStopped({ reason, description = '', text = '' }) {
  if (reason !== 'exception') return null;
  const d = `${description} ${text}`, hex = /0x(c0[0-9a-f]{6})/i.exec(d); if (hex) return explain(parseInt(hex[1], 16));
  const sig = [[/SIGSEGV|SIGBUS|EXC_BAD_ACCESS/, 11], [/SIGFPE|EXC_ARITHMETIC/, 8], [/SIGABRT|EXC_CRASH/, 6], [/SIGILL|SIGTRAP|EXC_BREAKPOINT|EXC_BAD_INSTRUCTION/, 5]].find(([re]) => re.test(d));
  return sig ? explain(0, sig[1]) : null;
}

/**
 * Windows 和 Mac 上 LLDB 继续运行时会吞掉硬件异常，出错的那条指令会反复执行，程序永远不会结束。
 * 是这种异常就返回 end 要的 [返回值, 信号]。EXC_BREAKPOINT 可能是能继续的 __builtin_debugtrap，停在同一处第二次才算
 */
function fatalStop({ reason, description = '', text = '' }, last) {
  if (reason !== 'exception') return null;
  const d = `${description} ${text}`;
  if (isWin) { const m = /0x(c0[0-9a-f]{6})\b/i.exec(d); return m && [parseInt(m[1], 16) | 0, 0]; }
  if (!P.isMac) return null; // Linux 会把信号交还给程序，自己就结束了
  if (/EXC_BAD_ACCESS/.test(d)) return [0, 11];
  if (/EXC_ARITHMETIC/.test(d)) return [0, 8];
  return /EXC_BAD_INSTRUCTION/.test(d) || (/EXC_BREAKPOINT/.test(d) && d === last) ? [0, 5] : null;
}

/** o.debug 是 { 文件名: [断点行号] } 时按调试方式启动 */
async function run(o, sendRaw) {
  stop(); D.close();
  const id = ++runId;
  const send = (type, d) => { if (id === runId) sendRaw(type, d); };
  const lang = langOf(o.name);
  const figs = G.watch(id, F.dirOf(o.key), (f) => sendRaw('fig', { ...f, key: o.key, from: o.name, run: id }));
  const pl = plan({ ...o, figs: figs.dir });
  const finish = (d) => { const n = figs.done(); const b = path.join(figs.dir, 'scene.blend'); send('exit', { ...d, figs: n, blend: pl.blender && fs.existsSync(b) ? id : 0 }); };
  if (pl.error) { finish({ error: pl.error, problems: [] }); return; }
  const src = F.fileOf(o.key, o.name), native = !!o.debug && lang !== 'python', script = o.debug && !native;
  const breaks = Object.fromEntries(Object.entries(o.debug || {}).map(([n, l]) => [F.fileOf(o.key, n), l]));
  if (o.debug) {
    if (pl.blender) { finish({ error: 'bpy 脚本在 Blender 里运行，这里不能单步调试。', problems: [] }); return; }
    if (native ? !D.hasNative() : !fs.existsSync(path.join(D.LIB, 'debugpy'))) { finish({ error: `缺少调试组件 ${native ? 'CodeLLDB' : 'debugpy'}。重新运行一次安装命令即可补上。`, problems: [] }); return; }
  }
  let problems = [], cms = 0;
  if (pl.compile) {
    send('phase', { phase: 'compile', cmd: show(...pl.compile) });
    const r = await compile(pl, (d) => send('data', d.replace(/\r?\n/g, '\r\n')));
    cms = r.ms; problems = diagnose(r.log, lang, o.name);
    if (id !== runId) { figs.done(); return; }
    if (r.killed) { finish({ stopped: true, problems }); return; }
    if (r.code !== 0) { finish({ compileFailed: true, code: r.code, compileMs: cms, problems }); return; }
  }
  send('phase', { phase: 'run', cmd: pl.blender ? `blender ${o.name}` : o.debug ? `调试 ${o.name}` : show(pl.file, pl.args), compileMs: cms, problems });
  const t0 = performance.now();
  let tail = '', last = '', p = null, exited = null, crash = null, fatal = null, over = false;
  const me = { stopped: false, write: (d) => p && p.write(d), resize: (c, r) => p && p.resize(c, r), stop() { me.stopped = true; if (o.debug) D.close(); if (!p) return end(0, 0); try { p.kill(); } catch { /* 已退出 */ } } };
  current = me;
  const end = (code, signal) => {
    if (over) return; over = true;
    if (current === me) current = null; if (o.debug && id === runId) D.close();
    finish({ code, signal: signal || 0, stopped: me.stopped, runMs: performance.now() - t0, compileMs: cms, hint: me.stopped ? null : crash || explain(code, signal), problems: [...problems, ...diagnose(tail, lang === 'python' || lang === 'rust' ? lang : '', o.name)] });
  };
  const start = (file, args, env) => {
    p = spawnPty(file, args, pl.cwd, o, script ? { ...pl.env, ...env, ...D.PYENV } : env);
    p.onData((d) => { tail = (tail + d).slice(-60000); send('data', d); });
    // 调试 C、C++、Rust 时终端里是调试器的启动器，返回值要用调试器报告的那个
    p.onExit(async ({ exitCode, signal }) => { if (native && !me.stopped) await new Promise((r) => setTimeout(r, 1500)); end(native && exited !== null ? exited : exitCode, native ? 0 : signal); });
    return p.pid;
  };
  // 停在这种异常上时，再继续就等于让程序因它退出
  me.die = () => { if (fatal === null || over) return false; end(...fatal); if (p) try { p.kill(); } catch { /* 已退出 */ } return true; };
  const event = (event, body) => {
    if (event === 'exited') exited = body.exitCode;
    if (event === 'stopped') { crash = native ? whyStopped(body) : null; fatal = native ? fatalStop(body, last) : null; last = `${body.description || ''} ${body.text || ''}`; body = { ...body, hint: crash }; }
    send('debug', { event, body });
    // 程序结束后启动器还在等调试器，由这里收尾。稍等一下，让最后的输出先显示完
    if (event === 'terminated' && native) setTimeout(() => { end(exited === null ? 0 : exited, 0); if (p) try { p.kill(); } catch { /* 已退出 */ } }, 150);
  };
  if (o.debug) {
    let why; try { why = await D.launch({ program: native ? pl.file : src, python: pl.file, cwd: pl.cwd, lang, breaks, py: path.join(PY, 'codedesk_lldb.py'), alive: () => current === me, terminal: start, onEvent: event }); } catch (e) { why = e.message; }
    if (why && current === me) { if (p) try { p.kill(); } catch { /* 已退出 */ } over = true; current = null; finish({ error: '调试没有启动：' + why, problems }); }
    return;
  }
  try { start(pl.file, pl.args, pl.env); } catch (e) { current = null; finish({ error: '启动失败：' + e.message, problems }); return; }
}
function stop() { if (current) current.stop(); }
const GO = new Set(['continue', 'next', 'stepIn', 'stepOut']);
/** 停在无法继续的异常上时，“继续”和单步都让程序以该异常结束。返回 true 表示已经处理 */
const die = (c) => GO.has(c) && !!(current && current.die && current.die());

const norm = (s) => s.replace(/\r\n/g, '\n').split('\n').map((l) => l.trimEnd()).join('\n').trimEnd();
function once(pl, input, limit) {
  return new Promise((res) => {
    const t0 = performance.now(); let out = '', err = '', over = false, big = false;
    const p = spawn(pl.file, pl.args, { cwd: pl.cwd, env: T.env(pl.env), windowsHide: true });
    const to = setTimeout(() => { over = true; p.kill('SIGKILL'); }, limit);
    p.stdout.setEncoding('utf8').on('data', (d) => { out += d; if (out.length > 2e6) { big = true; p.kill('SIGKILL'); } });
    p.stderr.setEncoding('utf8').on('data', (d) => { if (err.length < 2e5) err += d; });
    p.on('error', (e) => { clearTimeout(to); res({ out, err: e.message, code: -1, ms: 0 }); });
    p.on('close', (code, sig) => { clearTimeout(to); res({ out, err, over, big, code, hint: over ? null : explain(code || 0, { SIGTRAP: 5, SIGBUS: P.isMac ? 10 : 11, SIGSEGV: 11, SIGABRT: 6, SIGFPE: 8, SIGILL: 4 }[sig]), ms: performance.now() - t0 }); });
    p.stdin.on('error', () => { /* 程序没读完输入就退出 */ });
    p.stdin.end(input.endsWith('\n') || !input ? input : input + '\n');
  });
}
async function test(o) {
  stop();
  runId++;
  const pl = plan(o); const lang = langOf(o.name);
  if (pl.error) return { error: pl.error };
  let problems = [];
  if (pl.compile) {
    const r = await compile(pl);
    problems = diagnose(r.log, lang, o.name);
    if (r.code !== 0) return { compileLog: strip(r.log), problems };
  }
  const results = [];
  for (const c of o.cases) {
    const r = await once(pl, c.in, o.limit || 10000);
    const status = r.over ? 'timeout' : r.big ? 'toolong' : r.code !== 0 ? 'crash' : norm(r.out) === norm(c.out) ? 'pass' : 'fail';
    results.push({ status, out: r.out.slice(0, 20000), err: r.err.slice(-4000), ms: r.ms, hint: r.hint, code: r.code });
  }
  return { results, problems };
}

function openShell(key, size, onData, onExit) {
  closeShell();
  const cwd = F.dirOf(key); fs.mkdirSync(cwd, { recursive: true });
  const env = T.env({ TERM: 'xterm-256color' });
  const p = isWin
    ? pty.spawn(process.env.ComSpec || 'cmd.exe', '/k chcp 65001>nul', { name: 'xterm-256color', cwd, env, cols: size.cols, rows: size.rows })
    : pty.spawn(process.env.SHELL || '/bin/bash', [], { name: 'xterm-256color', cwd, env, cols: size.cols, rows: size.rows });
  shellPty = p;
  p.onData((d) => { if (shellPty === p) onData(d); });
  p.onExit(() => { if (shellPty === p) { shellPty = null; onExit(); } });
}
function closeShell() { if (shellPty) { const p = shellPty; shellPty = null; try { p.kill(); } catch { /* 已退出 */ } } }

/** 依次执行安装步骤，输出送到界面 */
async function install(steps, send) {
  for (const [f, a] of steps) {
    send('data', `\r\n\x1b[36m> ${[path.basename(f), ...a].join(' ')}\x1b[0m\r\n`);
    const code = await new Promise((res) => {
      const p = spawn(f, a, { env: T.env(), windowsHide: true });
      const g = (d) => send('data', d.replace(/\r?\n/g, '\r\n'));
      p.stdout.setEncoding('utf8').on('data', g); p.stderr.setEncoding('utf8').on('data', g);
      p.on('error', (e) => { g(e.message + '\n'); res(-1); }); p.on('close', res);
    });
    if (code !== 0) return { ok: false, code };
  }
  return { ok: true };
}
/** 把这次运行得到的场景复制到这一章的文件夹，再用 Blender 打开。复制后就是用户自己的文件 */
function openBlend(id, key, name) {
  const from = path.join(P.build, 'fig-' + Number(id), 'scene.blend'), b = L.blender(); if (!b || !fs.existsSync(from)) throw new Error('场景文件已被清理，请再运行一次');
  const base = path.basename(name, '.py'), dir = F.dirOf(key); let to = path.join(dir, base + '.blend'), n = 2; while (fs.existsSync(to)) to = path.join(dir, `${base}-${n++}.blend`);
  fs.copyFileSync(from, to);
  spawn(b, [to], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
  return path.basename(to);
}
module.exports = {
  preparePy, openBlend, run, stop, die, test, plan, compile, clearBuild, install, openShell, closeShell, diagnose, explain,
  write: (d) => current && current.write && current.write(d),
  resize: (c, r) => { if (current && current.resize) try { current.resize(c, r); } catch { /* 已退出 */ } },
  shellWrite: (d) => shellPty && shellPty.write(d),
  shellResize: (c, r) => { if (shellPty) try { shellPty.resize(c, r); } catch { /* 已退出 */ } },
};
