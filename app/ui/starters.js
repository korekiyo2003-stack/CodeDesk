/* 每种语言的起始文件：能直接运行，并且演示这一语言最先要弄懂的一件事 */
window.STARTERS = {
  python: { file: 'main.py', label: 'Python', ext: 'py', code: `# 名字只是对象的标签：b = a 之后，两个名字指向同一个列表
a = [1, 2, 3]
b = a
c = a.copy()
b.append(4)
print("a =", a, " b =", b, " c =", c)
print("a 和 b 是同一个对象:", a is b)
` },
  pytorch: { file: 'torch_main.py', label: 'PyTorch', ext: 'py', code: `import torch

# 用梯度下降找出 y = 2x + 1 里的 2 和 1
x = torch.linspace(-1, 1, 64).unsqueeze(1)
y = 2 * x + 1
w = torch.zeros(1, requires_grad=True)
b = torch.zeros(1, requires_grad=True)
for step in range(1, 201):
    loss = ((x * w + b - y) ** 2).mean()   # 前向：记录计算图
    loss.backward()                         # 反向：算出 loss 对 w、b 的导数
    with torch.no_grad():                   # 更新参数时不需要记录计算图
        w -= 0.1 * w.grad
        b -= 0.1 * b.grad
    w.grad.zero_(); b.grad.zero_()          # 梯度默认会累加，必须清零
    if step % 40 == 0:
        print(f"step {step:3d}  loss={loss.item():.6f}  w={w.item():.3f}  b={b.item():.3f}")
` },
  c: { file: 'main.c', label: 'C', ext: 'c', code: `#include <stdio.h>

// C 只会按值传参。想改调用者的变量，就要把它的地址传进来
void add_one_copy(int n)  { n = n + 1; }
void add_one_addr(int *p) { *p = *p + 1; }

int main(void) {
    int x = 10;
    add_one_copy(x);
    printf("传值之后 x = %d\\n", x);
    add_one_addr(&x);
    printf("传地址之后 x = %d，它在内存的 %p\\n", x, (void *)&x);
    return 0;
}
` },
  cpp: { file: 'main.cpp', label: 'C++', ext: 'cpp', code: `#include <iostream>
#include <memory>
#include <string>

// 对象离开作用域时自动析构，资源随之释放，这就是 RAII
struct File {
    std::string name;
    explicit File(std::string n) : name(std::move(n)) { std::cout << "打开 " << name << '\\n'; }
    ~File() { std::cout << "关闭 " << name << '\\n'; }
};

int main() {
    auto a = std::make_unique<File>("a.txt");
    {
        File b("b.txt");
        std::cout << "内层作用域结束\\n";
    }
    std::cout << "main 结束\\n";
}
` },
  blender: { file: 'scene.py', label: 'Blender', ext: 'py', code: `import bpy

# 运行后会在后台打开 Blender，渲染一张预览图。没有放相机和灯光时会自动补上
bpy.data.objects.remove(bpy.data.objects["Cube"])   # 新场景自带一个方块，先删掉
bpy.ops.mesh.primitive_monkey_add(size=2)
monkey = bpy.context.object
monkey.modifiers.new("细分", "SUBSURF").render_levels = 2
monkey.data.shade_smooth()

m = bpy.data.materials.new("颜色")
bsdf = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
bsdf.inputs["Base Color"].default_value = (0.8, 0.2, 0.1, 1)   # 红、绿、蓝、不透明度
bsdf.inputs["Roughness"].default_value = 0.3                    # 越小越光滑
monkey.data.materials.append(m)
print("顶点数", len(monkey.data.vertices))
` },
  rust: { file: 'main.rs', label: 'Rust', ext: 'rs', code: `// 所有权：每个值只有一个主人。把 s 按值传出去之后，main 就不能再用它
fn length(s: &str) -> usize { s.chars().count() } // 借用：只看不拿走
fn consume(s: String) { println!("拿走并销毁: {s}"); }

fn main() {
    let s = String::from("你好 Rust");
    println!("字符数 {}", length(&s));
    consume(s);
    // println!("{s}"); // 去掉注释再运行，看看编译器怎么解释
}
` },
};
/* 教程里的片段常常没有 main。补上外壳后可以直接运行；原片段保持不变 */
window.wrapSnippet = function (code, lang) {
  if (lang === 'c' || lang === 'cpp') {
    if (/\bmain\s*\(/.test(code)) return code;
    const inc = [], body = [];
    for (const l of code.split('\n')) (/^\s*#\s*(include|define|pragma)/.test(l) || /^\s*using namespace/.test(l) ? inc : body).push(l);
    const std = lang === 'c' ? ['<stdio.h>', '<stdlib.h>', '<string.h>', '<stdbool.h>'] : ['<iostream>', '<string>', '<vector>', '<memory>', '<algorithm>'];
    const head = std.filter((h) => !inc.some((i) => i.includes(h))).map((h) => '#include ' + h);
    const text = body.join('\n').trim();
    const hasDef = /^(?!\s*(if|for|while|switch|else|do)\b)[A-Za-z_][\w\s:*&<>,]*\([^;{}]*\)\s*(const\s*)?(noexcept\s*)?(->\s*[\w:<>]+\s*)?\{/m.test(text) || /^\s*(struct|class|union|enum|template|namespace)\b[^;]*\{/m.test(text);
    const main = lang === 'c' ? 'int main(void)' : 'int main()';
    return hasDef
      ? [...head, ...inc, '', text, '', `${main} {`, '    // 在这里调用上面的定义', '    return 0;', '}', ''].join('\n')
      : [...head, ...inc, '', `${main} { // 外壳由 CodeDesk 补上，片段原文在下面`, ...text.split('\n').map((l) => (l ? '    ' + l : l)), '    return 0;', '}', ''].join('\n');
  }
  if (lang === 'rust' && !/\bfn\s+main\s*\(/.test(code)) {
    const item = /^\s*(pub\s+)?(fn|struct|enum|trait|impl|mod|use|const|static|type)\b/;
    return item.test(code) && !/^\s*let\b/m.test(code.split(/^\s*(?:pub\s+)?fn/m)[0]) ? `${code.trimEnd()}\n\nfn main() {\n    // 在这里调用上面的定义\n}\n` : `fn main() { // 外壳由 CodeDesk 补上\n${code.trimEnd().split('\n').map((l) => (l ? '    ' + l : l)).join('\n')}\n}\n`;
  }
  return code;
};
