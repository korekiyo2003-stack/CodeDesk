import bpy
from mathutils import Matrix, Vector

# 反向运动学：只指定手的位置，由求解器算出肘和肩的角度。角色的手脚都这样绑
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)

arm = bpy.data.objects.new("骨架", bpy.data.armatures.new("骨架"))
bpy.context.collection.objects.link(arm)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode="EDIT")  # 骨骼只能在编辑模式里新建
# 肘部预先弯一点，求解器才知道往哪边弯
points = [(0, 0, 0), (0, 0.25, 1.5), (0, 0, 3), (0, 0, 3.5)]
last = None
for name, a, b in zip(("上臂", "前臂", "手"), points, points[1:]):
    bone = arm.data.edit_bones.new(name)
    bone.head, bone.tail, bone.parent, bone.use_connect = a, b, last, last is not None
    last = bone
bpy.ops.object.mode_set(mode="POSE")

goal = bpy.data.objects.new("目标", None)
goal.location = (1.6, -0.6, 1.8)
bpy.context.collection.objects.link(goal)
ik = arm.pose.bones["前臂"].constraints.new("IK")
ik.target, ik.chain_count = goal, 2  # 只解上臂和前臂两节
bpy.ops.object.mode_set(mode="OBJECT")

def skin(name, a, b):  # 每节骨骼一段网格，权重全部给它
    bpy.ops.mesh.primitive_cylinder_add(radius=0.22, depth=(Vector(b) - Vector(a)).length)
    o = bpy.context.object
    o.data.transform(Vector((0, 0, 1)).rotation_difference(Vector(b) - Vector(a)).to_matrix().to_4x4())
    o.data.transform(Matrix.Translation((Vector(a) + Vector(b)) / 2))
    # 顶点组名 = 骨骼名
    o.vertex_groups.new(name=name).add(range(len(o.data.vertices)), 1, "REPLACE")
    o.modifiers.new("骨架", "ARMATURE").object = arm

for name, a, b in zip(("上臂", "前臂", "手"), points, points[1:]):
    skin(name, a, b)
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.12, location=goal.location)

bpy.context.view_layer.update()
wrist = arm.matrix_world @ arm.pose.bones["前臂"].tail
print("目标", tuple(round(x, 3) for x in goal.location), "手腕", tuple(round(x, 3) for x in wrist))

# 试一试：把目标放到 (4, 0, 0)。手臂只有 3 米长，够不到时会怎样
