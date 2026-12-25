import bpy
from math import radians

# 修改器从上到下依次计算，原网格始终不变。顺序不同，结果就不同
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)

bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0))
wall = bpy.context.object
wall.scale = (6, 0.4, 3)
# 缩放不为 1 时，倒角宽度会被一起拉变形
bpy.ops.object.transform_apply(scale=True)

bpy.ops.mesh.primitive_cylinder_add(radius=0.35, depth=2, rotation=(radians(90), 0, 0), location=(-2.4, 0, 0.4))
hole = bpy.context.object
hole.display_type = "WIRE"
hole.hide_render = True  # 只当刀用，不渲染

array = hole.modifiers.new("阵列", "ARRAY")
array.count = 5
array.use_relative_offset = False
array.use_constant_offset = True
array.constant_offset_displace = (1.2, 0, 0)

cut = wall.modifiers.new("挖洞", "BOOLEAN")
cut.operation, cut.object, cut.solver = "DIFFERENCE", hole, "EXACT"
# 放在布尔后面，洞口才有倒角
edge = wall.modifiers.new("倒角", "BEVEL")
edge.width, edge.segments, edge.limit_method = 0.04, 3, "ANGLE"

# 想拿到修改器算完的结果，要问依赖图
deps = bpy.context.evaluated_depsgraph_get()
print("原网格面数", len(wall.data.polygons), "计算后", len(wall.evaluated_get(deps).data.polygons))

# 试一试：wall.modifiers.move(1, 0) 把倒角移到布尔前面，再比较洞口
