'use strict';
// Windows：数据放在软件自己的文件夹里（便携式），不写 C 盘。Mac 与 Linux：放在 ~/CodeDesk，因为 .app 内部不能写入。
const path = require('path');
const fs = require('fs');
const { app } = require('electron');
const os = require('os');
const isWin = process.platform === 'win32';
const isMac = process.platform === 'darwin';
const home = process.env.CODEDESK_HOME || (isWin ? (app.isPackaged ? path.dirname(process.execPath) : path.join(__dirname, '..', '..', 'home')) : path.join(os.homedir(), 'CodeDesk'));
const P = {
  isWin, isMac, home,
  data: path.join(home, 'data'),
  workspace: path.join(home, 'workspace'),
  tools: path.join(home, 'toolchains'),
  build: path.join(home, 'data', 'build'),
  tmp: path.join(home, 'data', 'tmp'),
  cache: path.join(home, 'data', 'cache'),
  venv: path.join(home, 'toolchains', 'pytorch-venv'),
};
for (const k of ['data', 'workspace', 'tools', 'build', 'tmp', 'cache']) fs.mkdirSync(P[k], { recursive: true });
module.exports = P;
