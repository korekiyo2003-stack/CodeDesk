'use strict';
/* ---------- 智能提示：把编辑器接到 Pyright、clangd、rust-analyzer ---------- */
const Lsp = (() => {
  const OF = { python: 'python', c: 'c', cpp: 'c', rust: 'rust' }, LABEL = { python: 'Pyright', c: 'clangd', rust: 'rust-analyzer' };
  const S0 = {}; let root = '', has = {}, liveOf = new Map(), pyPath = null;
  const on = () => S.settings.lsp !== false;
  const canon = (u) => { try { const s = decodeURIComponent(u); return isWin ? s.toLowerCase() : s; } catch { return u; } };
  const modelOf = (u) => monaco.editor.getModels().find((m) => canon(m.uri.toString()) === canon(u));
  const uriFor = (k, name) => `${root}/${k}/${name}`;
  const sev = { 1: 8, 2: 4, 3: 2, 4: 1 };
  const toR = (r) => ({ startLineNumber: r.start.line + 1, startColumn: r.start.character + 1, endLineNumber: r.end.line + 1, endColumn: r.end.character + 1 });
  const fromR = (r) => ({ start: { line: r.startLineNumber - 1, character: r.startColumn - 1 }, end: { line: r.endLineNumber - 1, character: r.endColumn - 1 } });
  const at = (m, p) => ({ textDocument: { uri: m.uri.toString() }, position: { line: p.lineNumber - 1, character: p.column - 1 } });
  const md = (c) => (!c ? [] : (Array.isArray(c) ? c : [c]).map((x) => ({ value: typeof x === 'string' ? x : x.language ? '```' + x.language + '\n' + x.value + '\n```' : x.kind === 'plaintext' ? x.value.replace(/[\\`*_{}[\]<>#]/g, '\\$&').replace(/\n/g, '  \n') : x.value })));

  /* 连接 */
  const pyConf = () => ({ pythonPath: pyPath || undefined, analysis: { typeCheckingMode: 'off', diagnosticMode: 'openFilesOnly', autoSearchPaths: true, useLibraryCodeForTypes: true, autoImportCompletions: true, ...(S0.python && S0.python.i.stubs ? { extraPaths: [S0.python.i.stubs] } : {}) } });
  const rustConf = () => { const { i, docs } = S0.rust; return { linkedProjects: [{ sysroot: i.sysroot, sysroot_src: i.rustSrc || undefined, crates: [...docs.keys()].map((u) => ({ root_module: pathOf(i, u), edition: '2024', deps: [], cfg: [], env: {}, is_workspace_member: true })) }], checkOnSave: true, check: { overrideCommand: [i.rustc, '--edition', '2024', '--error-format=json', '--emit=metadata', '-o', i.nul, '$saved_file'] }, inlayHints: { typeHints: { enable: true }, chainingHints: { enable: true }, parameterHints: { enable: false } }, cargo: { buildScripts: { enable: false } }, procMacro: { enable: false } }; };
  // 路径直接从网址换算，保证盘符大小写和语言服务看到的一致（编辑器会把 D: 写成 d:）
  const pathOf = (_i, uri) => { const p = decodeURIComponent(uri.replace(/^file:\/\//, '')); return isWin ? p.slice(1).replace(/\//g, '\\') : p; };
  const conf = (id, section) => { if (id === 'python') return section === 'python' ? pyConf() : section === 'python.analysis' ? pyConf().analysis : {}; if (id === 'rust') return rustConf(); return null; };
  const post = (id, m) => call('lsp:send', id, { jsonrpc: '2.0', ...m });
  const notify = (id, method, params) => post(id, { method, params });
  function ask2(c, method, params, token) {
    const n = ++c.seq; post(c.id, { id: n, method, params });
    return new Promise((res) => { c.wait.set(n, res); if (token) token.onCancellationRequested(() => { if (c.wait.delete(n)) { notify(c.id, '$/cancelRequest', { id: n }); res(null); } }); });
  }
  function connect(id) {
    if (S0[id]) return S0[id].ready;
    const c = (S0[id] = { id, seq: 0, wait: new Map(), docs: new Map(), i: null, caps: {} });
    c.ready = (async () => {
      const i = await call('lsp:start', id); if (!i) { c.dead = true; return null; } c.i = i; pyPath ??= i.python;
      const r = await ask2(c, 'initialize', {
        processId: i.pid, rootUri: root, workspaceFolders: [{ uri: root, name: 'workspace' }],
        initializationOptions: id === 'rust' ? rustConf() : id === 'c' ? { fallbackFlags: ['-std=c++23'] } : {},
        capabilities: {
          general: { positionEncodings: ['utf-16'] }, window: { workDoneProgress: id === 'rust' }, workspace: { configuration: true, didChangeConfiguration: { dynamicRegistration: true }, workspaceFolders: true, workspaceEdit: { documentChanges: true } },
          textDocument: {
            synchronization: { didSave: true }, publishDiagnostics: { relatedInformation: true, tagSupport: { valueSet: [1, 2] } },
            completion: { contextSupport: true, completionItem: { snippetSupport: true, documentationFormat: ['markdown'], insertReplaceSupport: true, labelDetailsSupport: true, resolveSupport: { properties: ['documentation', 'detail', 'additionalTextEdits'] } } },
            hover: { contentFormat: ['markdown'] }, signatureHelp: { signatureInformation: { documentationFormat: ['markdown'], parameterInformation: { labelOffsetSupport: true }, activeParameterSupport: true } },
            definition: { linkSupport: false }, rename: {}, formatting: {}, references: {}, inlayHint: {}, codeAction: { codeActionLiteralSupport: { codeActionKind: { valueSet: ['quickfix', 'refactor'] } }, isPreferredSupport: true, resolveSupport: { properties: ['edit'] } },
          },
        },
      });
      if (!r) { c.dead = true; return null; } c.caps = r.capabilities; notify(id, 'initialized', {});
      if (id === 'python') notify(id, 'workspace/didChangeConfiguration', { settings: {} });
      return c;
    })().catch(() => { c.dead = true; return null; });
    return c.ready;
  }
  desk.on('lsp:msg', ({ id, msg, exit }) => {
    const c = S0[id]; if (!c) return;
    if (exit) { c.wait.forEach((f) => f(null)); delete S0[id]; for (const u of c.docs.keys()) clear(u); if (!c.caps.textDocumentSync) has[id] = false; return; }
    if (msg.method && msg.id != null) { // 语言服务向编辑器要配置等
      const result = msg.method === 'workspace/configuration' ? msg.params.items.map((x) => conf(id, x.section)) : msg.method === 'workspace/workspaceFolders' ? [{ uri: root, name: 'workspace' }] : msg.method === 'workspace/applyEdit' ? { applied: apply(msg.params.edit) } : null;
      return post(id, { id: msg.id, result });
    }
    if (msg.id != null) { const w = c.wait.get(msg.id); c.wait.delete(msg.id); if (w) w(msg.error ? null : msg.result ?? null); return; }
    // rust-analyzer 读完项目之前收到的“已保存”不会触发检查，读完后补一次
    if (msg.method === '$/progress' && id === 'rust' && msg.params.value.kind === 'end' && !/flycheck/.test(msg.params.token)) { clearTimeout(c.recheck); c.recheck = setTimeout(() => { if (file && S0.rust === c) flushFile().then(() => saved(file.model)); }, 400); return; }
    if (msg.method === 'textDocument/publishDiagnostics') show(id, msg.params);
  });
  function show(id, { uri, diagnostics }) {
    const m = modelOf(uri); if (!m) return;
    const list = diagnostics.filter((d) => !(id === 'python' && /"(bpy|bmesh|mathutils|gpu)\b/.test(d.message)) && !(id === 'rust' && d.severity === 4 && !d.tags) && !(id === 'c' && d.code === 'unused-includes'));
    liveOf.set(canon(uri), list);
    monaco.editor.setModelMarkers(m, 'lsp', list.map((d) => ({ ...toR(d.range), message: d.message, severity: sev[d.severity] || 8, source: LABEL[id], code: typeof d.code === 'object' ? undefined : d.code && String(d.code), tags: d.tags })));
    if (file && file.model === m) drawProblems();
  }
  const clear = (u) => { liveOf.delete(canon(u)); const m = modelOf(u); if (m) monaco.editor.setModelMarkers(m, 'lsp', []); };

  /* 文件的打开、修改、保存 */
  async function open(f) {
    const id = OF[f.model.getLanguageId()]; if (!id || !on() || has[id] === false) return;
    const uri = f.model.uri.toString(), c = await connect(id); if (!c || f.model.isDisposed()) return;
    if (id === 'python') setPython();
    if (c.docs.has(uri)) { const v = c.docs.get(uri); c.docs.delete(uri); c.docs.set(uri, v); return; }
    if (id === 'c') {
      const p = pathOf(c.i, uri), cxx = /\.(cpp|hpp)$/.test(uri), cc = cxx ? c.i.gxx : c.i.gcc;
      if (cc) notify(id, 'workspace/didChangeConfiguration', { settings: { compilationDatabaseChanges: { [p]: { workingDirectory: p.slice(0, p.lastIndexOf(c.i.sep)), compilationCommand: [cc, cxx ? (c.i.clang ? '-std=c++2b' : '-std=c++23') : '-std=c17', '-Wall', '-Wextra', ...(p.endsWith('.h') ? ['-xc-header'] : p.endsWith('.hpp') ? ['-xc++-header'] : []), p] } } } });
    }
    c.docs.set(uri, 1);
    if (id === 'rust') notify(id, 'workspace/didChangeConfiguration', { settings: null });
    notify(id, 'textDocument/didOpen', { textDocument: { uri, languageId: f.model.getLanguageId(), version: 1, text: f.model.getValue() } });
    // 每个打开的 C++ 文件会占用较多内存，只保留最近用过的四个
    for (const u of [...c.docs.keys()].slice(0, -4)) closeUri(c, u);
  }
  function closeUri(c, u) { c.docs.delete(u); notify(c.id, 'textDocument/didClose', { textDocument: { uri: u } }); clear(u); }
  function changed(m) { const c = S0[OF[m.getLanguageId()]], u = m.uri.toString(); if (!c || !c.docs.has(u)) return; const v = c.docs.get(u) + 1; c.docs.set(u, v); notify(c.id, 'textDocument/didChange', { textDocument: { uri: u, version: v }, contentChanges: [{ text: m.getValue() }] }); }
  function saved(m) { if (m.isDisposed()) return; const c = S0[OF[m.getLanguageId()]], u = m.uri.toString(); if (c && c.docs.has(u)) notify(c.id, 'textDocument/didSave', { textDocument: { uri: u } }); }
  const forget = (m) => { const c = S0[OF[m.getLanguageId()]], u = m.uri.toString(); if (c && c.docs.has(u)) closeUri(c, u); };
  /** 用到 PyTorch 的文件按 PyTorch 环境分析，其他文件按普通 Python 分析 */
  function setPython() {
    const c = S0.python; if (!c || !c.i || !file || !env || file.model.getLanguageId() !== 'python') return;
    const want = (wantsTorchEnv() && env.selected.torch) || env.selected.python; if (!want || want === pyPath) return;
    pyPath = want; notify('python', 'workspace/didChangeConfiguration', { settings: {} });
  }

  /* 编辑器功能 */
  const cl = (m) => { const c = S0[OF[m.getLanguageId()]]; return c && !c.dead && c.docs.has(m.uri.toString()) ? c : null; };
  function apply(edit) { const e = edits(edit); if (!e) return false; for (const x of e) { const m = monaco.editor.getModel(x.resource); if (m) m.pushEditOperations([], [x.textEdit], () => null); } return true; }
  function edits(w) {
    if (!w) return null; const out = []; const push = (uri, es) => { const m = modelOf(uri); if (m) for (const e of es) out.push({ resource: m.uri, versionId: undefined, textEdit: { range: toR(e.range), text: (e.newText || '').replace(/\$\{\d+:([^}]*)\}|\$\d+/g, e.insertTextFormat === 2 ? '$1' : '$&') } }); };
    for (const [u, es] of Object.entries(w.changes || {})) push(u, es); for (const d of w.documentChanges || []) if (d.textDocument) push(d.textDocument.uri, d.edits);
    return out;
  }
  function providers() {
    const K = monaco.languages.CompletionItemKind, L = monaco.languages;
    const kind = [0, K.Text, K.Method, K.Function, K.Constructor, K.Field, K.Variable, K.Class, K.Interface, K.Module, K.Property, K.Unit, K.Value, K.Enum, K.Keyword, K.Snippet, K.Color, K.File, K.Reference, K.Folder, K.EnumMember, K.Constant, K.Struct, K.Event, K.Operator, K.TypeParameter];
    const langs = ['python', 'c', 'cpp', 'rust'], trig = { python: ['.', '[', '"', "'"], c: ['.', '<', '>', ':', '"', '/'], cpp: ['.', '<', '>', ':', '"', '/'], rust: [':', '.', "'", '('] };
    for (const l of langs) L.registerCompletionItemProvider(l, {
      triggerCharacters: trig[l],
      async provideCompletionItems(m, p, ctx, tk) {
        const c = cl(m); if (!c) return null; const r = await ask2(c, 'textDocument/completion', { ...at(m, p), context: { triggerKind: ctx.triggerKind + 1, triggerCharacter: ctx.triggerCharacter } }, tk); if (!r) return null;
        const w = m.getWordUntilPosition(p), dr = { startLineNumber: p.lineNumber, endLineNumber: p.lineNumber, startColumn: w.startColumn, endColumn: p.column }, D = Array.isArray(r) ? null : r.itemDefaults;
        return { incomplete: !!r.isIncomplete, suggestions: (r.items || r).map((x) => {
          const te = x.textEdit, er = D && D.editRange, rg = te ? (te.range ? toR(te.range) : { insert: toR(te.insert), replace: toR(te.replace) }) : er ? (er.start ? toR(er) : { insert: toR(er.insert), replace: toR(er.replace) }) : dr;
          const d = x.labelDetails || {}, name = x.label.trim();
          return { label: { label: name, detail: d.detail, description: d.description }, kind: kind[x.kind] ?? K.Text, detail: x.detail, documentation: x.documentation && md(x.documentation)[0], insertText: te ? te.newText : x.insertText || x.textEditText || name, insertTextRules: (x.insertTextFormat ?? (D && D.insertTextFormat)) === 2 ? L.CompletionItemInsertTextRule.InsertAsSnippet : 0, filterText: x.filterText, sortText: x.sortText, preselect: x.preselect, tags: x.deprecated ? [1] : x.tags, additionalTextEdits: x.additionalTextEdits && x.additionalTextEdits.map((e) => ({ range: toR(e.range), text: e.newText })), range: rg, raw: x, c };
        }) };
      },
      async resolveCompletionItem(x, tk) {
        if (!x.c || !(x.c.caps.completionProvider || {}).resolveProvider) return x; const r = await ask2(x.c, 'completionItem/resolve', x.raw, tk);
        if (r) { if (r.documentation) x.documentation = md(r.documentation)[0]; if (r.detail) x.detail = r.detail; if (r.additionalTextEdits) x.additionalTextEdits = r.additionalTextEdits.map((e) => ({ range: toR(e.range), text: e.newText })); } return x;
      },
    });
    L.registerHoverProvider(langs, { async provideHover(m, p, tk) { if (Debug.paused()) return null; const c = cl(m); const r = c && (await ask2(c, 'textDocument/hover', at(m, p), tk)); return r ? { contents: md(r.contents), range: r.range && toR(r.range) } : null; } });
    L.registerSignatureHelpProvider(langs, { signatureHelpTriggerCharacters: ['(', ',', '<'], async provideSignatureHelp(m, p, tk) { const c = cl(m); const r = c && (await ask2(c, 'textDocument/signatureHelp', at(m, p), tk)); if (!r || !r.signatures.length) return null; return { value: { activeSignature: r.activeSignature || 0, activeParameter: r.activeParameter ?? r.signatures[r.activeSignature || 0].activeParameter ?? 0, signatures: r.signatures.map((s) => ({ label: s.label, documentation: s.documentation && md(s.documentation)[0], parameters: (s.parameters || []).map((q) => ({ label: q.label, documentation: q.documentation && md(q.documentation)[0] })) })) }, dispose() {} }; } });
    const locs = (r) => (!r ? [] : Array.isArray(r) ? r : [r]).map((x) => ({ uri: x.uri || x.targetUri, range: x.range || x.targetSelectionRange }));
    L.registerDefinitionProvider(langs, { async provideDefinition(m, p, tk) { const c = cl(m); const r = c && locs(await ask2(c, 'textDocument/definition', at(m, p), tk)); return r ? r.map((x) => { const o = modelOf(x.uri); return o ? { uri: o.uri, range: toR(x.range) } : null; }).filter(Boolean) : null; } });
    L.registerReferenceProvider(langs, { async provideReferences(m, p, ctx, tk) { const c = cl(m); const r = c && (await ask2(c, 'textDocument/references', { ...at(m, p), context: ctx }, tk)); return r ? r.map((x) => { const o = modelOf(x.uri); return o ? { uri: o.uri, range: toR(x.range) } : null; }).filter(Boolean) : null; } });
    L.registerRenameProvider(langs, { async provideRenameEdits(m, p, newName, tk) { const c = cl(m); const r = c && (await ask2(c, 'textDocument/rename', { ...at(m, p), newName }, tk)); return r ? { edits: edits(r) } : { edits: [], rejectReason: '这里不能重命名' }; } });
    L.registerDocumentFormattingEditProvider(['c', 'cpp', 'rust'], { async provideDocumentFormattingEdits(m, o, tk) { const c = cl(m); const r = c && (await ask2(c, 'textDocument/formatting', { textDocument: { uri: m.uri.toString() }, options: { tabSize: o.tabSize, insertSpaces: o.insertSpaces } }, tk)); return r ? r.map((e) => ({ range: toR(e.range), text: e.newText })) : null; } });
    L.registerInlayHintsProvider(['c', 'cpp', 'rust'], { async provideInlayHints(m, range, tk) { const c = cl(m); const r = c && c.caps.inlayHintProvider && (await ask2(c, 'textDocument/inlayHint', { textDocument: { uri: m.uri.toString() }, range: fromR(range) }, tk)); return { hints: (r || []).map((x) => ({ position: { lineNumber: x.position.line + 1, column: x.position.character + 1 }, label: typeof x.label === 'string' ? x.label : x.label.map((q) => q.value).join(''), kind: x.kind, paddingLeft: x.paddingLeft, paddingRight: x.paddingRight })), dispose() {} }; } });
    L.registerCodeActionProvider(langs, {
      async provideCodeActions(m, range, ctx, tk) {
        const c = cl(m); if (!c || !c.caps.codeActionProvider) return null; const ds = (liveOf.get(canon(m.uri.toString())) || []).filter((d) => d.range.start.line < range.endLineNumber && d.range.end.line >= range.startLineNumber - 1);
        const r = await ask2(c, 'textDocument/codeAction', { textDocument: { uri: m.uri.toString() }, range: fromR(range), context: { diagnostics: ds, triggerKind: ctx.trigger } }, tk);
        return { actions: (r || []).filter((a) => a.edit || (a.kind && c.caps.codeActionProvider.resolveProvider)).map((a) => ({ title: a.title, kind: a.kind, isPreferred: a.isPreferred, diagnostics: [], edit: a.edit && { edits: edits(a.edit) }, raw: a, c })), dispose() {} };
      },
      async resolveCodeAction(a, tk) { if (!a.edit) { const r = await ask2(a.c, 'codeAction/resolve', a.raw, tk); if (r && r.edit) a.edit = { edits: edits(r.edit) }; } return a; },
    });
    monaco.editor.registerEditorOpener({ async openCodeEditor(_s, uri, sel) { const [id] = [...models].find(([, m]) => m.uri.toString() === uri.toString()) || []; if (!id || !id.startsWith(key() + '/')) return false; await openFile(id.split('/').pop()); if (sel) { const p = { lineNumber: sel.startLineNumber || sel.lineNumber, column: sel.startColumn || sel.column }; ed.setPosition(p); ed.revealPositionInCenter(p); } return true; } });
  }
  return {
    uriFor, open, changed, saved, forget, setPython, providers,
    init(r) { root = r; },
    async detect() { has = await call('lsp:available'); return has; },
    status: () => ({ on: on(), has, LABEL }),
    /** 当前文件边写边查到的问题 */
    problems: (f) => (f ? liveOf.get(canon(f.model.uri.toString())) || [] : []).filter((d) => d.severity < 3).map((d) => ({ file: f.name, line: d.range.start.line + 1, col: d.range.start.character + 1, sev: d.severity === 1 ? 'error' : 'warning', msg: d.message })),
    async toggle(v) { S.settings.lsp = v; save(); if (!v) for (const id of Object.keys(S0)) { const c = S0[id]; delete S0[id]; for (const u of c.docs.keys()) clear(u); call('lsp:stop', id); } else if (file) open(file); },
    restart(id) { const c = S0[id]; if (!c) return; delete S0[id]; pyPath = null; call('lsp:stop', id); if (file) open(file); },
    peek: () => S0,
  };
})();
