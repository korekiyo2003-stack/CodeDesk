import bpy
from mathutils import Matrix

# 形态键存的是每个顶点的偏移。驱动器让一个数控制它，眨眼、口型都这样做
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)

ctrl = bpy.data.objects.new("控制器", None)
ctrl["眨眼"] = 0.0
bpy.context.collection.objects.link(ctrl)

def paint(name, rgb):
    m = bpy.data.materials.new(name)
    next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"].default_value = (*rgb, 1)
    return m

skin, white, iris = paint("皮肤", (0.75, 0.4, 0.28)), paint("眼白", (0.9, 0.9, 0.9)), paint("虹膜", (0.02, 0.1, 0.16))

def lid(x, value):
    """一片上眼睑：基础形状在上方，形态键把它拉下来盖住眼球"""
    bpy.ops.mesh.primitive_uv_sphere_add(segments=64, ring_count=48, radius=1, location=(x, 0, 0))
    eye = bpy.context.object
    # 让球的极点朝前（-Y），虹膜才是圆的
    eye.data.transform(Matrix.Rotation(1.5708, 4, "X"))
    eye.data.shade_smooth()
    eye.data.materials.append(white)
    eye.data.materials.append(iris)
    for f in eye.data.polygons:
        # 朝前（-Y）的一小块当虹膜
        f.material_index = f.center.y < -0.88
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=1.06, location=(x, 0, 0))
    o = bpy.context.object
    o.data.shade_smooth()
    o.data.materials.append(skin)
    o.shape_key_add(name="基型")
    close = o.shape_key_add(name="闭眼")
    for i, v in enumerate(o.data.vertices):
        t = (v.co.z / 1.06 + 1) / 2  # 0 在最下面，1 在最上面
        up = v.co.copy()
        # 睁眼：整片压缩到眼球上部
        up.z = 1.06 * (0.55 + 0.45 * t)
        r = max(0, 1.06 ** 2 - up.z ** 2) ** 0.5
        flat = v.co.xy.length or 1
        # 贴着球面走，不会穿进眼球
        up.x, up.y = v.co.x / flat * r, v.co.y / flat * r
        down = up.copy()
        down.z = 1.06 * (-0.6 + 1.6 * t)
        r = max(0, 1.06 ** 2 - down.z ** 2) ** 0.5
        down.x, down.y = v.co.x / flat * r, v.co.y / flat * r
        o.data.shape_keys.key_blocks["基型"].data[i].co = up
        close.data[i].co = down
    close.value = value
    return close

for x, value in ((-3.6, 0), (-1.2, 0.35), (1.2, 0.7)):
    lid(x, value)

driven = lid(3.6, 0)
d = driven.driver_add("value").driver  # 最右边这只由控制器驱动
d.type = "SCRIPTED"
var = d.variables.new()
var.name = "b"
var.targets[0].id, var.targets[0].data_path = ctrl, '["眨眼"]'
# 可以写任意表达式，例如闭得比控制器快一点
d.expression = "min(1, b * 1.2)"
ctrl["眨眼"] = 0.9
ctrl.update_tag()
bpy.context.view_layer.update()
print("控制器 0.9，形态键", round(driven.value, 3))

cam = bpy.data.objects.new("相机", bpy.data.cameras.new("相机"))
cam.location, cam.rotation_euler, cam.data.lens = (0, -16, 0), (1.5708, 0, 0), 55
bpy.context.collection.objects.link(cam)
bpy.context.scene.camera = cam
bpy.context.scene.render.resolution_x, bpy.context.scene.render.resolution_y = 960, 360
# 从左到右：睁眼、0.35、0.7、由控制器驱动。选中“控制器”，在物体属性的自定义属性里拖动它试试
