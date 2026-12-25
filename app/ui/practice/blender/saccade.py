import bpy
import random
from math import atan2, degrees, hypot, radians

# 眼睛不是匀速转动的：盯住一处（注视），再极快地跳到下一处（扫视）
# 扫视时长随幅度增加，常用的近似是 时长 ≈ 2.2 毫秒/度 × 幅度 + 21 毫秒（Carpenter, 1988）
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
scene = bpy.context.scene
scene.render.fps = 60  # 24 帧每秒装不下几十毫秒的扫视
random.seed(4)

def paint(name, rgb):
    m = bpy.data.materials.new(name)
    next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"].default_value = (*rgb, 1)
    return m

bpy.ops.mesh.primitive_uv_sphere_add(segments=64, ring_count=48, rotation=(radians(90), 0, 0))
eye = bpy.context.object
# 让球的极点朝向 -Y，瞳孔就在那里
bpy.ops.object.transform_apply(rotation=True)
eye.data.shade_smooth()
for m in (paint("眼白", (0.9, 0.88, 0.86)), paint("虹膜", (0.05, 0.25, 0.4)), paint("瞳孔", (0.005, 0.005, 0.005))):
    eye.data.materials.append(m)
for f in eye.data.polygons:
    a = degrees(atan2(hypot(f.center.x, f.center.z), -f.center.y))
    f.material_index = 2 if a < 12 else 1 if a < 28 else 0

frame, yaw, pitch = 1, 0.0, 0.0
def key(f):
    eye.rotation_euler = (radians(pitch), 0, radians(yaw))
    eye.keyframe_insert("rotation_euler", frame=f)

key(1)
for i in range(8):
    # 注视 200 到 450 毫秒
    frame += round(random.uniform(0.2, 0.45) * 60)
    key(frame)
    ny, np_ = random.uniform(-25, 25), random.uniform(-12, 12)
    size = hypot(ny - yaw, np_ - pitch)
    ms = 2.2 * size + 21
    yaw, pitch = ny, np_
    frame += max(1, round(ms / 1000 * 60))
    key(frame)
    print(f"扫视 {i + 1}  幅度 {size:4.1f}°  时长 {ms:3.0f} 毫秒")
scene.frame_end = frame

bpy.ops.object.camera_add(location=(0, -6, 0), rotation=(radians(90), 0, 0))
scene.camera = bpy.context.object
bpy.ops.object.light_add(type="AREA", location=(2, -4, 4), rotation=(radians(45), 0, radians(25)))
bpy.context.object.data.energy, bpy.context.object.data.size = 400, 3
scene.render.resolution_x, scene.render.resolution_y = 640, 640
scene.frame_set(frame)
# 点“在 Blender 里打开”，按空格播放。再把帧率改成 24，看扫视变得多迟钝
