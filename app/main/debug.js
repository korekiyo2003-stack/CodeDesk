'use strict';
// Python 单步调试：在终端里用 debugpy 启动程序，再用调试适配协议（DAP）控制它
const net = require('net');
const path = require('path');
const { framed } = require('./lsp');
const LIB = path.join(__dirname, '..', 'pylib');
const freePort = () => new Promise((res, rej) => { const s = net.createServer(); s.on('error', rej); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); }); });

let sock = null, writeMsg = null, seq = 1, waiting = new Map();
function close() { if (sock) sock.destroy(); sock = null; writeMsg = null; for (const w of waiting.values()) w({ success: false, message: '调试已结束' }); waiting.clear(); }
/** 发一条请求并等回应 */
function request(command, args) {
  if (!writeMsg) return Promise.resolve({ success: false, message: '没有正在调试的程序' });
  return new Promise((res) => { const n = seq++; waiting.set(n, res); writeMsg({ seq: n, type: 'request', command, arguments: args }); });
}
/** 程序刚启动时端口还没有打开，所以要重试。alive() 为假表示程序已经退出 */
async function connect(port, alive) {
  for (let i = 0; i < 200 && alive(); i++) {
    const s = await new Promise((res) => { const c = net.connect(port, '127.0.0.1'); c.once('connect', () => res(c)); c.once('error', () => res(null)); });
    if (s) return s; await new Promise((r) => setTimeout(r, 100));
  }
  return null;
}
async function attach(port, file, lines, alive, onEvent) {
  close(); const s = await connect(port, alive); if (!s) return false;
  sock = s; s.on('error', () => {}); s.on('close', () => { if (sock === s) close(); });
  let ready; const inited = new Promise((r) => (ready = r));
  writeMsg = framed(s, s, (m) => {
    if (m.type === 'response') { const w = waiting.get(m.request_seq); waiting.delete(m.request_seq); if (w) w(m); } else if (m.type === 'event') { if (m.event === 'initialized') ready(); onEvent(m.event, m.body || {}); }
  });
  await request('initialize', { clientID: 'codedesk', adapterID: 'python', pathFormat: 'path', linesStartAt1: true, columnsStartAt1: true, supportsVariableType: true });
  const attached = request('attach', { justMyCode: true, subProcess: false, variablePresentation: { special: 'hide', function: 'hide', class: 'group', protected: 'inline' } });
  await Promise.race([inited, attached.then(() => new Promise((r) => setTimeout(r, 5000)))]);
  await setBreakpoints(file, lines);
  await request('setExceptionBreakpoints', { filters: ['uncaught'] });
  await request('configurationDone'); await attached;
  return true;
}
const setBreakpoints = (file, lines) => request('setBreakpoints', { source: { path: file }, breakpoints: lines.map((l) => (typeof l === 'object' ? l : { line: l })) });
module.exports = { LIB, freePort, attach, request, setBreakpoints, close, active: () => !!sock };
