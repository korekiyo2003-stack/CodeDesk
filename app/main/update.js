'use strict';
// 检查新版本：只读取公开仓库里的版本号，不发送任何信息
const { app, net } = require('electron');
const PAGE = 'https://github.com/korekiyo2003-stack/CodeDesk';
const RAW = 'https://raw.githubusercontent.com/korekiyo2003-stack/CodeDesk/main/app/package.json';
const newer = (a, b) => a.localeCompare(b, undefined, { numeric: true }) > 0;
async function check() {
  const now = app.getVersion();
  const r = await net.fetch(RAW, { cache: 'no-store', signal: AbortSignal.timeout(12000) }); if (!r.ok) throw new Error('GitHub 返回 ' + r.status);
  const { version } = await r.json(); return { now, latest: version, newer: newer(version, now) };
}
module.exports = { check, PAGE };
