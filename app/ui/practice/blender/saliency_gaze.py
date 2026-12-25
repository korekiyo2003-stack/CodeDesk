import bpy
import os
import numpy as np
from math import radians, tan
from mathutils import Vector

# 让角色自己决定看哪里。步骤取自 Goudé 等人的论文（IEEE TVCG 2023）：
# 渲染角色看到的画面 → 算显著图 → 乘上人眼的偏好 → 随机抽一个注视点 → 转动眼睛
# 论文用神经网络预测显著图。这里换成“中心与周围的差别”，只为看清流程，不能当研究结果用
here = os.path.dirname(__file__)
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
scene = bpy.context.scene
rng = np.random.default_rng(3)

def paint(name, rgb):
    m = bpy.data.materials.new(name)
    next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"].default_value = (*rgb, 1)
    return m

bpy.ops.mesh.primitive_plane_add(size=30)
for i in range(14):  # 灰色的盒子里混进一个红球
    bpy.ops.mesh.primitive_cube_add(size=0.8, location=(rng.uniform(-5, 5), rng.uniform(4, 9), 0.4), rotation=(0, 0, rng.uniform(0, 3)))
    bpy.context.object.data.materials.append(paint("灰", (0.4, 0.4, 0.4)))
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.5, location=(2.2, 5, 1.2))
bpy.context.object.data.materials.append(paint("红", (0.9, 0.05, 0.03)))
bpy.ops.object.light_add(type="SUN", rotation=(radians(45), 0, radians(20)))
bpy.context.object.data.energy = 3

eye = bpy.data.objects.new("眼睛", bpy.data.cameras.new("眼睛"))
scene.collection.objects.link(eye)
eye.location, eye.rotation_euler, eye.data.angle = (0, 0, 1.6), (radians(86), 0, 0), radians(80)
scene.camera = eye
W, H = 320, 200
r = scene.render
r.engine, scene.cycles.samples, scene.cycles.use_denoising = "CYCLES", 16, True
r.resolution_x, r.resolution_y, r.resolution_percentage, r.filepath = W, H, 100, os.path.join(here, "1_看到的画面.png")
bpy.ops.render.render(write_still=True)

def pixels(path):
    a = np.empty(W * H * 4, np.float32)
    bpy.data.images.load(path).pixels.foreach_get(a)
    return a.reshape(H, W, 4)[..., :3]

def blur(a, s):  # 高斯模糊，横竖各做一次
    k = np.exp(-0.5 * (np.arange(-3 * s, 3 * s + 1) / s) ** 2)
    k /= k.sum()
    for axis in (0, 1):
        pad = [(3 * s, 3 * s) if i == axis else (0, 0) for i in range(2)]
        a = np.apply_along_axis(np.convolve, axis, np.pad(a, pad, "edge"), k, "valid")
    return a

img = pixels(r.filepath)
R, G, B = img[..., 0], img[..., 1], img[..., 2]
# 亮度、红绿、蓝黄
channels = (img.mean(-1), R - G, B - (R + G) / 2)
sal = sum(np.abs(blur(c, 3) - blur(c, 18)) for c in channels)
yy, xx = np.mgrid[0:H, 0:W]
# 人更常看画面中间
bias = np.exp(-(((xx - W / 2) / (W * 0.35)) ** 2 + ((yy - H / 2) / (H * 0.35)) ** 2) / 2)
p = (sal * bias) ** 3  # 次方越大越专注，越小越散漫
p /= p.sum()

def save(name, rgb):
    im = bpy.data.images.new(name, W, H)
    im.pixels.foreach_set(np.dstack([np.clip(rgb, 0, 1), np.ones((H, W))]).astype(np.float32).ravel())
    im.filepath_raw, im.file_format = os.path.join(here, name), "PNG"
    im.save()

heat = (p / p.max()) ** 0.4
marked = img * 0.45 + np.dstack([heat, heat * 0.55, heat * 0]) * 0.7
f = W / 2 / tan(eye.data.angle_x / 2)
scene.view_layers.update()
seen, last = {}, None
for n in range(6):
    v, u = divmod(rng.choice(W * H, p=p.ravel()), W)
    marked[max(0, v - 3):v + 4, max(0, u - 3):u + 4] = (0, 1, 1) if n else (1, 1, 1)
    way = eye.matrix_world.to_quaternion() @ Vector(((u - W / 2) / f, (v - H / 2) / f, -1)).normalized()
    # 像素变回三维里的点
    hit, at, _, _, what, _ = scene.ray_cast(bpy.context.evaluated_depsgraph_get(), eye.location, way)
    name = what.active_material.name if hit and what.active_material else "地面或远处"
    print(f"注视 {n + 1}  像素 ({u}, {v})  看的是 {name}  距离 {(at - eye.location).length:.1f} 米" if hit else f"注视 {n + 1}  看向远处")
    # 返回抑制：刚看过的地方暂时不再看
    p *= 1 - 0.9 * np.exp(-((xx - u) ** 2 + (yy - v) ** 2) / (2 * 22 ** 2))
    p /= p.sum()
save("2_注视点.png", marked)
