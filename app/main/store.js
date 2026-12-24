'use strict';
// 存成 JSON 的数据：先写临时文件再改名，并留一份上次的备份，断电或写到一半也不会丢
const fs = require('fs');
const path = require('path');
const P = require('./paths');

function open(name, empty) {
  const file = path.join(P.data, name), bak = file + '.bak';
  let data = null, timer = null;
  function load() {
    for (const f of [file, bak]) {
      try { data = JSON.parse(fs.readFileSync(f, 'utf8')); return data; } catch { /* 主文件损坏时读备份 */ }
    }
    return (data = empty());
  }
  function flush() {
    if (!timer) return; clearTimeout(timer); timer = null;
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data));
    // 只用能解析的旧文件覆盖备份，避免坏文件把好备份冲掉
    try { JSON.parse(fs.readFileSync(file, 'utf8')); fs.copyFileSync(file, bak); } catch { /* 首次写入 */ }
    fs.renameSync(tmp, file);
  }
  function save(next) { data = next; if (!timer) timer = setTimeout(flush, 500); }
  return { load, save, flush, get: () => data || load() };
}
module.exports = { ...open('state.json', () => ({})), cards: open('cards.json', () => []) };
