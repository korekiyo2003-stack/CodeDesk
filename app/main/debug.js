'use strict';
// 单步调试。Python 用 debugpy，C、C++、Rust 用 CodeLLDB，两者都讲调试适配协议（DAP）。
// 被调试的程序始终跑在“输出”那个终端里，所以照常可以打字输入。
const fs = require('fs');
const net = require('net');
const path = require('path');
const { spawn } = require('child_process');
const P = require('./paths');
const T = require('./toolchains');
const { framed } = require('./lsp');
const LIB = path.join(__dirname, '..', 'pylib');
const LLDB = path.join(P.tools, 'codelldb'), ADAPTER = path.join(LLDB, 'adapter', P.isWin ? 'codelldb.exe' : 'codelldb');
const MARK = /CODEDESK-VARS (.*?) CODEDESK-END/s;
const freePort = () => new Promise((res, rej) => { const s = net.createServer(); s.on('error', rej); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); }); });

let cur = null; // 当前的调试会话
/** 一条到调试适配器的连接。onEvent 收事件，onAsk 回答适配器反过来提的请求 */
function session(sock, onEvent, onAsk) {
  const s = { sock, waiting: new Map(), seq: 1, native: false, proc: null, vars: null };
  s.inited = new Promise((r) => { s.ready = r; });
  s.write = framed(sock, sock, async (m) => {
    if (m.type === 'response') { const w = s.waiting.get(m.request_seq); s.waiting.delete(m.request_seq); if (w) w(m); return; }
    if (m.type === 'request') { const body = onAsk && (await onAsk(m.command, m.arguments || {})); s.write({ seq: s.seq++, type: 'response', request_seq: m.seq, command: m.command, success: !!body, body: body || undefined }); return; }
    if (m.event === 'initialized') s.ready();
    if (m.event === 'output' && s.vars) { s.text += m.body.output; const r = MARK.exec(s.text); if (r) s.vars(JSON.parse(r[1].replace(/\n/g, ''))); } // 长输出会分几段送来
    onEvent(m.event, m.body || {});
  });
  s.ask = (command, args) => new Promise((res) => { const n = s.seq++; s.waiting.set(n, res); s.write({ seq: n, type: 'request', command, arguments: args }); });
  s.end = () => { for (const w of s.waiting.values()) w({ success: false, message: '调试已结束' }); s.waiting.clear(); s.ready(); if (cur === s) cur = null; };
  sock.on('error', () => {}); sock.on('close', s.end);
  return s;
}
function close() {
  const s = cur; if (!s) return; cur = null;
  // CodeLLDB 要先让它结束被调试的程序，再退出它自己
  if (s.native) { s.ask('disconnect', { terminateDebuggee: true }); setTimeout(() => { s.sock.destroy(); s.proc.kill(); }, 700).unref(); } else s.sock.destroy();
  s.end();
}
/** 发一条请求并等回应 */
const request = (command, args) => (cur ? cur.ask(command, args) : Promise.resolve({ success: false, message: '没有正在调试的程序' }));
/** 程序刚启动时端口还没有打开，所以要重试。alive() 为假表示程序已经退出 */
async function connect(port, alive) {
  for (let i = 0; i < 200 && alive(); i++) {
    const s = await new Promise((res) => { const c = net.connect(port, '127.0.0.1'); c.once('connect', () => res(c)); c.once('error', () => res(null)); });
    if (s) return s; await new Promise((r) => setTimeout(r, 100));
  }
  return null;
}
const HELLO = { clientID: 'codedesk', pathFormat: 'path', linesStartAt1: true, columnsStartAt1: true, supportsVariableType: true };
const setBreakpoints = (file, lines) => request('setBreakpoints', { source: { path: file }, breakpoints: lines.map((line) => ({ line })) });
/** breaks：{ 文件完整路径: [行号] } */
const setAll = async (breaks) => { for (const [f, l] of Object.entries(breaks)) await setBreakpoints(f, l); };

async function attach(port, breaks, alive, onEvent) {
  close(); const sock = await connect(port, alive); if (!sock) return false;
  const s = (cur = session(sock, onEvent));
  await s.ask('initialize', { ...HELLO, adapterID: 'python' });
  const attached = s.ask('attach', { justMyCode: true, subProcess: false, variablePresentation: { special: 'hide', function: 'hide', class: 'group', protected: 'inline' } });
  await Promise.race([s.inited, attached.then(() => new Promise((r) => setTimeout(r, 5000)))]);
  await setAll(breaks);
  await s.ask('setExceptionBreakpoints', { filters: ['uncaught'] });
  await s.ask('configurationDone'); await attached;
  return true;
}

/**
 * 用 CodeLLDB 启动编译好的程序。terminal(命令, 参数) 负责在终端里启动它给的命令，返回进程号。
 * 没有断点时停在 main 的第一条语句。返回空字符串表示成功，否则是失败原因。
 */
async function launch({ program, cwd, lang, breaks, py, alive, terminal, onEvent }) {
  close(); const port = await freePort();
  const proc = spawn(ADAPTER, ['--port', String(port)], { cwd: LLDB, env: T.env(), windowsHide: true, stdio: 'ignore' }); let dead = false;
  proc.on('error', () => { dead = true; }); proc.on('exit', () => { dead = true; });
  const sock = await connect(port, () => alive() && !dead);
  if (!sock || !alive()) { proc.kill(); if (sock) sock.destroy(); return '调试器没有启动'; }
  const s = (cur = session(sock, onEvent, async (cmd, a) => (cmd === 'runInTerminal' ? { shellProcessId: terminal(a.args[0], a.args.slice(1).filter((x) => x !== '--clear-screen')) } : null)));
  s.native = true; s.proc = proc; sock.on('close', () => proc.kill());
  await s.ask('initialize', { ...HELLO, adapterID: 'lldb', supportsRunInTerminalRequest: true });
  const launched = s.ask('launch', { name: path.basename(program), type: 'lldb', program, args: [], cwd, terminal: 'integrated', sourceLanguages: [lang], breakpointMode: 'file', initCommands: [`command script import "${py.replace(/\\/g, '/')}"`] });
  let failed = ''; launched.then((r) => { if (!r.success) { failed = r.message || '程序没有启动'; s.ready(); } });
  await s.inited; if (failed) { close(); return failed; }
  if (Object.values(breaks).some((l) => l.length)) await setAll(breaks); else await s.ask('setFunctionBreakpoints', { breakpoints: [{ name: 'main' }] });
  await s.ask('setExceptionBreakpoints', { filters: [lang === 'rust' ? 'rust_panic' : 'cpp_throw'] });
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
module.exports = { LIB, freePort, attach, launch, request, setBreakpoints, declared, close, active: () => !!cur, hasNative: () => fs.existsSync(ADAPTER) };
