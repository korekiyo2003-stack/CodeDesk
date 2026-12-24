'use strict';
// 单步调试。Python 用 debugpy，C、C++、Rust 用 CodeLLDB，两者都讲调试适配协议（DAP）。
// 被调试的程序始终跑在“输出”那个终端里，所以照常可以打字输入。
const fs = require('fs');
const net = require('net');
const path = require('path');
const { spawn, execFileSync } = require('child_process');
const P = require('./paths');
const T = require('./toolchains');
const { framed } = require('./lsp');
const LIB = path.join(__dirname, '..', 'pylib');
// 调试器的编译缓存放到数据文件夹，不写进已签名的程序包
const PYENV = { PYTHONPYCACHEPREFIX: path.join(P.cache, 'pyc'), PYDEVD_DISABLE_FILE_VALIDATION: '1' };
const LLDB = path.join(P.tools, 'codelldb'), ADAPTER = path.join(LLDB, 'adapter', P.isWin ? 'codelldb.exe' : 'codelldb');
const MARK = /CODEDESK-VARS (.*?) CODEDESK-END/s;
const freePort = () => new Promise((res, rej) => { const s = net.createServer(); s.on('error', rej); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); }); });

let cur = null; // 当前的调试会话
/** 一条到调试适配器的连接。onEvent 收事件，onAsk 回答适配器反过来提的请求 */
function session(input, output, onEvent, onAsk) {
  const s = { waiting: new Map(), seq: 1, native: false, vars: null, text: '' };
  s.inited = new Promise((r) => { s.ready = r; });
  s.write = framed(input, output, async (m) => {
    if (m.type === 'response') { const w = s.waiting.get(m.request_seq); s.waiting.delete(m.request_seq); if (w) w(m); return; }
    if (m.type === 'request') { const body = onAsk && (await onAsk(m.command, m.arguments || {})); s.write({ seq: s.seq++, type: 'response', request_seq: m.seq, command: m.command, success: !!body, body: body || undefined }); return; }
    if (m.event === 'initialized') s.ready();
    if (m.event === 'output' && s.vars) { s.text += m.body.output; const r = MARK.exec(s.text); if (r) s.vars(JSON.parse(r[1].replace(/\n/g, ''))); } // 长输出会分几段送来
    onEvent(m.event, m.body || {});
  });
  s.ask = (command, args) => new Promise((res) => { const n = s.seq++; s.waiting.set(n, res); s.write({ seq: n, type: 'request', command, arguments: args }); });
  s.end = () => { for (const w of s.waiting.values()) w({ success: false, message: '调试已结束' }); s.waiting.clear(); s.ready(); if (cur === s) cur = null; };
  input.on('error', () => {}); output.on('error', () => {}); input.on('close', () => s.end()); s.output = output;
  return s;
}
/**
 * 适配器自己的子进程（lldb-server、debugserver）。系统没有放行调试时，它们会卡住，适配器退出后还留着。
 * Windows 上没有这个问题，不用查。返回 { 进程号: 程序名 }
 */
function children(proc) {
  const found = {}; if (P.isWin || !proc.pid) return found;
  let rows; try { rows = execFileSync('ps', ['-axo', 'pid=,ppid=,comm='], { encoding: 'utf8', timeout: 3000 }).split('\n').map((l) => /^\s*(\d+)\s+(\d+)\s+(.+)$/.exec(l)).filter(Boolean); } catch { return found; }
  for (let from = new Set([String(proc.pid)]); from.size;) { const next = rows.filter((r) => from.has(r[2]) && !found[r[1]]); for (const r of next) found[r[1]] = r[3]; from = new Set(next.map((r) => r[1])); }
  found.all = Object.fromEntries(rows.map((r) => [r[1], r[3]])); return found;
}
const running = new Set();
/** 结束适配器和 before 里还没退出的子进程。核对程序名，免得误伤后来用了同一个进程号的程序 */
function kill(proc, before = children(proc)) {
  running.delete(proc); const { all: _, ...old } = before, now = Object.keys(old).length ? children(process).all || {} : {};
  proc.kill(); for (const [pid, name] of Object.entries(old)) if (now[pid] === name) try { process.kill(+pid, 'SIGKILL'); } catch { /* 已退出 */ }
}
/** 软件退出时用，不等了 */
function quit() { cur = null; for (const p of [...running]) kill(p); }
function close() {
  const s = cur; if (!s) return; cur = null;
  // 先请适配器结束被调试的程序，再让它自己退出
  const before = children(s.proc); s.ask('disconnect', { terminateDebuggee: true }); setTimeout(() => { s.output.destroy(); kill(s.proc, before); }, 700).unref();
  s.end();
}
/** 发一条请求并等回应 */
const request = (command, args) => (cur ? cur.ask(command, args) : Promise.resolve({ success: false, message: '没有正在调试的程序' }));
const HELLO = { clientID: 'codedesk', pathFormat: 'path', linesStartAt1: true, columnsStartAt1: true, supportsVariableType: true, supportsRunInTerminalRequest: true };
const setBreakpoints = (file, lines) => request('setBreakpoints', { source: { path: file }, breakpoints: lines.map((line) => ({ line })) });

