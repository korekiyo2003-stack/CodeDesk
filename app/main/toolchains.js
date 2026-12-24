'use strict';
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const P = require('./paths');
const store = require('./store');
const os = require('os');
const { isWin, isMac } = P;
let clt = true; // Mac 命令行工具是否已装；没装时 /usr/bin/gcc 只是会弹安装窗口的占位程序，不能去运行
const exe = (n) => (isWin ? n + '.exe' : n);

function binDirs() {
  const d = [path.join(P.tools, 'w64devkit', 'bin'), path.join(P.tools, 'rust', 'bin'), path.join(P.tools, 'python', isWin ? '' : 'bin')];
  // 从访达启动的程序拿不到终端里的 PATH，这里补上常见位置
  if (isMac) d.push(path.join(os.homedir(), '.cargo', 'bin'), '/opt/homebrew/bin', '/usr/local/bin');
  return d.filter((x) => fs.existsSync(x));
}
function env(extra = {}) {
  const e = { ...process.env };
  const key = Object.keys(e).find((k) => k.toLowerCase() === 'path') || 'PATH';
  const sel = selected();
  const py = sel.python ? [path.dirname(sel.python)] : [];
  e[key] = [...binDirs(), ...py, e[key] || ''].join(path.delimiter);
  delete e.ELECTRON_RUN_AS_NODE;
  return Object.assign(e, {
    TMP: P.tmp, TEMP: P.tmp, TMPDIR: P.tmp,
    PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8', PYTHONUNBUFFERED: '1',
    PIP_CACHE_DIR: path.join(P.cache, 'pip'), CARGO_HOME: path.join(P.cache, 'cargo'),
    TORCH_HOME: path.join(P.cache, 'torch'), HF_HOME: path.join(P.cache, 'huggingface'),
  }, extra);
}
function run(file, args, opt = {}) {
  return new Promise((res) => {
    execFile(file, args, { timeout: 15000, windowsHide: true, env: opt.env || process.env, maxBuffer: 4e6 }, (err, so, se) =>
      res({ ok: !err, out: String(so || ''), err: String(se || (err && err.message) || '') }));
  });
}
async function which(name) {
  const e = env();
  const key = Object.keys(e).find((k) => k.toLowerCase() === 'path');
  for (const d of e[key].split(path.delimiter)) {
    if (!d) continue;
    if (isMac && !clt && d === '/usr/bin') continue;
    const f = path.join(d, exe(name));
    try { if (fs.statSync(f).isFile()) return f; } catch { /* 该目录没有 */ }
  }
  return null;
}
async function version(file, re) {
  if (!file) return null;
  const r = await run(file, ['--version'], { env: env() });
  if (!r.ok) return null;
  const m = (r.out + r.err).match(re);
  return m ? m[1] : (r.out || r.err).split('\n')[0].trim();
}

// Mac 上的 gcc 其实是 Apple clang，如实显示
async function ccVersion(f) {
  if (!f) return null;
  const r = await run(f, ['--version'], { env: env() });
  const m = r.out.match(/clang version ([\d.]+)/);
  if (m) return `Clang ${m[1]}`;
  const g = r.out.match(/\) ([\d.]+)/);
  return r.ok ? `GCC ${g ? g[1] : ''}`.trim() : null;
}

