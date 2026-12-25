"""Blender 线路的目录。gen_catalog.py 会引用这里；只改 Blender 部分时可以单独运行：
python -I blender_catalog.py <catalog.json>
每行是“标题|网址后半段|练习文件名”，练习在 app/ui/practice/blender/ 里，可以不写。以 # 开头的行是分组。"""
import json,sys
M='https://docs.blender.org/manual/zh-hans/5.2/'
A='https://docs.blender.org/api/5.2/'
V='https://vrm-addon-for-blender.info/en-us/'
B='https://dlr-rm.github.io/BlenderProc/examples/'
H='https://huggingface.co/learn/computer-vision-course/unit10/'
R='https://developer.blender.org/docs/release_notes/'
I='https://infinigen.cs.princeton.edu/docs/latest/'
G='https://github.com/'
X='https://arxiv.org/abs/'

def rows(base,text):
    out=[]
    for l in text.strip().splitlines():
        if l.startswith('#'): out.append({'t':l[1:].strip(),'c':[]});continue
        t,u,*ex=l.split('|')
        c={'t':t,'u':u if u.startswith('https:') else base+u}
        if ex: c['ex']=ex[0]
        out[-1]['c'].append(c)
    return out

manual=rows(M,'''
# 一、界面和物体
Blender 是什么|getting_started/about/index.html
窗口和区域怎样划分|interface/window_system/index.html
三维视图|editors/3dview/index.html
物体、父子关系与集合|scene_layout/object/index.html|transform
集合|scene_layout/collections/collections.html
# 二、建模
建模概览|modeling/introduction.html
网格：点、边、面与法线|modeling/meshes/index.html|bmesh_cup
曲线|modeling/curves/index.html
修改器：不破坏原模型|modeling/modifiers/index.html|modifiers
阵列修改器|modeling/modifiers/generate/array.html|modifiers
布尔修改器|modeling/modifiers/generate/booleans.html|modifiers
雕刻|sculpt_paint/sculpting/index.html
# 三、几何节点
什么是几何节点|modeling/geometry_nodes/introduction.html|scatter
字段：每个点各算各的|modeling/geometry_nodes/fields.html|scatter
实例：几万个物体不占内存|modeling/geometry_nodes/instances.html|scatter
属性|modeling/geometry_nodes/attributes_reference.html|mesh
重复区：节点里的循环|modeling/geometry_nodes/utilities/repeat_zone.html|repeat_zone
模拟区：记住上一帧|modeling/geometry_nodes/simulation/simulation_zone.html|simulation_zone
# 四、材质、灯光与渲染
着色器节点|render/shader_nodes/index.html|material
原理化 BSDF：一个节点做大多数材质|render/shader_nodes/shader/principled.html|material
灯光|render/lights/index.html|light
相机|render/cameras.html|light
色彩管理：AgX 与 Standard|render/color_management/index.html|light
Cycles|render/cycles/index.html|light
EEVEE|render/eevee/index.html|light
渲染层与通道|render/layers/index.html|synth
合成|compositing/index.html|synth
# 五、动画与绑定
关键帧|animation/keyframes/index.html|saccade
动作与槽（新的动画数据结构）|animation/actions.html|saccade
骨架|animation/armatures/index.html|rig
约束|animation/constraints/index.html|rig
反向运动学约束|animation/constraints/tracking/ik_solver.html|rig
形态键：表情和口型|animation/shape_keys/index.html|shapekey
驱动器：让一个值控制另一个|animation/drivers/index.html|shapekey
Rigify：自动生成人物骨架|addons/rigify/index.html|rig
# 六、物理
刚体|physics/rigid_body/index.html
布料|physics/cloth/index.html
模拟节点|physics/simulation_nodes.html|simulation_zone
# 七、文件与自动化
数据块：Blender 怎样存东西|files/data_blocks.html|data
资产库|files/asset_libraries/index.html
导入与导出|files/import_export/index.html
命令行渲染|advanced/command_line/index.html
脚本与安全|advanced/scripting/index.html|data
''')
api=rows(A,'''
# 入门
快速上手|info_quickstart.html|data
整体结构|info_overview.html|data
API 参考的用法：上下文、数据、操作符|info_api_reference.html|transform
# 写得更好
推荐写法|info_best_practice.html|mesh
实用技巧|info_tips_and_tricks.html|data
进阶：把 Blender 当作 Python 模块|info_advanced_blender_as_bpy.html|synth
# 容易出错的地方
总览|info_gotcha.html|transform
内部数据与 Python 对象|info_gotchas_internal_data_and_python_objects.html|transform
网格的三种访问方式|info_gotchas_meshes.html|mesh
骨骼的三种形态|info_gotchas_armatures_and_bones.html|rig
操作符|info_gotchas_operators.html|modifiers
崩溃的常见原因|info_gotchas_crashes.html|data
文件路径与编码|info_gotchas_file_paths_and_encoding.html|synth
多线程|info_gotchas_threading.html
# 常用参考
bmesh：编辑网格|bmesh.html|bmesh_cup
mathutils：向量、矩阵、四元数|mathutils.html|transform
节点树|bpy.types.NodeTree.html|material
''')
vrm=rows(V,'''
# 开始
安装插件|installation/
从零做一个最简单的 VRM|create-simple-vrm-from-scratch/|shapekey
从零做一个人形 VRM|create-humanoid-vrm-from-scratch/|rig
# 材质与动画
PBR 材质|material-pbr/|material
MToon 卡通材质|material-mtoon/|material
VRM 动画|animation/|saccade
# 自动化
用 Python 操作 VRM|scripting-api/|shapekey
''')
synth=rows(B,'''
# 先懂概念（Hugging Face 计算机视觉课程）
合成数据是什么，为什么有用|'''+H+'''introduction|synth
合成数据集|'''+H+'''synthetic_datasets|synth
用 BlenderProc 渲染|'''+H+'''blenderProc|synth
点云|'''+H+'''point_clouds|splat
合成数据的难处|'''+H+'''challenges|synth
# BlenderProc 基础
第一个场景|basics/basic/README.html|synth
相机采样|basics/camera_sampling/README.html|synth
灯光采样|basics/light_sampling/README.html|light
操作物体|basics/entity_manipulation/README.html|data
操作材质|basics/material_manipulation/README.html|material
用物理摆放物体|basics/physics_positioning/README.html|synth
语义分割|basics/semantic_segmentation/README.html|synth
相机与物体的位姿|basics/camera_object_pose/README.html|synth
# BlenderProc 进阶
输出 COCO 标注|advanced/coco_annotations/README.html|synth
随机材质|advanced/material_randomizer/README.html|material
随机背景|advanced/random_backgrounds/README.html|synth
镜头畸变|advanced/lens_distortion/README.html|synth
双目匹配|advanced/stereo_matching/README.html|synth
光流|advanced/optical_flow/README.html|synth
点云输出|advanced/point_clouds/README.html|splat
''')
front=rows('','''
# 新版 Blender
【可用】5.2 几何节点更新：SDF 网格等|'''+R+'''5.2/geometry_nodes/|sdf
【实验】5.2 物理更新|'''+R+'''5.2/physics/|simulation_zone
【实验】几何节点做布料和头发（开发者博客）|https://code.blender.org/2026/07/geometry-nodes-physics/|simulation_zone
【可用】5.3 渲染更新：直接导入高斯泼溅|'''+R+'''5.3/rendering/|splat
# 高斯泼溅（3DGS）
【研究】原始论文与代码（SIGGRAPH 2023）|'''+G+'''graphdeco-inria/gaussian-splatting|splat
【可用】在 5.2 里显示泼溅的插件|'''+G+'''Kiri-Innovation/3dgs-render-blender-addon|splat
# 程序化世界与合成数据
【可用】Infinigen：全自动生成自然场景|'''+I+'''HelloWorld.html|scatter
【可用】Infinigen：全自动生成室内|'''+I+'''HelloRoom.html|synth
【可用】Infinigen：真值标注怎样输出|'''+I+'''GroundTruthAnnotations.html|synth
【可用】Kubric：带标注的视频数据|'''+G+'''google-research/kubric|synth
# AI 与三维
【研究】UniRig：自动绑骨（SIGGRAPH 2025）|'''+G+'''VAST-AI-Research/UniRig|rig
【研究】SkinTokens：UniRig 的后续|'''+G+'''VAST-AI-Research/SkinTokens|rig
【研究】TRELLIS.2：图片生成三维模型|'''+G+'''microsoft/TRELLIS.2|bmesh_cup
【研究】BlenderGym：语言模型改 Blender 场景能做到什么程度（CVPR 2025）|'''+X+'''2504.01786|data
# 角色的眼睛
【研究】让角色按显著性决定看哪里（TVCG 2023）|'''+G+'''igoude/saliency-driven-gaze|saliency_gaze
【研究】TalkingEyes：由语音生成眼神|'''+X+'''2501.09921|saccade
【研究】Infinite Gaze Generation：不限时长的视线生成|'''+X+'''2603.24938|saliency_gaze
【研究】ST-DiffEye：扩散模型生成眼动|'''+X+'''2606.15486|saccade
''')

