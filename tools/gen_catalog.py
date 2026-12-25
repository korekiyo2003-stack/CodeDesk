"""从各教程的开源仓库和线上目录生成 catalog.json。用法: python -I gen_catalog.py <仓库所在目录> <输出文件>
sources/ 里是 2026-12-22 从线上站点取得的目录：beatai.org 与 zh.d2l.ai 的线上版本已和旧仓库不同，以线上为准。"""
import json,re,subprocess,sys
from pathlib import Path
LIVE=Path(__file__).parent/'sources'
SRC,OUT=sys.argv[1:3]
def show(repo,path):
    return subprocess.run(['git','-C',f'{SRC}/{repo}','show',f'HEAD:{path}'],capture_output=True,text=True,check=True).stdout
def ch(t,u): return {'t':t.strip(),'u':u}

def mdbook(repo,base,fmt):
    secs=[];cur={'t':'开始','c':[]};secs.append(cur)
    for l in show(repo,'src/SUMMARY.md').splitlines():
        if m:=re.match(r'#+\s+(.*)',l):
            cur={'t':m[1],'c':[]};secs.append(cur);continue
        if m:=re.match(r'(\s*)(?:-\s*)?\[(.+?)\]\((.+?\.md)\)',l):
            cur['c'].append({**ch(m[2].replace('`',''),base+fmt(m[3])),'d':len(m[1])//2})
    return [s for s in secs if s['c']]

def beat(meta):
    out=[]
    for s in json.loads((LIVE/meta).read_text())['sections']:
        c=[]
        def walk(items,d):
            for i in items:
                if i.get('path'): c.append({**ch(i['title'],'https://beatai.org'+i['path']),'d':d})
                walk(i.get('items') or i.get('children') or [],d+1)
        walk(s.get('items') or [],0)
        if not c and s.get('path'): c=[ch(s['title'],'https://beatai.org'+s['path'])]
        out.append({'t':s['title'],'c':c})
    return out

def hello():
    out=[]
    nav=show('hello-algo','mkdocs.yml').split('\nnav:')[1]
    for l in nav.splitlines():
        l=l.replace('&nbsp;','').replace('  ',' ') if l.strip().startswith('- ') and False else l
        if m:=re.match(r'  - (.+):\s*$',l): out.append({'t':re.sub(r'\s*&nbsp;\s*',' ',m[1]),'c':[]})
        elif m:=re.match(r'    - (?:(.+?): )?(\S+\.md)',l):
            p=m[2][:-3]; p=p[:-5] if p.endswith('index') else p+'/'
            out[-1]['c'].append(ch(re.sub(r'\s*&nbsp;\s*',' ',m[1] or '本章导读'),'https://www.hello-algo.com/'+p))
    return [s for s in out if s['t'] not in('纸质书','参考文献')]

def d2l():
    out=[{'t':'准备','c':[]}];part=''
    for a,t in json.loads((LIVE/'d2l-zh-sidebar.json').read_text()):
        if a in('index.html','references.html'): continue
        url='https://zh.d2l.ai/'+a
        if re.match(r'\d+ ',t): out.append({'t':t.replace(' ','. ',1),'c':[ch('本章导读',url)]})
        elif re.match(r'\d+\.',t): out[-1]['c'].append(ch(t,url))
        elif len(out)==1: out[0]['c'].append(ch(t,url))
    return [x for x in out if x['c']]

def clang():
    a=[];b=[]
    for f,t in re.findall(r'- (\S+?\.md): (.+)',show('clang-tutorial','chapters.yml')):
        (b if f.startswith('lib/') else a).append(ch(t,'https://wangdoc.com/clang/'+f[:-3]))
    return [{'t':'语言核心','c':a},{'t':'标准库头文件','c':b}]
def moderncpp():
    names=['00-preface','01-intro','02-usability','03-runtime','04-containers','05-pointers','06-regex','07-thread','08-filesystem','09-others','10-cpp20','11-cpp23','12-cpp26','appendix1','appendix2','appendix3']
    r=[]
    for n in names:
        s=show('modern-cpp-tutorial',f'book/zh-cn/{n}.md')
        t=re.search(r'^(?:title:\s*(.+)|#\s+(.+))$',s,re.M); r.append(ch(t[1] or t[2],f'https://changkun.de/modern-cpp/zh-cn/{n}/'))
    return [{'t':'全书','c':r}]

PY='https://docs.python.org/zh-cn/3/tutorial/'
pyt=[ch(f'{i+1}. {t}' if i<15 else t,PY+u+'.html') for i,(t,u) in enumerate([('课前甜点','appetite'),('使用 Python 的解释器','interpreter'),('Python 速览','introduction'),('更多控制流工具','controlflow'),('数据结构','datastructures'),('模块','modules'),('输入与输出','inputoutput'),('错误和异常','errors'),('类','classes'),('标准库概览','stdlib'),('标准库概览（第二部分）','stdlib2'),('虚拟环境和包','venv'),('接下来？','whatnow'),('交互式编辑和编辑历史','interactive'),('浮点算术：问题和限制','floatingpoint'),('附录','appendix')])]
L='https://www.learncpp.com/cpp-tutorial/'
lc=[l.split('|') for l in '''第 0 章 入门与环境|introduction-to-these-tutorials
第 1 章 C++ 基础|statements-and-the-structure-of-a-program
第 2 章 函数与文件|introduction-to-functions
第 3 章 调试 C++ 程序|syntax-and-semantic-errors
第 4 章 基本数据类型|introduction-to-fundamental-data-types
第 5 章 常量与字符串|constant-variables-named-constants
第 6 章 运算符|operator-precedence-and-associativity
第 7 章 作用域、存储期与链接|compound-statements-blocks
第 8 章 控制流|control-flow-introduction
第 9 章 错误检测与处理|introduction-to-testing-your-code
第 10 章 类型转换、别名与推导|implicit-type-conversion
第 11 章 函数重载与函数模板|introduction-to-function-overloading
第 F 章 constexpr 函数|constexpr-functions
第 12 章 引用与指针|introduction-to-compound-data-types
第 13 章 枚举与结构体|introduction-to-program-defined-user-defined-types
第 14 章 类入门|introduction-to-object-oriented-programming
第 15 章 类进阶|the-hidden-this-pointer-and-member-function-chaining
第 16 章 动态数组 std::vector|introduction-to-containers-and-arrays
第 17 章 std::array 与 C 风格数组|introduction-to-stdarray
第 18 章 迭代器与算法|sorting-an-array-using-selection-sort
第 19 章 动态内存分配|dynamic-memory-allocation-with-new-and-delete
第 20 章 函数进阶（函数指针、lambda）|function-pointers
第 21 章 运算符重载|introduction-to-operator-overloading
第 22 章 移动语义与智能指针|introduction-to-smart-pointers-move-semantics
第 23 章 对象之间的关系|object-relationships
第 24 章 继承|introduction-to-inheritance
第 25 章 虚函数|pointers-and-references-to-the-base-class-of-derived-objects
第 26 章 模板与类|template-classes
第 27 章 异常|the-need-for-exceptions
第 28 章 输入输出流|input-and-output-io-streams'''.splitlines()]
P='https://docs.pytorch.org/tutorials/beginner/'
ptb=[ch(t,P+'basics/'+u+'.html') for t,u in [('学习基础：总览','intro'),('快速上手','quickstart_tutorial'),('张量 Tensors','tensorqs_tutorial'),('Dataset 与 DataLoader','data_tutorial'),('数据变换 Transforms','transforms_tutorial'),('搭建神经网络','buildmodel_tutorial'),('自动微分 autograd','autogradqs_tutorial'),('优化模型参数','optimization_tutorial'),('保存与加载模型','saveloadrun_tutorial')]]
Z='https://www.learnpytorch.io/'
ztm=[ch(t,Z+u+'/') for t,u in [('00 PyTorch 基础','00_pytorch_fundamentals'),('01 工作流基础','01_pytorch_workflow'),('02 神经网络分类','02_pytorch_classification'),('03 计算机视觉','03_pytorch_computer_vision'),('04 自定义数据集','04_pytorch_custom_datasets'),('05 代码模块化','05_pytorch_going_modular'),('06 迁移学习','06_pytorch_transfer_learning'),('07 实验追踪','07_pytorch_experiment_tracking'),('08 论文复现','08_pytorch_paper_replicating'),('09 模型部署','09_pytorch_model_deployment'),('PyTorch 2.0 速览','pytorch_2_intro'),('三种最常见的报错','pytorch_most_common_errors'),('速查表','pytorch_cheatsheet')]]

C=[]
def add(id,code,lang,title,author,lic,level,site,intro,learn,before,sections):
    C.append(dict(id=id,code=code,lang=lang,title=title,author=author,license=lic,level=level,site=site,intro=intro,learn=learn,before=before,sections=sections))
add('py-official','Py1','python','Python 官方教程','Python 软件基金会','PSF License','入门',PY+'index.html','语言作者团队维护的教程，跟随当前版本更新，术语最准确。篇幅短，适合边读边在右边逐段敲。',['控制流与函数参数的完整规则','列表、字典、集合与推导式','模块、异常、类与迭代器','浮点误差从哪里来'],'会用电脑即可；如果完全没写过程序，第 4 章起放慢速度。',[{'t':'教程正文','c':pyt}])
add('hello-algo','Py2','python','Hello 算法','krahets','CC BY-NC-SA 4.0','入门到进阶','https://www.hello-algo.com/','用动画图解讲数据结构与算法，每段代码都有 Python、C++、C、Rust 等多个版本，可以拿同一个算法对照几门语言。',['复杂度分析','链表、哈希表、树、堆、图','排序、搜索、分治、回溯','动态规划与贪心'],'学过任意一门语言的函数、循环和数组。',hello())
add('c-wangdoc','C1','c','C 语言教程（网道）','阮一峰 / 网道','CC BY-SA 3.0','入门','https://wangdoc.com/clang/','中文 C 教程，每个语法点都配短代码。后半部分按头文件讲标准库，写代码时可以当手册查。',['指针、数组与内存的关系','malloc / free 与内存管理','结构体、预处理器、文件操作','常用标准库头文件'],'零基础可读。',clang())
add('cpp-learncpp','C++1','cpp','LearnCpp（英文）','Alex','免费阅读，非开源','入门到进阶','https://www.learncpp.com/','从零讲起的英文 C++ 教程，讲解细，每章末有测验。这里列出每章第一课，章内用页面底部的 Next lesson 继续。',['从编译、链接讲起的完整基础','引用、指针与对象生命周期','类、继承、虚函数','移动语义、智能指针、模板'],'零基础可读，需要能读简单英文。',[{'t':'各章第一课','c':[ch(t,L+u+'/') for t,u in lc]}])
add('cpp-modern','C++2','cpp','现代 C++ 教程','欧长坤','CC BY-NC-ND 4.0，代码 MIT','进阶','https://changkun.de/modern-cpp/','集中讲 C++11 到 C++26 新增的语言特性和标准库，说明每个特性为了解决什么问题而出现。',['auto、lambda、右值引用','智能指针与新容器','并发与内存模型','C++20 到 C++26 的新特性'],'先会传统 C++，建议学完 LearnCpp 前 15 章再来。',moderncpp())
add('rs-book','Rs1','rust','Rust 程序设计语言','Rust 官方，KaiserY 等译','MIT（中文译本）','入门','https://kaisery.github.io/trpl-zh-cn/','官方 The Book 的中文版，对应 2024 edition。所有权、借用、生命周期的讲解顺序经过反复打磨，适合作为主线。',['所有权、借用与生命周期','枚举与模式匹配','trait 与泛型','并发、异步与一个 Web 服务器项目'],'写过任意一门语言会轻松很多。',mdbook('trpl-zh-cn','https://kaisery.github.io/trpl-zh-cn/',lambda p:p[:-3]+'.html'))
add('rs-course','Rs2','rust','Rust 语言圣经（BeatAI）','sunface','见原仓库','入门到进阶','https://beatai.org/rust-course','中文原创 Rust 教程，覆盖面比官方书更宽，后半有 Tokio、宏、性能与难点专题。原站 course.rs 现在会跳转到 beatai.org。',['从入门到自引用、unsafe、宏','Tokio 异步实战','常见编译错误的成因','性能优化'],'建议与官方书对照读。',beat('beatai-rust-course.json'))
add('dl-beatai','T1','pytorch','AI 入门圣经（BeatAI）','RethinkFun 等','见原仓库','入门','https://beatai.org/learn-ai','先用四篇短文讲 Transformer，再从向量、导数、概率讲起，一直到 Transformer、GPT、Llama 与 DeepSeek。数学部分放在模型之前，适合补基础。',['线性代数、微积分、概率','神经网络与反向传播','Transformer 的结构','GPT 类模型怎样演变'],'高中数学与 Python 基础。',beat('beatai-ai-course.json'))
add('dl-d2l','T2','pytorch','动手学深度学习','阿斯顿·张、李沐 等','Apache-2.0 / CC BY-SA','入门到进阶','https://zh.d2l.ai/','第二版，30 章。每个模型先讲公式，再从零实现，最后给出框架的简洁写法。代码块有多个框架标签，选 PyTorch 即可。',['张量、自动微分、线性回归','CNN、RNN、注意力与 Transformer','扩散模型与强化学习','深度学习要用到的数学'],'Python 基础与矩阵乘法。',d2l())
add('dl-official','T3','pytorch','PyTorch 官方教程（英文）','PyTorch','BSD-3-Clause','入门','https://docs.pytorch.org/tutorials/','官方的基础系列，用 FashionMNIST 走完一次完整训练流程，写法跟随当前版本。',['张量与 autograd','数据加载','定义、训练、保存模型'],'Python 基础。',[{'t':'Learn the Basics','c':ptb}])
add('dl-ztm','T4','pytorch','Learn PyTorch（英文）','Daniel Bourke','MIT','入门到进阶','https://www.learnpytorch.io/','以写代码为主的长篇教程，每章末有练习。讲张量形状与设备错误讲得很细，适合动手型学习。',['张量形状与常见报错','完整训练循环','自定义数据集与迁移学习','论文复现与部署'],'Python 基础。',[{'t':'全书','c':ztm}])
sys.path.insert(0,str(Path(__file__).parent)) # -I 不会加上脚本所在的文件夹
from blender_catalog import COURSES
C+=COURSES
json.dump(C,open(OUT,'w'),ensure_ascii=False,separators=(',',':'))
for c in C: print(c['id'],len(c['sections']),sum(len(s['c']) for s in c['sections']),c['sections'][-1]['c'][-1], [x for s in c['sections'] for x in s['c'] if not x['t'] or 'None' in x['t']][:3])
