import bpy
from math import radians
from mathutils import Matrix, Vector

# 子物体的世界矩阵 = 父物体矩阵 @ 自己的局部矩阵。骨骼、相机、眼球朝向都是这条规则
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)

def cube(name, size, parent=None, at=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1)
    o = bpy.context.object
    o.name, o.parent, o.location = name, parent, at
    # 让原点落在底部，当关节用
    o.data.transform(Matrix.Diagonal((*size, 1)) @ Matrix.Translation((0, 0, 0.5)))
    return o

upper = cube("上臂", (0.6, 0.6, 2))
lower = cube("前臂", (0.45, 0.45, 1.8), upper, (0, 0, 2))
hand = cube("手", (0.7, 0.3, 0.6), lower, (0, 0, 1.8))
upper.rotation_euler.y = radians(25)
lower.rotation_euler.y = radians(60)

# 还是旧值：Blender 等到需要时才计算
print("更新前", hand.matrix_world.translation)
bpy.context.view_layer.update()
print("更新后", hand.matrix_world.translation)
tip = upper.matrix_basis @ lower.matrix_basis @ hand.matrix_basis @ Vector((0, 0, 0))
print("自己乘", tip)  # 和上一行相同

# 试一试：只改 upper 的角度，看手的世界坐标怎样跟着变
