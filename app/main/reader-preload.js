'use strict';
// 注入到教程页面：在每个代码块上加“放进编辑器”按钮，并提取本页大纲。只读取页面，不执行页面给的代码。
const { ipcRenderer } = require('electron');
let blocks = [], heads = [], lastSent = '';
// 这个网站按系统语言在英文和日文之间自动跳转。目录列的是英文版，所以默认英文；在网站上自己选过语言时以选的为准
if (location.host === 'vrm-addon-for-blender.info') { const k = 'vrm-format-auto-redirection-target-locale'; try { if (!localStorage.getItem(k)) localStorage.setItem(k, 'en-us'); } catch { /* 存不了就由网站决定 */ } }
// 本地 PDF 阅读页是软件自己的页面，用消息和它通信。教程网站没有这条通道
const PDF = location.protocol === 'doc:' && location.host === 'book';

const LANG = [[/(^|[\s-])(py|python3?|pycon|ipython3?)($|\s)/i, 'python'], [/(^|[\s-])(rust|rs)([\s,]|$)/i, 'rust'], [/(^|[\s-])(cpp|c\+\+|cxx|cc)($|\s)/i, 'cpp'], [/(^|[\s-])c($|\s)/i, 'c']];
function langOf(pre) {
  let s = '';
  for (let n = pre.querySelector('code') || pre, i = 0; n && i < 5; n = n.parentElement, i++) s += ' ' + (n.getAttribute('class') || '') + ' ' + (n.getAttribute('data-language') || n.getAttribute('data-lang') || '');
  for (const [re, l] of LANG) if (re.test(s.replace(/language-|lang-|highlight-|brush:/g, ' '))) return l;
  const t = pre.textContent;
  if (/^\s*#include\s*[<"]/m.test(t)) return /std::|iostream|<vector>|<string>|<memory>|namespace|template\s*</.test(t) ? 'cpp' : 'c';
  if (/\bfn \w+\s*[(<]|\blet mut\b|println!\(/.test(t)) return 'rust';
  if (/^>>> |^\s*(def|import|from) \w+/m.test(t)) return 'python';
  return null;
}
function codeOf(pre) {
  const src = pre.querySelector('code') || pre;
  const raw = src.getAttribute('data-raw-code'); // beatai.org 自带未高亮的原文
  if (raw) return raw.replace(/\r/g, '').trimEnd() + '\n';
  const c = src.cloneNode(true);
  // boring 是 mdBook 折叠起来的上下文代码，保留它才能编译；行号与复制按钮去掉
  c.querySelectorAll('.sd-send,button,.linenos,.lineno,.gutter,.line-numbers-rows,.hljs-ln-numbers,[aria-hidden="true"]').forEach((n) => n.remove());
  c.querySelectorAll('br').forEach((n) => n.replaceWith('\n'));
  let t = c.textContent.replace(/\u00a0/g, ' ').replace(/\u200b/g, '').replace(/\r/g, '');
  if (/^(>>>|In \[\d+\]:) ?/m.test(t)) t = t.split('\n').filter((l) => /^(>>>|\.\.\.|In \[\d+\]:)/.test(l)).map((l) => l.replace(/^(>>>|\.\.\.|In \[\d+\]:) ?/, '')).join('\n');
  return t.replace(/^\n+/, '').trimEnd() + '\n';
}
const CSS = `:host{all:initial;position:absolute;right:6px;bottom:6px;z-index:9}
button{all:unset;box-sizing:border-box;cursor:pointer;font:600 12px/1 Bahnschrift,"Microsoft YaHei UI",system-ui,sans-serif;color:#fff;background:#14212b;padding:7px 11px;border-radius:3px;opacity:.55;transition:opacity .15s,background .15s}
button:hover,button:focus-visible{opacity:1;background:#0b6e4f}button:focus-visible{outline:2px solid #ffc400;outline-offset:2px}
button.ok{opacity:1;background:#0b6e4f}`;
function isCode(pre) {
  if (pre.parentElement && pre.parentElement.closest('pre')) return false;
  const t = pre.textContent.trim();
  return t.length > 3 && pre.offsetParent !== null;
}
function decorate(pre) {
  if (pre.dataset.sd) return;
  pre.dataset.sd = '1';
  const box = document.createElement('span'); box.className = 'sd-send';
  const root = box.attachShadow({ mode: 'closed' });
  const st = new CSSStyleSheet(); 
  st.replaceSync(CSS);
  try { root.adoptedStyleSheets = [st]; } catch { const s = document.createElement('style'); s.textContent = CSS; root.append(s); }
  const b = document.createElement('button'); b.textContent = '放进编辑器'; b.title = '把这段代码放到右侧编辑器';
  b.addEventListener('click', (e) => {
    e.preventDefault(); e.stopPropagation();
    ipcRenderer.send('page:code', { code: codeOf(pre), lang: langOf(pre) });
    b.textContent = '已放入右侧'; b.className = 'ok';
    setTimeout(() => { b.textContent = '放进编辑器'; b.className = ''; }, 1400);
  });
  root.append(b);
  const host = pre.parentElement && /^(DIV|FIGURE)$/.test(pre.parentElement.tagName) && pre.parentElement.querySelectorAll('pre').length === 1 ? pre.parentElement : pre;
  if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
  host.append(box);
}
function scan() {
  const pres = [...document.querySelectorAll('pre')].filter(isCode);
  pres.forEach(decorate);
  blocks = pres;
  // 有的站点导航栏也叫 content，所以取第一个真的含有标题的正文容器
  const main = [...document.querySelectorAll('main article, article, main, [role=main], .markdown-body, #content, .content')].find((e) => e.querySelector('h1,h2,h3,h4')) || document.body;
  heads = [...main.querySelectorAll('h1,h2,h3,h4')].filter((h) => h.offsetParent !== null && h.textContent.trim());
  const text = (h) => { const c = h.cloneNode(true); c.querySelectorAll('.headerlink,.anchor,button,svg').forEach((n) => n.remove()); return c.textContent.replace(/[¶#]\s*$/, '').trim().replace(/\s+/g, ' ').slice(0, 90); };
  const data = { url: location.href, heads: heads.slice(0, 200).map((h, i) => ({ i, l: +h.tagName[1], t: text(h) })), blocks: blocks.slice(0, 200).map((p, i) => { const c = codeOf(p); return { i, lang: langOf(p), n: c.trimEnd().split('\n').length, code: c.slice(0, 60000) }; }) };
  const j = JSON.stringify(data);
  if (j !== lastSent) { lastSent = j; ipcRenderer.send('page:outline', data); }
}
let t = null;
const later = () => { clearTimeout(t); t = setTimeout(scan, 350); };
// 有的站点（beatai.org）滚动发生在内部容器里，因此同时记录窗口与最大的滚动容器
function scroller() {
  const d = document.scrollingElement;
  if (d && d.scrollHeight > innerHeight + 50) return d;
  let best = d, area = 0;
  for (const e of document.querySelectorAll('main,article,section,div')) if (e.scrollHeight > e.clientHeight + 200 && /auto|scroll/.test(getComputedStyle(e).overflowY) && e.clientWidth * e.clientHeight > area) { best = e; area = e.clientWidth * e.clientHeight; }
  return best;
}
let st = null;
/** 页面背景是否已经是深色 */
function isDark() {
  for (const e of [document.body, document.documentElement]) {
    const m = e && /rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)/.exec(getComputedStyle(e).backgroundColor);
    if (m && m[4] !== '0') return 0.3 * m[1] + 0.59 * m[2] + 0.11 * m[3] < 110;
  }
  return false;
}
addEventListener('DOMContentLoaded', () => {
  if (PDF) {
    addEventListener('message', (e) => { if (e.source !== window || !e.data || e.data.from !== 'viewer') return; const { type, data } = e.data; if (type === 'pdf') ipcRenderer.send('page:pdf', data); else if (type === 'found') ipcRenderer.send('page:found', data); else if (type === 'outline') ipcRenderer.send('page:outline', data); });
    return;
  }
  let was = null; const look = () => { const d = isDark(); if (d !== was) { was = d; ipcRenderer.send('page:dark', d); } };
  look(); addEventListener('load', () => { look(); setTimeout(look, 1200); });
  scan();
  new MutationObserver(later).observe(document.body, { childList: true, subtree: true });
  addEventListener('scroll', () => { clearTimeout(st); st = setTimeout(() => { const s = scroller(); if (s) ipcRenderer.send('page:scroll', s.scrollTop); }, 400); }, { capture: true, passive: true });
  addEventListener('click', later, true); // 切换语言标签后，重新识别可见代码块
});
ipcRenderer.on('reader:pdf', (_e, d) => { if (PDF) postMessage({ from: 'desk', ...d }, location.origin); });
ipcRenderer.on('reader:goto', (_e, i) => { if (PDF) return postMessage({ from: 'desk', cmd: 'goto', i }, location.origin); if (heads[i]) heads[i].scrollIntoView({ behavior: 'smooth', block: 'start' }); });
ipcRenderer.on('reader:block', (_e, i) => { if (blocks[i]) blocks[i].scrollIntoView({ behavior: 'smooth', block: 'center' }); });
ipcRenderer.on('reader:scrollTo', (_e, y) => {
  if (PDF) return;
  let n = 0; // 单页应用内容晚到，重试几次
  const go = () => { const s = scroller(); if (!s) return; s.scrollTop = y; if (Math.abs(s.scrollTop - y) > 4 && n++ < 12) setTimeout(go, 250); };
  go();
});
