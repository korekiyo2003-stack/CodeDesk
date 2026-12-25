import bpy
from math import radians
from mathutils import Vector

# 三点布光：主光定形状，补光提暗部，轮廓光把人物和背景分开
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
scene = bpy.context.scene

bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 0, -1))
bpy.ops.mesh.primitive_monkey_add(rotation=(radians(-10), 0, radians(20)))
head = bpy.context.object
head.data.shade_smooth()
head.modifiers.new("细分", "SUBSURF").render_levels = 2

def look(o, target):  # 相机和灯都沿自己的 -Z 方向看
    o.rotation_euler = (Vector(target) - o.location).to_track_quat("-Z", "Y").to_euler()

def area(name, at, watt, size, color):
    data = bpy.data.lights.new(name, "AREA")
    # 面积越大，影子边缘越软
    data.energy, data.size, data.color = watt, size, color
    o = bpy.data.objects.new(name, data)
    o.location = at
    scene.collection.objects.link(o)
    look(o, (0, 0, 0))

area("主光", (-3, -4, 4), 500, 1.5, (1, 0.9, 0.78))
area("补光", (4, -3, 1), 90, 4, (0.7, 0.82, 1))
area("轮廓光", (2, 4, 3), 600, 0.8, (1, 1, 1))
scene.world.node_tree.nodes["Background"].inputs[1].default_value = 0.05

cam = bpy.data.objects.new("相机", bpy.data.cameras.new("相机"))
cam.data.lens = 85  # 85mm 透视变形小，适合拍脸
cam.location = (0, -8.5, 0.8)
scene.collection.objects.link(cam)
look(cam, (0, 0, 0))
scene.camera = cam
scene.render.resolution_x, scene.render.resolution_y = 900, 900
# 过亮处会平滑褪色，不会直接变成纯色块
scene.view_settings.view_transform = "AgX"

# 试一试：把三盏灯的 watt 逐个改成 0，看各自负责什么