function pythonCandidates() {
  const set = new Set();
  const push = (f) => { try { if (f && fs.statSync(f).isFile()) set.add(path.normalize(f)); } catch { /* 不存在 */ } };
  const inDir = (d) => { push(path.join(d, isWin ? 'python.exe' : 'bin/python3')); if (isWin) push(path.join(d, 'Scripts', 'python.exe')); };
  const s = (store.get().settings) || {};
  push(s.pythonPath); push(s.torchPath);
  inDir(P.venv); inDir(path.join(P.tools, 'python'));
  for (const d of (process.env.PATH || process.env.Path || '').split(path.delimiter)) {
    if (!d || /WindowsApps/i.test(d) || (isMac && !clt && d === '/usr/bin')) continue; // WindowsApps 里的 python.exe 是应用商店占位程序
    push(path.join(d, isWin ? 'python.exe' : 'python3'));
  }
  if (isMac) {
    const h = os.homedir(), kids = (d) => { try { return fs.readdirSync(d).map((n) => path.join(d, n)); } catch { return []; } };
    for (const d of ['/opt/homebrew/bin', '/usr/local/bin']) for (const f of kids(d)) if (/\/python3(\.\d+)?$/.test(f)) push(f);
    for (const d of [...kids('/Library/Frameworks/Python.framework/Versions'), ...kids(path.join(h, '.pyenv/versions')), ...['miniconda3', 'anaconda3', 'miniforge3'].flatMap((n) => [path.join(h, n), ...kids(path.join(h, n, 'envs'))])]) inDir(d);
  }
  if (isWin) {
    const roots = [];
    for (const L of 'CDEFGH') for (const r of ['', 'Programs', 'Program Files', 'venvs', 'envs', 'Apps', 'anaconda3\\envs', 'miniconda3\\envs']) roots.push(path.join(`${L}:\\`, r));
    if (process.env.LOCALAPPDATA) roots.push(path.join(process.env.LOCALAPPDATA, 'Programs', 'Python'));
    if (process.env.USERPROFILE) roots.push(process.env.USERPROFILE, path.join(process.env.USERPROFILE, 'anaconda3', 'envs'), path.join(process.env.USERPROFILE, 'miniconda3', 'envs'));
    const like = /python|conda|env|torch/i;
    const walk = (d, depth) => {
      let es; try { es = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
      for (const e of es) {
        if (!e.isDirectory()) continue;
        const parentIsEnvs = /envs?$/i.test(d);
        if (!parentIsEnvs && !like.test(e.name)) continue;
        const sub = path.join(d, e.name);
        inDir(sub);
        if (depth > 0) walk(sub, depth - 1);
      }
    };
    roots.forEach((r) => walk(r, 1));
  }
  // 同一个解释器常有多个名字（python3 与 python3.13），只留一个；虚拟环境不能按真实路径合并
  const seen = new Set();
  return [...set].filter((f) => { const id = fs.existsSync(path.join(path.dirname(f), '..', 'pyvenv.cfg')) || isWin ? f : fs.realpathSync(f); return !seen.has(id) && seen.add(id); });
}
const PROBE = `
import sys,json,importlib.metadata as m
def v(n):
    try: return m.version(n)
    except Exception: return None
print(json.dumps({"v":sys.version.split()[0],"venv":sys.prefix!=sys.base_prefix,"torch":v("torch"),"tv":v("torchvision"),"np":v("numpy"),"mpl":v("matplotlib")}))`;

let cache = null;
async function detect() {
  if (isMac) clt = (await run('/usr/bin/xcode-select', ['-p'])).ok;
  const [gcc, gxx, rustc, cargo] = await Promise.all(['gcc', 'g++', 'rustc', 'cargo'].map(which));
  const [vc, vx, vr, vg] = await Promise.all([ccVersion(gcc), ccVersion(gxx), version(rustc, /rustc ([\d.]+)/), version(cargo, /cargo ([\d.]+)/)]);
  const pys = (await Promise.all(pythonCandidates().map(async (f) => {
    const r = await run(f, ['-I', '-c', PROBE]);
    try { return { path: f, ...JSON.parse(r.out) }; } catch { return null; }
  }))).filter(Boolean);
  let gpu = null;
  const smi = await run(isWin ? 'nvidia-smi.exe' : 'nvidia-smi', []);
  if (smi.ok) {
    const name = await run(isWin ? 'nvidia-smi.exe' : 'nvidia-smi', ['--query-gpu=name,memory.total', '--format=csv,noheader']);
    gpu = { name: name.out.trim().split('\n')[0], cuda: (smi.out.match(/CUDA[^:]*Version:\s*([\d.]+)/) || [])[1] || null };
  }
  if (isMac && process.arch === 'arm64') gpu = { name: 'Apple GPU', mps: true };
  cache = { gcc: vc && { path: gcc, v: vc }, gxx: vx && { path: gxx, v: vx }, rustc: rustc && { path: rustc, v: vr, sysroot: rustc && (await run(rustc, ['--print', 'sysroot'], { env: env() })).out.trim() }, cargo: cargo && { path: cargo, v: vg }, pythons: pys, gpu, clt, home: P.home };
  return { ...cache, selected: selected() };
}
function selected() {
  const s = store.get().settings || {};
  const pys = (cache && cache.pythons) || [];
  const has = (p) => p && pys.some((x) => x.path === p);
  const cmp = (a, b) => b.v.localeCompare(a.v, undefined, { numeric: true });
  const base = pys.filter((x) => !x.venv).sort(cmp)[0] || pys[0];
  const own = pys.find((x) => x.torch && x.path.startsWith(P.venv));
  const tor = own || pys.filter((x) => x.torch).sort((a, b) => b.torch.localeCompare(a.torch, undefined, { numeric: true }))[0];
  return {
    python: has(s.pythonPath) ? s.pythonPath : base ? base.path : null,
    torch: has(s.torchPath) && pys.find((x) => x.path === s.torchPath).torch ? s.torchPath : tor ? tor.path : null,
  };
}
// PyTorch 安装命令：独立虚拟环境，不碰其他项目的 Python
function torchPlan() {
  const base = (cache.pythons || []).filter((x) => !x.venv && /^3\.1[0-4]\./.test(x.v)).sort((a, b) => b.v.localeCompare(a.v, undefined, { numeric: true }))[0];
  if (!base) return { error: '没有找到 Python 3.10 到 3.14。请先从 python.org 安装，再点重新检测。' };
  if (isMac && process.arch !== 'arm64') return { error: '新版 PyTorch 只支持 Apple 芯片的 Mac。' };
  const major = parseInt((cache.gpu && cache.gpu.cuda) || '0', 10);
  const ch = isMac ? 'mps' : major >= 13 ? 'cu132' : major === 12 ? 'cu126' : 'cpu';
  const vpy = path.join(P.venv, isWin ? 'Scripts\\python.exe' : 'bin/python3');
  return {
    channel: ch, base: base.path, steps: [
      [base.path, ['-m', 'venv', P.venv]],
      [vpy, ['-m', 'pip', 'install', '--upgrade', 'pip']],
      [vpy, ['-m', 'pip', 'install', 'torch', 'torchvision', ...(isMac ? [] : ['--index-url', `https://download.pytorch.org/whl/${ch}`])]],
      [vpy, ['-m', 'pip', 'install', 'numpy', 'matplotlib', 'pandas', 'requests', 'ipython', 'scipy']],
      // 《动手学深度学习》配套库。它声明的依赖版本太旧，所以跳过依赖，用上面装好的新版
      [vpy, ['-m', 'pip', 'install', '--no-deps', 'd2l==1.0.3']],
    ],
  };
}
module.exports = { detect, env, selected, torchPlan, get: () => cache, run };
