// 真机验收：打开已安装的 CodeDesk，像使用者一样逐项操作一遍，并保存截图。需要 Node.js 22 以上。
// 用法：node tools/device_check.mjs <CodeDesk 可执行文件> <临时数据文件夹>
// 只查 Blender 线路时在最后加 --blender：逐章打开原站页面，并把每个练习都运行一遍。
// 临时文件夹里放 toolchains（可以是指向真实文件夹的链接）和 data/library.json，这样不会动到平时的进度和代码。
import { spawn } from 'node:child_process'; import { writeFileSync } from 'node:fs';
const [exe, home] = process.argv.slice(2), port = 9377, sleep = (n) => new Promise((r) => setTimeout(r, n));
// 窗口被别的窗口挡住时系统会让它停止刷新，封面就画不出来，所以关掉遮挡判定
const app = spawn(exe, ['--remote-debugging-port=' + port, '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows'], { env: { ...process.env, CODEDESK_HOME: home }, stdio: 'ignore' });
const list = async () => { try { return await (await fetch(`http://127.0.0.1:${port}/json`)).json(); } catch { return []; } };
let t; for (let i = 0; i < 80 && !t; i++) { await sleep(500); t = (await list()).find((x) => x.url.startsWith('app://ui')); }
if (!t) { console.log('界面没有启动'); app.kill(); process.exit(1); }
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r)); let n = 0; const wait = new Map(), errs = [];
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) { wait.get(d.id)?.(d); wait.delete(d.id); } else if (d.method === 'Runtime.exceptionThrown') errs.push(d.params.exceptionDetails.exception?.description?.slice(0, 300) || d.params.exceptionDetails.text); };
const cmd = (method, params = {}) => new Promise((r) => { wait.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); });
await cmd('Runtime.enable');
const js = async (code) => { const r = await cmd('Runtime.evaluate', { expression: `(async()=>{${code}})()`, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) return '异常 ' + r.result.exceptionDetails.exception?.description?.slice(0, 300); return r.result?.result?.value; };
const until = async (code, ms = 30000) => { const e = Date.now() + ms; let v; while (Date.now() < e) { v = await js(code); if (v && !String(v).startsWith('异常')) return v; await sleep(400); } return v || null; };
const ok = (name, v, x = '') => console.log(v ? '通过' : '失败', name, x === '' ? '' : typeof x === 'string' ? x : JSON.stringify(x));
// 窗口最小化时截图会一直等不到画面，等 15 秒就跳过，不影响后面的检查
const shot = async (name) => { const r = await Promise.race([cmd('Page.captureScreenshot', { format: 'png' }), sleep(15000)]); if (!r) { console.log('跳过截图', name); return; } if (r.result) writeFileSync(`${home}/${name}.png`, Buffer.from(r.result.data, 'base64')); };
const code = (name, text) => js(`await openFile(${JSON.stringify(name)}); file.model.setValue(${JSON.stringify(text)}); return file.name`);
const markers = (re) => until(`const m=monaco.editor.getModelMarkers({owner:'lsp',resource:file.model.uri}).map(x=>x.message);return m.some(x=>${re}.test(x))?m.join(' | '):''`);
const term = () => js(`const b=term.buffer.active;let s='';for(let i=0;i<b.length;i++)s+=b.getLine(i).translateToString(true)+'\\n';return s.trim()`);
const done = (ms) => until('return !running', ms);

await until('return typeof S==="object"&&!!env&&!!monaco'); await sleep(1500);
ok('环境', true, await js('return {ver:VERSION,lsp:Lsp.status().has,sel:env.selected}'));
if (process.argv.includes('--blender')) {
  const list = await js(`return courses.filter(c=>c.lang==='blender').flatMap(c=>c.flat.map((x,i)=>({c:c.id,i,t:x.t,u:x.u,ex:x.ex})))`), ran = new Set();
  for (const x of list) {
    await js(`await start(courses.find(c=>c.id==='${x.c}'),${x.i})`); await sleep(1200);
    await until('return !status.loading||!$("#readerMsg").hidden', 30000); await sleep(500);
    const r = await js(`return {url:status.url,title:status.title,heads:outline.heads.length,h1:(outline.heads[0]||{}).t,fail:$('#readerMsg').hidden?'':$('#readerMsg').textContent.slice(0,120),same:norm(status.url)===norm(${JSON.stringify(x.u)}),file:file&&file.name}`);
    ok(`${x.c} ${x.t}`, !r.fail && r.same && r.title && !/404|not found|找不到/i.test(r.title + r.h1), r);
    if (x.ex && !ran.has(x.ex)) {
      ran.add(x.ex); const t0 = Date.now(), fine = await js(`return file.name==='scene.py'&&file.model.getValue().length>400`);
      await js('run()'); await sleep(500); await done(240000); await sleep(600);
      ok(`练习 ${x.ex}`, fine && /在 Blender 里打开/.test(await js(`return $('#paneFig').textContent`)), `${((Date.now() - t0) / 1000).toFixed(1)} 秒 ${(await term()).slice(-300)}`); await shot('ex_' + x.ex);
    }
  }
  console.log('界面异常', errs.length, errs.slice(0, 5).join('\n')); ws.close(); app.kill(); await sleep(1500); process.exit(0);
}
await js(`go('lib')`); await sleep(8000); await shot('lib');
ok('资料页', await js(`return [...document.querySelectorAll('.cov img')].some(i=>i.naturalWidth>0)`), await js(`return {books:Lib.books().length,missing:Lib.books().filter(b=>b.missing).length,sites:Lib.sites().length,tools:Lib.tools().length,toolsMissing:Lib.tools().filter(b=>b.missing).map(b=>b.name),cats:[...new Set(Lib.books().map(b=>b.category))].length,covers:[...document.querySelectorAll('.cov img')].filter(i=>i.naturalWidth>0).length,icons:[...document.querySelectorAll('.ico img')].filter(i=>i.naturalWidth>0).length}`));
await js(`const b=Lib.books().filter(b=>b.kind==='pdf'&&!b.missing).sort((a,b)=>b.size-a.size)[0];await Lib.read(b);return b.title`);
ok('打开最大的 PDF', await until('return Object.values(S.books)[0].pages', 40000), await js('return {title:C.title,pages:Object.values(S.books)[0].pages,chapters:C.flat.length}')); await sleep(2500);
await js('await jump(Math.min(3,C.flat.length-1))'); await sleep(2500); ok('按目录跳转', await js('return Lib.pageOf(status.url)===C.flat[cur].p'), await js('return status.url')); await shot('pdf');
const h = await js(`const b=Lib.books().find(b=>b.kind==='html'&&!b.missing);if(!b)return '';await Lib.read(b);return b.title`); if (h) { await sleep(3000); ok('离线网页', await js(`return /^doc:/.test(status.url)&&!!status.title&&$('#readerMsg').hidden`), await js('return status.title')); }
await js('await start(courses[0],0)'); await sleep(1500);
await code('main.py', 'import os\nprint(os.getcwd(), nope)\n'); ok('Python 查错', await markers('/nope/'));
await code('main.cpp', '#include <vector>\n#include <print>\n#include <iostream>\nint main() {\n    std::vector<int> v{1};\n    v.nope();\n    std::println("{}", v.size());\n}\n'); const cm = await markers('/nope/'); ok('C++ 查错', cm && !/not found/.test(cm), cm || '');
await code('main.rs', 'fn main() {\n    let s = String::from("a");\n    let t = s;\n    println!("{s} {t}");\n}\n'); ok('Rust 查错', await markers('/borrow of moved/'));
await js(`ed.focus();ed.setPosition({lineNumber:2,column:14})`);
await code('main.py', 'def f(n):\n    s = 0\n    for i in range(n):\n        s += i\n    return s\n\nprint("结果", f(4))\n'); await js('Debug.toggle(4);run(Debug.plan())');
ok('断点', await until('return Debug.paused()', 40000)); await sleep(1200); ok('变量', /s.*int.*0/s.test(await js(`return $('#paneVars').textContent`) || '')); await js(`Debug.act('next')`); await sleep(1200); await js('Debug.toggle(4)'); await js(`Debug.act('continue')`); await done(20000); ok('调试结束', /结果 6/.test(await term()), (await term()).slice(-120));
const vars = () => js(`return $('#paneVars').textContent`), key = async (k) => { await js(`Debug.act('${k}')`); await until('return Debug.paused()||!running', 20000); await sleep(1200); };
await code('main.cpp', '#include <iostream>\n#include <string>\n#include <vector>\nint add(int a, int b) {\n    return a + b;\n}\nint main() {\n    int n;\n    std::cin >> n;\n    std::vector<int> xs{3, 1, 2};\n    std::string s = "你好";\n    int r = add(n, xs[1]);\n    std::cout << s << r << std::endl;\n    int* p = nullptr;\n    *p = 1;\n}\n');
await js('Debug.toggle(12);run(Debug.plan())'); await sleep(6000); await js(`call('run:write','5\\r')`); ok('C++ 断点', await until('return Debug.paused()', 40000), await js(`return $('#runInfo').textContent`)); await sleep(1500);
let v = await vars(); ok('C++ 变量', /xs.*size=3/.test(v) && /你好/.test(v) && /r.*还没有赋值/.test(v), v); await shot('debug_cpp');
await key('stepIn'); v = await vars(); ok('C++ 进入函数', /add 里的变量/.test(v), v); await key('stepOut'); await js('Debug.toggle(12)'); await key('continue'); v = await vars(); ok('C++ 段错误', /段错误|无权访问/.test(v), v); await js(`Debug.act('continue')`); ok('C++ 结束', await done(20000), `${await js(`return $('#runInfo').textContent`)} ${(await term()).slice(-200)}`); if (await js('return running')) { await js('run()'); await done(15000); }
await code('main.rs', 'fn main() {\n    let v = vec![1, 2, 3];\n    let s = String::from("你好");\n    let i = v.len();\n    println!("{s} {}", v[i]);\n}\n'); await js('run(Debug.plan())'); ok('Rust 停在第一句', await until('return Debug.paused()', 60000), await js(`return $('#runInfo').textContent`)); await sleep(1500);
await key('next'); await key('next'); await key('next'); v = await vars(); ok('Rust 变量', /v.*size=3/.test(v) && /你好/.test(v), v); await key('continue'); v = await vars(); ok('Rust panic', /panic/.test(v), v); await shot('debug_rust'); await js(`Debug.act('continue')`); await done(20000);
await js('await openFile("main.c");file.model.setValue("int main(void) {\\n    long i = 0;\\n    while (1) i++;\\n}\\n");run(Debug.plan())'); await until('return Debug.paused()', 40000); await sleep(800); await js(`Debug.act('continue')`); await sleep(1500); await js(`[...document.querySelectorAll('#paneVars button')].find(b=>b.textContent==='暂停').click()`); ok('暂停死循环', await until(`return Debug.paused()&&$('#runInfo').textContent.includes('第 3 行')`, 15000), await js(`return $('#runInfo').textContent`)); await js('run()'); ok('停止调试', await done(15000));
await js(`Cards.fromReader({text:'方向不变，只伸缩',url:status.url})`); await sleep(500); await js(`const t=document.querySelector('#dlg textarea');t.value='什么是特征向量？';t.form.requestSubmit()`); await sleep(600); await js(`go('cards');Cards.begin()`); await sleep(500);
await js(`document.querySelector('.ticket .open').click()`); await sleep(300); await shot('card'); await js(`document.querySelector('.punch .g3').click()`); await sleep(900); ok('复习卡片', await js('return Cards.all().at(-1).log.length===1&&Cards.count()===0'), await js('return Cards.all().at(-1).c.dueAt')); await js(`go('study')`); await sleep(500);
await code('main.py', 'import matplotlib.pyplot as plt\nplt.plot([1, 3, 2]); plt.title("中文标题")\nplt.show()\n'); await js('run()'); await done(90000); await sleep(800); ok('图像', /图像 \d/.test(await js(`return $('[data-b=fig]').textContent`)), (await term()).slice(-300)); await shot('fig');
await code('main.py', 'import bpy\nbpy.ops.mesh.primitive_monkey_add(location=(0, 0, 2))\nprint("Blender", bpy.app.version_string)\n'); await js('run()'); await done(180000); await sleep(1000); ok('Blender', /在 Blender 里打开/.test(await js(`return $('#paneFig').textContent`)), (await term()).slice(-500)); await shot('blender');
console.log('界面异常', errs.length, errs.slice(0, 5).join('\n'));
ws.close(); app.kill(); await sleep(1500); process.exit(0);
