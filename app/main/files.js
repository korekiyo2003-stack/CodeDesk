'use strict';
const fs = require('fs');
const path = require('path');
const { shell } = require('electron');
const P = require('./paths');
const NAME = /^[A-Za-z0-9_][\w.-]{0,60}\.(py|c|cpp|h|hpp|rs|txt|csv|json|md)$/;
const SEG = /^[A-Za-z0-9_][\w.-]{0,90}$/;

function dirOf(key) {
  const seg = String(key).split('/');
  if (seg.length !== 2 || !seg.every((s) => SEG.test(s))) throw new Error('文件夹名不合法');
  return path.join(P.workspace, ...seg);
}
function fileOf(key, name) {
  if (!NAME.test(name)) throw new Error('文件名只能用英文字母、数字、下划线、点和短横，扩展名限 py c cpp h hpp rs txt csv json md');
  return path.join(dirOf(key), name);
}
function list(key) {
  const d = dirOf(key);
  if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isFile() && NAME.test(e.name) && e.name !== 'notes.md').map((e) => e.name).sort();
}
function read(key, name) { const f = fileOf(key, name); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null; }
function write(key, name, text) { const f = fileOf(key, name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); return f; }
function rename(key, a, b) {
  const to = fileOf(key, b);
  if (fs.existsSync(to)) throw new Error(`${b} 已存在`);
  fs.renameSync(fileOf(key, a), to);
}
async function trash(key, name) { await shell.trashItem(fileOf(key, name)); }
/** 所有章节的笔记，按修改时间从新到旧 */
function notes() {
  const out = []; const ls = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name); } catch { return []; } };
  for (const a of ls(P.workspace)) for (const b of ls(path.join(P.workspace, a))) {
    const f = path.join(P.workspace, a, b, 'notes.md');
    try { const text = fs.readFileSync(f, 'utf8'); if (text.trim()) out.push({ key: `${a}/${b}`, text, t: fs.statSync(f).mtimeMs }); } catch { /* 这一章没有笔记 */ }
  }
  return out.sort((x, y) => y.t - x.t);
}
module.exports = { notes, dirOf, fileOf, list, read, write, rename, trash };