/** CodeLLDB 只能走端口。adapter 起来后端口才打开，所以要重试。dead() 为真表示它已经退出 */
async function dial(port, dead) {
  for (let i = 0; i < 300 && !dead(); i++) {
    const s = await new Promise((res) => { const c = net.connect(port, '127.0.0.1'); c.once('connect', () => res(c)); c.once('error', () => res(null)); });
    if (s && s.localPort !== port) return s; if (s) s.destroy(); // 端口还没打开时，系统有极小的机会让它连上自己
    await new Promise((r) => setTimeout(r, 100));
  }
  return null;
}

/**
 * 先启动调试适配器，再由它通过 terminal(命令, 参数, 环境变量) 在终端里拉起程序。
 * breaks：{ 文件完整路径: [行号] }，都为空时停在 main。返回空字符串表示成功，否则是失败原因。
 */
async function launch({ lang, program, python, cwd, breaks, py, alive, terminal, onEvent }) {
  close(); const native = lang !== 'python', port = native ? await freePort() : 0; let dead = false, err = '';
  const proc = native ? spawn(ADAPTER, ['--port', String(port)], { cwd: LLDB, env: T.env(), windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] })
    : spawn(python, ['-Xfrozen_modules=off', path.join(LIB, 'debugpy', 'adapter')], { cwd: LIB, env: T.env(PYENV), windowsHide: true, stdio: 'pipe' });
  running.add(proc); proc.stderr.setEncoding('utf8').on('data', (d) => { err = (err + d).slice(-1500); });
  proc.on('error', (e) => { dead = true; err += e.message; });
  let s = null; proc.on('exit', () => { running.delete(proc); dead = true; if (s) s.end(); });
  const why = (t) => (process.platform === 'darwin' && /not allowed to attach/i.test(t) ? 'macOS 没有允许调试。请先解锁屏幕再点一次“调试”，系统弹出“开发者工具访问”时输入开机密码，每次登录只问一次'
    : [t, err.trim()].filter(Boolean).join('。'));
  let input = proc.stdout, output = proc.stdin;
  if (native) { const sock = await dial(port, () => dead || !alive()); if (sock) { input = output = sock; sock.on('close', () => { if (running.has(proc)) kill(proc); }); } }
  if (dead || !alive() || !output) { kill(proc); return why('调试器没有启动'); }
  cur = s = session(input, output, onEvent, async (cmd, a) => (cmd === 'runInTerminal' ? { shellProcessId: terminal(a.args[0], a.args.slice(1).filter((x) => x !== '--clear-screen'), a.env) } : null));
  s.native = native; s.proc = proc;
  await s.ask('initialize', { ...HELLO, adapterID: native ? 'lldb' : 'python' });
  const common = { name: path.basename(program), program, args: [], cwd };
  const launched = s.ask('launch', native ? { ...common, type: 'lldb', terminal: 'integrated', sourceLanguages: [lang], breakpointMode: 'file', initCommands: [`command script import "${py.replace(/\\/g, '/')}"`] }
    : { ...common, type: 'python', python: [python, '-Xfrozen_modules=off'], console: 'integratedTerminal', justMyCode: true, subProcess: false, variablePresentation: { special: 'hide', function: 'hide', class: 'group', protected: 'inline' } });
  // Mac 第一次调试要等人在系统弹窗里输入密码，只看软件会以为卡住了
  const slow = native && process.platform === 'darwin' && setTimeout(() => { if (cur === s) onEvent('waiting', {}); }, 6000);
  let failed = ''; launched.then((r) => { clearTimeout(slow); if (!r.success) { failed = why(r.message || '程序没有启动'); s.ready(); } });
  await s.inited; if (failed || cur !== s) { if (cur === s) close(); return failed || why('调试器中途退出'); }
  if (native && !Object.values(breaks).some((l) => l.length)) await s.ask('setFunctionBreakpoints', { breakpoints: [{ name: 'main' }] });
  else for (const [f, l] of Object.entries(breaks)) await setBreakpoints(f, l);
  await s.ask('setExceptionBreakpoints', { filters: [native ? (lang === 'rust' ? 'rust_panic' : 'cpp_throw') : 'uncaught'] });
  await s.ask('configurationDone'); await launched;
  return failed;
}
/** 当前栈帧里每个变量声明在哪一行。用来认出还没有赋值的变量，以及哪些全局变量是自己写的 */
function declared(frameId) {
  const s = cur; if (!s || !s.native) return Promise.resolve([]);
  return new Promise((res) => {
    const t = setTimeout(() => { s.vars = null; res([]); }, 3000); s.text = ''; s.vars = (rows) => { clearTimeout(t); s.vars = null; res(rows); };
    s.ask('evaluate', { expression: 'codedesk_vars', frameId, context: 'repl' });
  });
}
module.exports = { quit, LIB, PYENV, launch, request, setBreakpoints, declared, close, active: () => !!cur, hasNative: () => fs.existsSync(ADAPTER) };
