'use strict';
const { contextBridge, ipcRenderer } = require('electron');
const CALLS = ['boot', 'state:save', 'env:detect', 'env:pick', 'env:installTorch', 'env:selftest', 'files:list', 'files:read', 'files:write', 'files:rename', 'files:trash', 'files:reveal', 'run', 'run:stop', 'run:write', 'run:resize', 'test', 'shell:open', 'shell:write', 'shell:resize', 'reader', 'theme', 'open:home', 'bg:pick', 'env:clt',
  'fig:open', 'fig:save', 'fig:blend', 'lib:load', 'lib:addRoot', 'lib:removeRoot', 'lib:addBooks', 'lib:removeBook', 'lib:addTool', 'lib:removeTool', 'lib:launch', 'lib:icon', 'lib:openFile', 'lib:reveal', 'lib:cover',
  'lsp:start', 'lsp:send', 'lsp:stop', 'lsp:available', 'debug:do', 'debug:breaks', 'debug:vars', 'notes:all', 'cards:load', 'cards:save', 'cards:export', 'update:check', 'update:open'];
const EVENTS = ['run:event', 'shell:data', 'shell:exit', 'install:event', 'reader:status', 'reader:fail', 'reader:code', 'reader:outline', 'reader:scroll', 'ui:key', 'lsp:msg', 'reader:quote', 'reader:card', 'reader:pdf', 'reader:found'];
contextBridge.exposeInMainWorld('desk', {
  call: (name, ...a) => { if (!CALLS.includes(name)) throw new Error('未知调用 ' + name); return ipcRenderer.invoke(name, ...a); },
  on: (name, fn) => { if (!EVENTS.includes(name)) throw new Error('未知事件 ' + name); ipcRenderer.on(name, (_e, d) => fn(d)); },
});
