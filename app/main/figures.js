'use strict';
// 收集程序产生的图片：matplotlib 后端写进专用文件夹的图，以及程序自己存在代码文件夹里的图片
const fs = require('fs');
const path = require('path');
const P = require('./paths');
const TYPE = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.bmp': 'image/bmp', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ppm': 'image/bmp' };
const MAX = 40e6;
const files = new Map(); // 编号 → 绝对路径。界面只拿到编号
const ids = new Map();
let seq = 0;
const idOf = (f) => { if (!ids.has(f)) { ids.set(f, ++seq); files.set(seq, f); } return ids.get(f); };

/** 开始监视一次运行。report(图) 在有新图或图被刷新时调用；done() 做最后一次清点并停止 */
function watch(runId, cwd, report) {
  const dir = path.join(P.build, 'fig-' + runId); fs.mkdirSync(dir, { recursive: true });
  const seen = new Map(), watchers = [], timers = new Map(); let over = false, started = false, n = 0;
  const check = (d, name) => {
    if (over || !TYPE[path.extname(name).toLowerCase()]) return;
    const f = path.join(d, name);
    let st; try { st = fs.statSync(f); } catch { return; }
    if (!st.isFile() || !st.size || st.size > MAX) return;
    const sig = st.mtimeMs + ':' + st.size; if (seen.get(f) === sig) return;
    seen.set(f, sig); if (started) n++, report({ id: idOf(f), v: Math.round(st.mtimeMs), name: d === dir ? null : name });
  };
  const scan = (d) => { try { fs.readdirSync(d).sort().forEach((n) => check(d, n)); } catch { /* 文件夹被删 */ } };
  scan(cwd); started = true; // 运行前就有的图片不算
  for (const d of [dir, cwd]) {
    try {
      // 写大图时会连续触发，停下 60 毫秒后再读，避免读到半张
      watchers.push(fs.watch(d, (_e, n) => { if (!n) return; const k = d + n; clearTimeout(timers.get(k)); timers.set(k, setTimeout(() => check(d, n), 60)); }).on('error', () => {}));
    } catch { /* 不支持监视时，结束时的清点仍会找到 */ }
  }
  return { dir, done() { watchers.forEach((w) => w.close()); timers.forEach(clearTimeout); scan(dir); scan(cwd); over = true; return n; } };
}

/** PPM（P3、P6）是《Ray Tracing in One Weekend》等教程用的格式，浏览器不认识，转成 BMP */
function ppm(buf) {
  let i = 0; const token = () => {
    for (;;) { while (i < buf.length && buf[i] <= 32) i++; if (buf[i] !== 35) break; while (i < buf.length && buf[i] !== 10) i++; }
    const a = i; while (i < buf.length && buf[i] > 32) i++; return buf.toString('latin1', a, i);
  };
  const kind = token(), w = +token(), h = +token(), max = +token() || 255;
  if (!/^P[36]$/.test(kind) || !(w > 0 && h > 0) || w * h > 5e7) return null;
  const row = (w * 3 + 3) & ~3, out = Buffer.alloc(54 + row * h);
  out.write('BM'); out.writeUInt32LE(out.length, 2); out.writeUInt32LE(54, 10); out.writeUInt32LE(40, 14); out.writeInt32LE(w, 18); out.writeInt32LE(-h, 22); out.writeUInt16LE(1, 26); out.writeUInt16LE(24, 28);
  if (kind === 'P6') i++;
  const wide = kind === 'P6' && max > 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 2; c >= 0; c--) {
    let v; if (kind === 'P3') v = +token(); else if (wide) { v = buf[i] * 256 + (buf[i + 1] || 0); i += 2; } else v = buf[i++];
    out[54 + y * row + x * 3 + c] = Math.max(0, Math.min(255, Math.round(((v || 0) * 255) / max)));
  }
  return out;
}
function response(id) {
  const f = files.get(+id); if (!f) return new Response('', { status: 404 });
  try {
    const ext = path.extname(f).toLowerCase(); let b = fs.readFileSync(f); if (ext === '.ppm') b = ppm(b);
    return b ? new Response(b, { headers: { 'content-type': TYPE[ext], 'cache-control': 'no-store' } }) : new Response('', { status: 415 });
  } catch { return new Response('', { status: 404 }); }
}
module.exports = { watch, response, file: (id) => files.get(+id), ppm };
