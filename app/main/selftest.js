'use strict';
const F = require('./files');
const R = require('./runner');
const fs = require('fs');
// 每门语言用一段会用到标准库、标准输入和中文输出的小程序，确认“编译 → 运行 → 输出”整条链路
const CASES = [
  ['Python', 'main.py', false, 'import sys\nn = int(input())\nprint("平方和", sum(i * i for i in range(1, n + 1)))\n', '4\n', '平方和 30'],
  ['C', 'main.c', false, '#include <stdio.h>\n#include <stdlib.h>\nint main(void) {\n    int n; if (scanf("%d", &n) != 1) return 1;\n    int *a = malloc(sizeof *a * (size_t)n); if (!a) return 1;\n    long s = 0; for (int i = 0; i < n; i++) { a[i] = (i + 1) * (i + 1); s += a[i]; }\n    free(a); printf("平方和 %ld\\n", s); return 0;\n}\n', '4\n', '平方和 30'],
  ['C++', 'main.cpp', false, '#include <iostream>\n#include <numeric>\n#include <ranges>\n#include <vector>\nint main() {\n    int n; std::cin >> n; std::vector<int> v(n); std::iota(v.begin(), v.end(), 1);\n    int s = 0; for (int x : v | std::views::transform([](int x) { return x * x; })) s += x;\n    std::cout << "平方和 " << s << "\\n";\n}\n', '4\n', '平方和 30'],
  ['Rust', 'main.rs', false, 'use std::io;\nfn main() {\n    let mut s = String::new();\n    io::stdin().read_line(&mut s).unwrap();\n    let n: u32 = s.trim().parse().unwrap();\n    println!("平方和 {}", (1..=n).map(|x| x * x).sum::<u32>());\n}\n', '4\n', '平方和 30'],
  ['PyTorch', 'torch_main.py', true, 'import torch\nn = int(input())\ndev = "cuda" if torch.cuda.is_available() else "mps" if torch.backends.mps.is_available() else "cpu"\nx = torch.arange(1., n + 1, device=dev, requires_grad=True)\ny = (x ** 2).sum(); y.backward()\nassert torch.equal(x.grad, 2 * x)\nimport sys; print(torch.__version__, dev, file=sys.stderr)\nprint("平方和", int(y))\n', '4\n', '平方和 30'],
];
module.exports = async function selftest() {
  const key = 'selftest/run'; const res = [];
  for (const [label, name, torch, code, input, want] of CASES) {
    F.write(key, name, code);
    const r = await R.test({ key, name, torch, limit: 90000, cases: [{ in: input, out: want }] });
    const c = r.results && r.results[0];
    res.push({ label, ok: !!c && c.status === 'pass', ms: c ? Math.round(c.ms) : 0, detail: r.error || r.compileLog || (c && c.status !== 'pass' ? [c.status, c.hint, c.err, c.out].filter(Boolean).join('\n') : c && c.err.trim()) || '' });
  }
  fs.rmSync(F.dirOf(key).replace(/run$/, ''), { recursive: true, force: true });
  return res;
};
