'use strict';
const fs = require('fs');
const path = require('path');
const P = require('./paths');
const FILE = path.join(P.data, 'state.json');
const BAK = FILE + '.bak';
let state = null, timer = null;

function load() {
  for (const f of [FILE, BAK]) {
    try { state = JSON.parse(fs.readFileSync(f, 'utf8')); return state; } catch { /* 主文件损坏时读备份 */ }
  }
  return (state = {});
}
function flush() {
  clearTimeout(timer); timer = null;
  if (!state) return;
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(state));
  // 只用能解析的旧文件覆盖备份，避免坏文件把好备份冲掉
  try { JSON.parse(fs.readFileSync(FILE, 'utf8')); fs.copyFileSync(FILE, BAK); } catch { /* 首次写入 */ }
  fs.renameSync(tmp, FILE);
}
function save(next) { state = next; if (!timer) timer = setTimeout(flush, 500); }
module.exports = { load, save, flush, get: () => state || load() };
