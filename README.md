# CodeDesk

左边读开源教程的原站，右边写代码并真正运行。Python、C、C++、Rust、PyTorch，一个窗口学完。也有 Blender 教程和能直接渲染的练习。

![首页](docs/home.jpg)

| 左读右写 | 夜间 |
|---|---|
| ![左读右写](docs/study.jpg) | ![夜间](docs/night.jpg) |

![单步调试](docs/debug.jpg)

## 功能

- **11 套教程，1036 章**：每套有概要、前置要求、完整目录和进度，点一下回到上次读到的那一行。也可以添加自己的网站。
- **真实编译运行**：C 用 GCC 或 Clang，C++23，Rust 2024，Python 3.10 以上，PyTorch 支持 CUDA 与 Apple GPU。不是网页模拟器。
- **图像页**：matplotlib 的图、训练曲线，以及程序写出的 PNG、PPM 等图片直接显示在旁边，和输出并排。
- **智能提示**：Python 用 Pyright，C 和 C++ 用 clangd，Rust 用 rust-analyzer。有补全、悬停说明、参数提示、格式化，写错了当场标出来。
- **单步调试**：Python、C、C++、Rust 都可以点行号设断点，逐行执行，看变量和调用栈，随时求值。段错误和 panic 会停在出错的那一行，死循环可以暂停看卡在哪里。
- **复习卡片**：读到的重点做成卡片，代码可以挖空，由 FSRS 算法安排下次复习的时间，也能导出到 Anki。
- **资料页**：指定一个文件夹，里面的 PDF 教材和论文自动列出封面。PDF 按自带目录变成章节，记住读到第几页，和网站教程一样左读右写。
- **Blender**：五条教程线路，配 17 个能直接运行的练习，从修改器、几何节点到合成数据、高斯泼溅和显著性视线。导入 `bpy` 的脚本直接交给已安装的 Blender 运行并出预览图，场景可以一键在 Blender 里打开。
- **阅读器**：页内查找，原色、护眼、夜间三种底色，选中文字可以摘录到笔记。
- **快速跳转与学习记录**：`Ctrl+P` 搜章节、文件、资料和操作。记录页有每天的学习时间和全部笔记。
- **从教程到编辑器**：网页代码块上有“放进编辑器”，没有 `main` 的片段会自动补全外壳。
- **出错讲人话**：段错误、越界、未定义符号等会解释原因，点错误跳到对应行。
- **测试用例、每章笔记、内置命令行**。
- **背景板**：高架、海岸、山岭、线路网四幅会动的画，按清晨、白天、傍晚、夜晚变化，也可以换成自己的图片。

## 安装

打开终端，粘贴一条命令。脚本会下载需要的文件，逐个核对 SHA-256，最后自动运行一遍各语言的自检。以后再执行同一条命令就是更新，代码和进度不会丢。

**Mac**（macOS 13 以上，Apple 芯片或 Intel）

```bash
curl -fsSL https://raw.githubusercontent.com/korekiyo2003-stack/CodeDesk/main/install/get.sh | bash
```

程序在 `~/Applications/CodeDesk.app`，代码和进度在 `~/CodeDesk`。不需要管理员密码，请预留 2.7 GB 空间，装 PyTorch 再加 1.5 GB。C、C++ 和 Rust 需要苹果的命令行开发者工具，没有时脚本会请系统弹出安装窗口。Intel Mac 没有新版 PyTorch，其余功能相同。

**Windows**（64 位，Windows 10 以上，在 PowerShell 里执行）

```powershell
$env:CODEDESK_DIR = 'D:\Apps\CodeDesk'   # 想装到的文件夹，可改
irm https://raw.githubusercontent.com/korekiyo2003-stack/CodeDesk/main/install/get.ps1 | iex
```

所有内容都在这一个文件夹里，不写注册表，不改 PATH。

想先看脚本再运行，可以克隆仓库后执行 `bash install/mac.sh`，或 `powershell -ExecutionPolicy Bypass -File install\windows.ps1 -Dir D:\Apps\CodeDesk`。

**Linux**（需要 Node.js 22 以上、gcc、g++、make、python3）

