import bpy
import colorsys
import json
import os
import random
import numpy as np
from math import radians, tan
from mathutils import Vector

# 一次渲染同时得到彩色图、深度和分割掩码。这正是合成数据的价值：标注不用人画，而且没有误差
here = os.path.dirname(__file__)
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
scene, layer = bpy.context.scene, bpy.context.view_layer
random.seed(1)

bpy.ops.mesh.primitive_plane_add(size=40)
spots = []
while len(spots) < 7:  # 位置随机，但不让物体互相穿插
    spot = Vector((random.uniform(-2.7, 2.7), random.uniform(-2, 3)))
    if all((spot - s).length > 1.45 for s in spots):
        spots.append(spot)
# 域随机化：每个物体的形状、位置、颜色都随机
for i, spot in enumerate(spots, 1):
    make = random.choice((bpy.ops.mesh.primitive_cube_add, bpy.ops.mesh.primitive_uv_sphere_add, bpy.ops.mesh.primitive_cone_add))
    make(location=(*spot, 0.5), rotation=(0, 0, random.uniform(0, 3)))
    o = bpy.context.object
    o.scale = (0.5, 0.5, 0.5)
    o.pass_index = i  # 掩码里的编号
    m = bpy.data.materials.new(f"色{i}")
    next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"].default_value = (random.random(), random.random(), random.random(), 1)
    o.data.materials.append(m)
bpy.ops.object.light_add(type="SUN", rotation=(radians(40), 0, radians(30)))
bpy.context.object.data.energy = 3

cam = bpy.data.objects.new("相机", bpy.data.cameras.new("相机"))
scene.collection.objects.link(cam)
cam.location = (0, -7, 4)
cam.rotation_euler = (Vector((0, 0, 0.3)) - cam.location).to_track_quat("-Z", "Y").to_euler()
scene.camera = cam

W, H = 480, 360
r = scene.render
r.engine, scene.cycles.samples, scene.cycles.use_denoising = "CYCLES", 16, True
r.resolution_x, r.resolution_y, r.resolution_percentage = W, H, 100
layer.use_pass_z = layer.use_pass_object_index = True

# 5.0 起，合成器用的是独立的节点组
tree = bpy.data.node_groups.new("输出", "CompositorNodeTree")
scene.compositing_node_group = tree
layers, save = tree.nodes.new("CompositorNodeRLayers"), tree.nodes.new("CompositorNodeOutputFile")
save.directory, save.file_name = bpy.app.tempdir, "pass"
save.format.media_type = "IMAGE"
# 深度是实数，不能存成 8 位图片
save.format.file_format, save.format.color_depth = "OPEN_EXR", "32"
for name in ("Depth", "Object Index"):
    save.file_output_items.new("FLOAT", name.replace(" ", ""))
    tree.links.new(layers.outputs[name], save.inputs[name.replace(" ", "")])
r.filepath = os.path.join(here, "彩色.png")
bpy.ops.render.render(write_still=True)

def read(word):
    name = next(f for f in os.listdir(bpy.app.tempdir) if word in f and f.endswith(".exr"))
    img = bpy.data.images.load(os.path.join(bpy.app.tempdir, name))
    a = np.empty(W * H * 4, np.float32)
    img.pixels.foreach_get(a)
    # Blender 的图像从左下角开始
    return a.reshape(H, W, 4)[..., 0]

def write(name, rgb):
    img = bpy.data.images.new(name, W, H)
    img.pixels.foreach_set(np.dstack([rgb, np.ones((H, W))]).astype(np.float32).ravel())
    img.filepath_raw, img.file_format = os.path.join(here, name), "PNG"
    img.save()

depth, mask = read("Depth"), read("ObjectIndex").round().astype(int)
near = 1 - np.clip((depth - 4) / 10, 0, 1)
write("深度.png", np.repeat(near[..., None], 3, 2))
write("掩码.png", np.array([(0, 0, 0)] + [colorsys.hsv_to_rgb(i / 7, 0.8, 1) for i in range(7)])[mask])

f = W / 2 / tan(cam.data.angle_x / 2)  # 内参：以像素为单位的焦距
with open(os.path.join(here, "camera.json"), "w", encoding="utf-8") as fp:
    json.dump({"K": [[f, 0, W / 2], [0, f, H / 2], [0, 0, 1]], "cam2world": [list(x) for x in cam.matrix_world]}, fp, indent=1)

# 检查标注：把物体中心用内参外参投影到像素，再和深度图对比
scene.view_layers.update()
o = next(o for o in scene.objects if o.pass_index == 3)
p = cam.matrix_world.inverted() @ o.matrix_world.translation
u, v = f * p.x / -p.z + W / 2, f * p.y / -p.z + H / 2
print(f"3 号物体中心投影到 ({u:.0f}, {v:.0f})，掩码值 {mask[int(v), int(u)]}；中心深度 {-p.z:.2f}，表面深度 {depth[int(v), int(u)]:.2f}")
print("每个物体的像素数", np.bincount(mask.ravel(), minlength=8)[1:].tolist())