def c(id,code,title,author,lic,level,site,intro,learn,before,sections):
    return dict(id=id,code=code,lang='blender',title=title,author=author,license=lic,level=level,site=site,intro=intro,learn=learn,before=before,sections=sections)
COURSES=[
 c('bl-manual','B1','Blender 手册（中文，按学习顺序排）','Blender 文档团队','CC BY-SA 4.0','入门到进阶',M,'官方中文手册，对应 5.2 长期支持版。原书是按菜单排的参考书，这里挑出主干，按“建模、节点、渲染、动画”的学习顺序重排。标着“练习”的章节，右边会放好一段能直接运行的脚本，改完再运行就能看到新画面。',['网格、修改器与布尔的配合','几何节点：字段、实例、重复区、模拟区','材质、布光、色彩管理','骨架、反向运动学、形态键与驱动器'],'会在三维视图里旋转、选择和移动物体即可。中文版有少数页面还没有翻译。',manual),
 c('bl-api','B2','Blender Python 入门（英文）','Blender 开发团队','见原站','进阶',A+'info_quickstart.html','官方写给脚本作者的说明，篇幅不长，却解释了大多数莫名其妙的报错：数据为什么没有更新、为什么会崩溃、三种骨骼有什么区别。',['数据块、上下文与操作符','用 numpy 一次读写整个网格','依赖图与求值后的物体','崩溃和内存失效的原因'],'会 Python 的函数、循环和类。',api),
 c('bl-vrm','B3','VRM 角色制作（英文）','VRM Add-on for Blender','MIT','进阶',V,'VRM 插件的官方教程，从零做出能在其他软件里使用的虚拟角色：骨架、卡通材质、表情和动画，最后用脚本批量处理。',['VRM 要求哪些骨骼','MToon 卡通材质的明暗分界','表情与形态键的对应','用脚本检查和导出'],'先读 B1 的第五部分，并在 Blender 里装好 VRM 插件，右边运行脚本时会自动启用它。',vrm),
 c('bl-synth','B4','用 Blender 做训练数据（英文）','Hugging Face 社区、德国宇航中心（DLR）','课程见原站，BlenderProc 为 GPL-3.0','进阶',B+'basics/basic/README.html','一次渲染同时得到图像、深度、分割和位姿，标注没有误差。先读概念，再跟着 BlenderProc 的例子做。右边的练习用 Blender 自带的功能实现同样的流程，能直接运行。',['相机内参、外参与坐标系','深度、分割掩码与 COCO 标注','域随机化','合成数据到真实数据的差距'],'会 Python，读过 B2 的快速上手。BlenderProc 自己带着 4.2 版 Blender，要在终端里用 blenderproc run 启动，它的代码不能放到右边直接运行。',synth),
 c('bl-front','B5','Blender 前沿（英文）','各项目原作者','见各项目','前沿',R+'5.2/geometry_nodes/','新功能、论文和开源项目，每一条都标了状态。【可用】现在就能装来用；【实验】开发者还在改，接口会变；【研究】论文代码，能跑，但安装麻烦、结果不稳定。右边的练习是便于理解的小型简化版，不是这些项目本身。',['SDF、XPBD 等新节点','高斯泼溅的数据怎样变成画面','自动绑骨、图片生成三维','显著性与角色的视线'],'读过 B1 的几何节点部分。论文类还需要深度学习基础。',front),
]
if __name__=='__main__':
    p=sys.argv[1];old=json.load(open(p,encoding='utf-8'))
    json.dump([x for x in old if x['lang']!='blender']+COURSES,open(p,'w',encoding='utf-8'),ensure_ascii=False,separators=(',',':'))
    for x in COURSES: print(x['id'],sum(len(s['c']) for s in x['sections']))
