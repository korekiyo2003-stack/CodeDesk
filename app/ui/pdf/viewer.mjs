// PDF 阅读页。用 pdf.js 显示，地址栏里的页码随滚动更新，软件据此记住读到哪里。
import * as pdfjsLib from '/_lib/build/pdf.min.mjs';
globalThis.pdfjsLib = pdfjsLib;
const { EventBus, PDFFindController, PDFLinkService, PDFViewer } = await import('/_lib/web/pdf_viewer.mjs');
pdfjsLib.GlobalWorkerOptions.workerSrc = '/_lib/build/pdf.worker.min.mjs';

const $ = (id) => document.getElementById(id), box = $('box');
const where = () => { const m = /^\/([^/]+)(?:\/p\/(\d+))?/.exec(location.pathname); return { id: m[1], page: +(m[2] || 1) }; };
const { id } = where();
const tell = (type, data) => postMessage({ from: 'viewer', type, data }, location.origin);
const bus = new EventBus(), links = new PDFLinkService({ eventBus: bus, externalLinkTarget: 2 }), finder = new PDFFindController({ eventBus: bus, linkService: links });
const viewer = new PDFViewer({ container: box, eventBus: bus, linkService: links, findController: finder, annotationMode: 1, imageResourcesPath: '/_lib/web/images/' });
links.setViewer(viewer);
let zoom = 1, pdf = null, outline = [], ready = false, want = 0;

function fit() { if (!pdf) return; viewer.currentScaleValue = 'page-width'; if (zoom !== 1) viewer.currentScale *= zoom; if (want) viewer.scrollPageIntoView({ pageNumber: want }); }
let rt; new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(fit, 80); }).observe(box);
const url = (n) => `/${id}/p/${n}`;
function showPage(n) { if (document.activeElement !== $('no')) $('no').value = n; $('of').textContent = `/ ${pdf.numPages} 页`; }
/** 主动跳页会留下历史记录，“后退”能回到原来的位置；滚动只更新当前记录 */
function jump(n) { want = 0; n = Math.min(pdf.numPages, Math.max(1, n | 0)); if (n !== viewer.currentPageNumber) history.pushState(null, '', url(n)); viewer.scrollPageIntoView({ pageNumber: n }); }
addEventListener('popstate', () => { if (pdf) viewer.scrollPageIntoView({ pageNumber: where().page }); });
let pt; bus.on('pagechanging', ({ pageNumber: n }) => { showPage(n); if (!ready) return; clearTimeout(pt); pt = setTimeout(() => { if (where().page !== n) history.replaceState(null, '', url(n)); }, 250); });
// 刚打开时会连续调整几次大小，这段时间里始终回到要看的那一页
bus.on('pagesinit', () => { want = Math.min(pdf.numPages, where().page); fit(); setTimeout(() => { want = 0; ready = true; }, 900); $('msg').textContent = ''; showPage(viewer.currentPageNumber); box.focus(); });
const count = ({ matchesCount: m }) => tell('found', { at: m.current, n: m.total }); bus.on('updatefindmatchescount', count); bus.on('updatefindcontrolstate', count);

$('hud').onsubmit = (e) => { e.preventDefault(); jump(+$('no').value); box.focus(); }; $('no').onfocus = () => $('no').select();
$('no').onblur = () => showPage(viewer.currentPageNumber);
addEventListener('keydown', (e) => { if (e.target === $('no') || e.ctrlKey || e.metaKey || e.altKey) return; const d = { ArrowRight: 1, PageDown: 1, ArrowLeft: -1, PageUp: -1 }[e.key]; if (d) { e.preventDefault(); viewer.scrollPageIntoView({ pageNumber: Math.min(pdf.numPages, Math.max(1, viewer.currentPageNumber + d)) }); } });
addEventListener('message', ({ source, data: d }) => {
  if (source !== window || !d || d.from !== 'desk') return;
  if (d.cmd === 'paper') document.documentElement.dataset.paper = d.paper;
  else if (d.cmd === 'zoom') { zoom = d.f; fit(); }
  else if (d.cmd === 'page') jump(d.n);
  else if (d.cmd === 'goto' && outline[d.i]) jump(outline[d.i].p);
  else if (d.cmd === 'find') bus.dispatch('find', { source: null, type: d.again ? 'again' : '', query: d.text, caseSensitive: false, entireWord: false, highlightAll: true, findPrevious: d.back, matchDiacritics: false });
});

/** 目录 → [{ t 标题, p 页码, d 层级 }] */
async function readOutline() {
  const flat = []; const walk = (xs, d) => { for (const x of xs || []) { if (flat.length < 1500) flat.push({ t: (x.title || '').replace(/[\0-\x1f]/g, ' ').trim(), dest: x.dest, d }); if (d < 4) walk(x.items, d + 1); } };
  walk(await pdf.getOutline().catch(() => null), 0);
  const out = await Promise.all(flat.map(async (x) => {
    try { const dest = typeof x.dest === 'string' ? await pdf.getDestination(x.dest) : x.dest; const r = dest && dest[0]; const i = typeof r === 'object' && r ? await pdf.getPageIndex(r) : r; return Number.isInteger(i) && x.t ? { t: x.t.slice(0, 120), p: i + 1, d: x.d } : null; } catch { return null; }
  }));
  return out.filter(Boolean);
}
try {
  const task = pdfjsLib.getDocument({ url: '/_f/' + id, cMapUrl: '/_lib/cmaps/', cMapPacked: true, standardFontDataUrl: '/_lib/standard_fonts/', wasmUrl: '/_lib/wasm/', iccUrl: '/_lib/iccs/', disableAutoFetch: true, disableStream: true, rangeChunkSize: 262144, isEvalSupported: false });
  task.onPassword = (give, why) => { const f = document.createElement('form'), i = document.createElement('input'), b = document.createElement('button'); i.type = 'password'; b.textContent = '打开'; f.append(why === 2 ? '密码不对，请再输入一次 ' : '这份 PDF 有密码 ', i, ' ', b); f.onsubmit = (e) => { e.preventDefault(); $('msg').textContent = '正在打开'; give(i.value); }; $('msg').replaceChildren(f); i.focus(); };
  pdf = await task.promise; viewer.setDocument(pdf); links.setDocument(pdf);
  const [meta, o] = await Promise.all([pdf.getMetadata().catch(() => null), readOutline()]); outline = o;
  document.title = (meta && meta.info && meta.info.Title) || 'PDF';
  tell('pdf', { id, pages: pdf.numPages, outline }); tell('outline', { url: location.href, heads: outline.map((x, i) => ({ i, l: x.d + 1, t: `${x.t}　${x.p}` })), blocks: [] });
} catch (e) { $('msg').textContent = `这份 PDF 没有打开。${e.message}`; }
