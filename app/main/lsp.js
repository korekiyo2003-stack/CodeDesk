'use strict';
// 语言服务：Pyright（Python）、clangd（C、C++）、rust-analyzer（Rust）。
// 主进程只负责启动进程和收发消息，协议内容由界面里的 ui/lsp.js 处理。
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');
const P = require('./paths');
const T = require('./toolchains');
const exe = (n) => (P.isWin ? n + '.exe' : n);
const first = (l) => l.find((f) => f && fs.existsSync(f)) || null;
const inPath = (n) => (process.env.PATH || process.env.Path || '').split(path.delimiter).filter(Boolean).map((d) => path.join(d, exe(n)));

/** 按 Content-Length 分帧的 JSON 消息流，语言服务和调试器用同一种格式 */
function framed(input, output, onMessage) {
  let buf = Buffer.alloc(0), need = -1;
  input.on('data', (d) => {
    buf = buf.length ? Buffer.concat([buf, d]) : d;
    for (;;) {
      if (need < 0) { const i = buf.indexOf('\r\n\r\n'); if (i < 0) return; const m = /Content-Length: *(\d+)/i.exec(buf.toString('latin1', 0, i)); buf = buf.subarray(i + 4); if (!m) continue; need = +m[1]; }
      if (buf.length < need) return;
      const body = buf.toString('utf8', 0, need); buf = buf.subarray(need); need = -1;
      let j; try { j = JSON.parse(body); } catch { continue; } onMessage(j);
    }
  });
  return (msg) => { const s = JSON.stringify(msg); if (output.writable) output.write(`Content-Length: ${Buffer.byteLength(s)}\r\n\r\n${s}`); };
}

const rustSrc = () => first([path.join(sysroot(), 'lib', 'rustlib', 'src', 'rust', 'library'), path.join(P.tools, 'rust-src', 'library')]);
const sysroot = () => { const r = (T.get() || {}).rustc; return r ? r.sysroot || path.dirname(path.dirname(r.path)) : ''; };
const SERVERS = {
  python() {
    const js = first([path.join(__dirname, '..', 'node_modules', 'pyright', 'langserver.index.js')]);
    return js && { file: process.execPath, args: [js, '--stdio'], env: { ELECTRON_RUN_AS_NODE: '1' } };
  },
  c() {
    const f = first([path.join(P.tools, 'clangd', 'bin', exe('clangd')), ...(P.isMac && (T.get() || {}).clt ? ['/Library/Developer/CommandLineTools/usr/bin/clangd', '/Applications/Xcode.app/Contents/Developer/Toolchains/XcodeDefault.xctoolchain/usr/bin/clangd'] : []), ...inPath('clangd')]);
    const t = T.get() || {}, ok = [t.gcc, t.gxx].filter(Boolean).map((x) => x.path.replace(/\\/g, '/'));
    return f && { file: f, args: ['--background-index=false', '--header-insertion=never', '--clang-tidy=false', '--completion-style=detailed', '--pch-storage=memory', '--log=error', `--query-driver=${ok.join(',')}`] };
  },
  rust() {
    const f = first([path.join(P.tools, 'rust-analyzer', 'bin', exe('rust-analyzer')), ...inPath('rust-analyzer')]);
    return f && (T.get() || {}).rustc ? { file: f, args: [] } : null;
  },
};
const live = {};
const available = () => Object.fromEntries(Object.entries(SERVERS).map(([k, f]) => [k, !!f()]));
async function start(id, send) {
  if (live[id]) stopOne(id);
  if (!T.get()) await T.detect();
  const s = SERVERS[id] && SERVERS[id](); if (!s) return null;
  const p = spawn(s.file, s.args, { cwd: P.workspace, env: T.env(s.env || {}), windowsHide: true });
  const me = { p, write: null }; live[id] = me;
  me.write = framed(p.stdout, p.stdin, (msg) => { if (live[id] === me) send({ id, msg }); });
  p.stderr.resume(); p.stdin.on('error', () => {});
  const end = () => { if (live[id] === me) { delete live[id]; send({ id, exit: true }); } };
  p.on('error', end); p.on('exit', end);
  const t = T.get() || {}, sel = T.selected();
  return { root: pathToFileURL(P.workspace).href, dir: P.workspace, sep: path.sep, win: P.isWin, pid: process.pid, python: sel.python, torch: sel.torch, gcc: t.gcc && t.gcc.path, gxx: t.gxx && t.gxx.path, clang: /^Clang/.test((t.gxx && t.gxx.v) || ''), rustc: t.rustc && t.rustc.path, sysroot: sysroot(), rustSrc: rustSrc(), stubs: first([path.join(__dirname, '..', 'stubs')]), nul: path.join(P.tmp, 'check.rmeta') };
}
function stopOne(id) { const s = live[id]; if (!s) return; delete live[id]; try { s.p.kill(); } catch { /* 已退出 */ } }
module.exports = { start, framed, available, send: (id, msg) => { if (live[id]) live[id].write(msg); }, stop: stopOne, stopAll: () => Object.keys(live).forEach(stopOne) };
