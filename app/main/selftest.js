'use strict';
const F = require('./files');
const R = require('./runner');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const LSP = require('./lsp');
const D = require('./debug');
const T = require('./toolchains');
const L = require('./library');
// 每门语言用一段会用到标准库、标准输入和中文输出的小程序，确认“编译 → 运行 → 输出”整条链路
const CASES = [
  ['Python', 'main.py', false, 'import sys\nn = int(input())\nprint("平方和", sum(i * i for i in range(1, n + 1)))\n', '4\n', '平方和 30'],
  ['C', 'main.c', false, '#include <stdio.h>\n#include <stdlib.h>\nint main(void) {\n    int n; if (scanf("%d", &n) != 1) return 1;\n    int *a = malloc(sizeof *a * (size_t)n); if (!a) return 1;\n    long s = 0; for (int i = 0; i < n; i++) { a[i] = (i + 1) * (i + 1); s += a[i]; }\n    free(a); printf("平方和 %ld\\n", s); return 0;\n}\n', '4\n', '平方和 30'],
  ['C++', 'main.cpp', false, '#include <iostream>\n#include <numeric>\n#include <ranges>\n#include <vector>\nint main() {\n    int n; std::cin >> n; std::vector<int> v(n); std::iota(v.begin(), v.end(), 1);\n    int s = 0; for (int x : v | std::views::transform([](int x) { return x * x; })) s += x;\n    std::cout << "平方和 " << s << "\\n";\n}\n', '4\n', '平方和 30'],
  ['Rust', 'main.rs', false, 'use std::io;\nfn main() {\n    let mut s = String::new();\n    io::stdin().read_line(&mut s).unwrap();\n    let n: u32 = s.trim().parse().unwrap();\n    println!("平方和 {}", (1..=n).map(|x| x * x).sum::<u32>());\n}\n', '4\n', '平方和 30'],
  ['PyTorch', 'torch_main.py', true, 'import torch\nn = int(input())\ndev = "cuda" if torch.cuda.is_available() else "mps" if torch.backends.mps.is_available() else "cpu"\nx = torch.arange(1., n + 1, device=dev, requires_grad=True)\ny = (x ** 2).sum(); y.backward()\nassert torch.equal(x.grad, 2 * x)\nimport sys; print(torch.__version__, dev, file=sys.stderr)\nprint("平方和", int(y))\n', '4\n', '平方和 30'],
];
// 智能提示：打开一段带错误的代码，要求语言服务报出这个错误，并且能找到标准库
const LIVE = [
  ['提示 Python', 'python', 'main.py', 'python', 'import os\nprint(os.getcwd(), nope)\n', /"nope" is not defined/],
  ['提示 C++', 'c', 'main.cpp', 'cpp', '#include <vector>\n#include <iostream>\nint main() {\n    std::vector<int> v{1};\n    v.nope();\n}\n', /no member named 'nope'/i],
  ['提示 Rust', 'rust', 'main.rs', 'rust', 'fn main() {\n    let v: Vec<i32> = Vec::new();\n    v.nope();\n}\n', /nope/],
];
function live(key, [label, id, name, lang, code, want]) {
  // 盘符写成编辑器用的形式（d%3A），和实际使用时一致
  const t0 = Date.now(), file = F.write(key, name, code).replace(/^[A-Z]:/, (d) => d.toLowerCase()), uri = pathToFileURL(file).href.replace(/^file:\/\/\/([a-z]):/i, (_m, d) => `file:///${d.toLowerCase()}%3A`), seen = []; let n = 1, i = null, end;
  const done = new Promise((r) => (end = (ok, detail) => { LSP.stop(id); r({ label, ok, ms: Date.now() - t0, detail }); }));
  const say = (m) => LSP.send(id, { jsonrpc: '2.0', ...m });
  const conf = () => (id === 'rust' ? { linkedProjects: [{ sysroot: i.sysroot, sysroot_src: i.rustSrc || undefined, crates: [{ root_module: file, edition: '2024', deps: [], cfg: [] }] }], check: { overrideCommand: [i.rustc, '--edition', '2024', '--error-format=json', '--emit=metadata', '-o', i.nul, '$saved_file'] }, cargo: { buildScripts: { enable: false } }, procMacro: { enable: false } } : { pythonPath: i.python });
  const timer = setTimeout(() => end(false, '60 秒内没有报出预期的错误。收到：' + (seen.join('；') || '无')), 60000);
  const got = ({ msg: m, exit }) => {
    if (exit) { clearTimeout(timer); return end(false, '语言服务启动后退出'); }
    if (m.method && m.id != null) return say({ id: m.id, result: m.method === 'workspace/configuration' ? m.params.items.map((x) => (x.section === 'python.analysis' ? {} : conf())) : null });
    if (m.id === 1) {
      say({ method: 'initialized', params: {} });
      if (id === 'c') say({ method: 'workspace/didChangeConfiguration', params: { settings: { compilationDatabaseChanges: { [file]: { workingDirectory: path.dirname(file), compilationCommand: [i.gxx, i.clang ? '-std=c++2b' : '-std=c++23', file] } } } } });
      say({ method: 'textDocument/didOpen', params: { textDocument: { uri, languageId: lang, version: 1, text: code } } });
      if (id === 'rust') n = setTimeout(() => say({ method: 'textDocument/didSave', params: { textDocument: { uri } } }), 6000);
    } else if (m.method === 'textDocument/publishDiagnostics') { const ms = m.params.diagnostics.map((d) => d.message); seen.splice(0, 9, ...ms); if (ms.some((x) => want.test(x))) { clearTimeout(timer); clearTimeout(n); const lost = ms.find((x) => /file not found|could not be resolved/.test(x)); end(!lost, lost || ''); } }
  };
  LSP.start(id, got).then((r) => { if (!r) { clearTimeout(timer); return end(false, '没有安装，重新运行一次安装命令即可补上'); } i = r; say({ id: 1, method: 'initialize', params: { processId: process.pid, rootUri: i.root, initializationOptions: id === 'rust' ? conf() : {}, capabilities: { workspace: { configuration: true }, textDocument: { synchronization: { didSave: true }, publishDiagnostics: {} } } } }); });
  return done;
}
// 调试：停在断点，读出变量的值
const DEBUG = [
  ['调试 Python', 'dbg.py', 'x = 41\nx += 1\nprint(x)\n', 2, 'x', '41'],
  ['调试 C++', 'dbg.cpp', '#include <iostream>\n#include <vector>\nint main() {\n    std::vector<int> v{7, 41};\n    int x = v[1];\n    std::cout << x;\n}\n', 6, 'v[1]', '41'],
  ['调试 Rust', 'dbg.rs', 'fn main() {\n    let v = vec![7, 41];\n    let x: i32 = v[1];\n    println!("{x}");\n}\n', 4, 'v[1]', '41'],
];
async function debug(key, [label, name, code, line, expression, want]) {
  const t0 = Date.now(); F.write(key, name, code);
  return new Promise((res) => {
    const end = (ok, detail) => { clearTimeout(timer); R.stop(); setTimeout(() => res({ label, ok, ms: Date.now() - t0, detail }), 900); }, timer = setTimeout(() => end(false, '60 秒内没有停在断点。' + log), 60000); let log = '';
    R.run({ key, name, cols: 80, rows: 20, debug: { [name]: [line] } }, async (type, d) => {
      if (type === 'data') log = (log + d).slice(-2000);
      if (type === 'exit') end(false, d.error || '程序没有停在断点就结束了。' + log);
      if (type !== 'debug' || d.event !== 'stopped') return;
      const st = await D.request('stackTrace', { threadId: d.body.threadId }), f = st.success && st.body.stackFrames[0], v = f && (await D.request('evaluate', { expression, frameId: f.id, context: 'watch' }));
      end(!!v && v.success && v.body.result === want, v && v.success && v.body.result === want ? '' : '读不到变量：' + JSON.stringify(v || st).slice(0, 300));
    });
  });
}
module.exports = async function selftest() {
  const key = 'selftest/run'; const res = [];
  for (const [label, name, torch, code, input, want] of CASES) {
    F.write(key, name, code);
    const r = await R.test({ key, name, torch, limit: 90000, cases: [{ in: input, out: want }] });
    const c = r.results && r.results[0];
    res.push({ label, ok: !!c && c.status === 'pass', ms: c ? Math.round(c.ms) : 0, detail: r.error || r.compileLog || (c && c.status !== 'pass' ? [c.status, c.hint, c.err, c.out].filter(Boolean).join('\n') : c && c.err.trim()) || '' });
  }
  for (const c of DEBUG) if (c[1] !== 'dbg.py' || T.selected().python) res.push(await debug(key, c));
  for (const c of LIVE) res.push(await live(key, c));
  L.load(); const b = L.blender();
  if (b) { F.write(key, 'scene.py', 'import bpy\nprint("平方和", sum(i * i for i in range(1, int(input()) + 1)))\n'); const r = await R.test({ key, name: 'scene.py', limit: 120000, cases: [{ in: '4\n', out: '' }] }), c = r.results && r.results[0]; res.push({ label: 'Blender', ok: !!c && /平方和 30/.test(c.out), ms: c ? Math.round(c.ms) : 0, detail: c && /平方和 30/.test(c.out) ? b : r.error || (c && (c.err || c.out).slice(-600)) || '' }); }
  await new Promise((r) => setTimeout(r, 900)); // 等语言服务和调试的程序放开文件
  fs.rmSync(F.dirOf(key).replace(/run$/, ''), { recursive: true, force: true });
  return res;
};
