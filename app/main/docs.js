'use strict';
// 阅读器里的本地资料：doc://book/<编号>/p/<页> 是 PDF 阅读页，doc://<编号>/<文件> 是离线网页。
// 只提供资料清单里登记过的文件，教程网站读不到这里的内容。
const fs = require('fs');
const path = require('path');
const { Readable } = require('stream');
const L = require('./library');
const UI = path.join(__dirname, '..', 'ui');
const TYPES = { '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif', '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf', '.mp4': 'video/mp4', '.webm': 'video/webm', '.pdf': 'application/pdf', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8', '.xml': 'application/xml' };
const none = (status = 404) => new Response('', { status });

/** 支持分段读取：几百 MB 的扫描版教材只读用到的部分 */
function file(f, req, extra = {}) {
  let st; try { st = fs.statSync(f); } catch { return none(); }
  if (st.isDirectory()) return file(path.join(f, 'index.html'), req, extra);
  const headers = { 'content-type': TYPES[path.extname(f).toLowerCase()] || 'application/octet-stream', 'accept-ranges': 'bytes', ...extra };
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') || ''); let a = 0, b = st.size - 1, status = 200;
  if (m && (m[1] || m[2])) {
    if (m[1]) { a = +m[1]; if (m[2]) b = Math.min(b, +m[2]); } else a = Math.max(0, st.size - +m[2]);
    if (a > b) return new Response('', { status: 416, headers: { 'content-range': `bytes */${st.size}` } });
    status = 206; headers['content-range'] = `bytes ${a}-${b}/${st.size}`;
  }
  headers['content-length'] = String(st.size ? b - a + 1 : 0);
  if (req.method === 'HEAD' || !st.size) return new Response(null, { status, headers });
  return new Response(Readable.toWeb(fs.createReadStream(f, { start: a, end: b })), { status, headers });
}
const inside = (root, rel) => { const f = path.normalize(path.join(root, rel)); return f === root || f.startsWith(root + path.sep) ? f : null; };
const CSP = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data: blob:; worker-src 'self' blob:; connect-src 'self'";
/** 资料文件本身。封面缩略图由主界面自己画，也从这里读 */
const book = (id, req) => { const b = L.item(id); return b && b.kind === 'pdf' ? file(b.file, req) : none(); };
function handler(req) {
  let u, rel; try { u = new URL(req.url); rel = decodeURIComponent(u.pathname).replace(/^\/+/, ''); } catch { return none(400); }
  if (u.host === 'book') {
    if (rel.startsWith('_v/')) { const f = inside(path.join(UI, 'pdf'), rel.slice(3)); return f ? file(f, req) : none(403); }
    if (rel.startsWith('_lib/')) { const f = inside(path.join(UI, 'vendor', 'pdfjs'), rel.slice(5)); return f ? file(f, req) : none(403); }
    if (rel.startsWith('_f/')) return book(rel.slice(3), req);
    const b = L.item(rel.split('/')[0]); if (!b || b.kind !== 'pdf') return none();
    return file(path.join(UI, 'pdf', 'viewer.html'), req, { 'content-security-policy': CSP });
  }
  const b = L.item(u.host); if (!b || b.kind !== 'html') return none();
  const f = inside(path.dirname(b.file), rel || path.basename(b.file)); return f ? file(f, req) : none(403);
}
module.exports = { handler, book };