```bash
git clone https://github.com/korekiyo2003-stack/CodeDesk.git
cd CodeDesk/app && npm install && npm start
```

代码和进度在 `~/CodeDesk`，Rust 使用系统里已装的版本。C、C++ 和 Rust 的智能提示需要自己装 `clangd` 和 `rust-analyzer`。要单步调试这三种语言，把 [CodeLLDB](https://github.com/vadimcn/codelldb/releases/tag/v1.12.3) 的 vsix 解压，将里面的 `extension` 文件夹放到 `~/CodeDesk/toolchains/codelldb`。

PyTorch 体积大，不随安装脚本下载。打开软件后在“环境”页点“安装 PyTorch”，会按显卡选择版本。

使用方法见[使用说明](app/使用说明.md)。

## 教程

| 教程 | 作者 | 章数 | 许可 |
|---|---|---|---|
| [Python 官方教程](https://docs.python.org/zh-cn/3/tutorial/index.html) | Python 软件基金会 | 16 | PSF License |
| [Hello 算法](https://www.hello-algo.com/) | krahets | 117 | CC BY-NC-SA 4.0 |
| [C 语言教程（网道）](https://wangdoc.com/clang/) | 阮一峰 / 网道 | 39 | CC BY-SA 3.0 |
| [LearnCpp（英文）](https://www.learncpp.com/) | Alex | 30 | 免费阅读，非开源 |
| [现代 C++ 教程](https://changkun.de/modern-cpp/) | 欧长坤 | 16 | CC BY-NC-ND 4.0，代码 MIT |
| [Rust 程序设计语言](https://kaisery.github.io/trpl-zh-cn/) | Rust 官方，KaiserY 等译 | 111 | MIT（中文译本） |
| [Rust 语言圣经（BeatAI）](https://beatai.org/rust-course) | sunface | 261 | 见原仓库 |
| [AI 入门圣经（BeatAI）](https://beatai.org/learn-ai) | RethinkFun 等 | 144 | 见原仓库 |
| [动手学深度学习](https://zh.d2l.ai/) | 阿斯顿·张、李沐 等 | 280 | Apache-2.0 / CC BY-SA |
| [PyTorch 官方教程（英文）](https://docs.pytorch.org/tutorials/) | PyTorch | 9 | BSD-3-Clause |
| [Learn PyTorch（英文）](https://www.learnpytorch.io/) | Daniel Bourke | 13 | MIT |
| [Blender 手册（中文，按学习顺序排）](https://docs.blender.org/manual/zh-hans/5.2/) | Blender 文档团队 | 43 | CC BY-SA 4.0 |
| [Blender Python 入门（英文）](https://docs.blender.org/api/5.2/info_quickstart.html) | Blender 开发团队 | 17 | 见原站 |
| [VRM 角色制作（英文）](https://vrm-addon-for-blender.info/en-us/) | VRM Add-on for Blender | 7 | MIT |
| [用 Blender 做训练数据（英文）](https://dlr-rm.github.io/BlenderProc/examples/basics/basic/README.html) | Hugging Face 社区、德国宇航中心（DLR） | 20 | 课程见原站，BlenderProc 为 GPL-3.0 |
| [Blender 前沿（英文）](https://developer.blender.org/docs/release_notes/5.2/geometry_nodes/) | 各项目原作者 | 18 | 见各项目 |

教程内容都在作者的原站上，本仓库只保存目录和网址，不保存正文。

## 源码结构

```
app/main/      主进程：窗口、网页阅读器、编译运行、环境检测、自检
app/ui/        界面：编辑器、线路图、资料页、调试、智能提示、背景板（scene.js）、教程目录（catalog.json）
app/ui/pdf/    PDF 阅读页
app/py/        在 Python 和 Blender 里运行的小程序：图像后端、场景预览
install/       安装脚本和下载清单（packages.txt，含 SHA-256）
tools/         生成教程目录、整理前端依赖、真机验收脚本
```

## 许可

本项目的代码、图标和背景画采用 [MIT 许可证](LICENSE)。教程的目录与正文版权归各自作者，以上表的许可为准。第三方组件见 [THIRD_PARTY.md](THIRD_PARTY.md)。
