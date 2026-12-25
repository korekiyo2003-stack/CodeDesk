import bpy
from math import cos, sin, tau

# 物体只存位置，形状存在它指向的“网格数据”里。多个物体可以共用一份网格
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)

bpy.ops.mesh.primitive_monkey_add()
first = bpy.context.object
for i in range(1, 6):
    # 只新建物体，不复制网格
    copy = bpy.data.objects.new(f"共用_{i}", first.data)
    copy.location = (4 * cos(i * tau / 6), 4 * sin(i * tau / 6), 0)
    # 放进集合才会出现在场景里
    bpy.context.collection.objects.link(copy)
first.location = (4, 0, 0)

print("物体", len(bpy.data.objects), "个，网格", first.data.users, "人共用")
for v in first.data.vertices:  # 改一份网格，六个猴头一起变
    v.co.z *= 1.6

# 试一试：把 first.data 改成 first.data.copy()，再看上面这段只影响谁
