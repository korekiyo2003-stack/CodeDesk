import bpy
from mathutils import Matrix

# 模拟区域记得上一帧的结果。这里自己写一个最小的粒子模拟：速度受重力影响，落地反弹
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
scene = bpy.context.scene

g = bpy.data.node_groups.new("弹跳", "GeometryNodeTree")
g.interface.new_socket("几何", in_out="INPUT", socket_type="NodeSocketGeometry")
g.interface.new_socket("几何", in_out="OUTPUT", socket_type="NodeSocketGeometry")
N, L = g.nodes.new, g.links.new

def vmath(op, a, b):
    n = N("ShaderNodeVectorMath")
    n.operation = op
    for s, v in zip([s for s in n.inputs if s.enabled], (a, b)):
        if hasattr(v, "node"):
            L(v, s)
        else:
            s.default_value = v
    return n.outputs[0]

gin, gout = N("NodeGroupInput"), N("NodeGroupOutput")
points = N("GeometryNodeMeshToPoints")
points.inputs["Radius"].default_value = 0.09
L(gin.outputs[0], points.inputs[0])
start, end = N("GeometryNodeSimulationInput"), N("GeometryNodeSimulationOutput")
start.pair_with_output(end)
L(points.outputs[0], start.inputs["Geometry"])
dt = start.outputs["Delta Time"]

# 速度存成点上的属性，跟着点走
vel = N("GeometryNodeInputNamedAttribute")
vel.data_type = "FLOAT_VECTOR"
vel.inputs["Name"].default_value = "v"
pos = N("GeometryNodeInputPosition").outputs[0]
gravity = N("ShaderNodeCombineXYZ")
grav = N("ShaderNodeMath")
grav.operation = "MULTIPLY"
grav.inputs[1].default_value = -9.8
L(dt, grav.inputs[0])
L(grav.outputs[0], gravity.inputs["Z"])
# v += g·dt
newv = vmath("ADD", vel.outputs[0], gravity.outputs[0])
z = N("ShaderNodeSeparateXYZ")
L(pos, z.inputs[0])
under = N("FunctionNodeCompare")
under.operation = "LESS_THAN"
under.inputs[1].default_value = 0.09
L(z.outputs["Z"], under.inputs[0])
down = N("ShaderNodeSeparateXYZ")
L(newv, down.inputs[0])
falling = N("FunctionNodeCompare")
falling.operation = "LESS_THAN"
L(down.outputs["Z"], falling.inputs[0])
# 在地面以下，而且还在往下走，才反弹
hit = N("FunctionNodeBooleanMath")
L(under.outputs[0], hit.inputs[0])
L(falling.outputs[0], hit.inputs[1])
pick = N("GeometryNodeSwitch")
pick.input_type = "VECTOR"
L(hit.outputs[0], pick.inputs[0])
L(newv, pick.inputs[1])
L(vmath("MULTIPLY", newv, (0.9, 0.9, -0.6)), pick.inputs[2])
store = N("GeometryNodeStoreNamedAttribute")
store.data_type = "FLOAT_VECTOR"
store.inputs["Name"].default_value = "v"
L(start.outputs["Geometry"], store.inputs["Geometry"])
L(pick.outputs[0], store.inputs["Value"])
move = N("GeometryNodeSetPosition")  # x += v·dt
L(store.outputs[0], move.inputs[0])
scale = N("ShaderNodeVectorMath")
scale.operation = "SCALE"
v2 = N("GeometryNodeInputNamedAttribute")
v2.data_type = "FLOAT_VECTOR"
v2.inputs["Name"].default_value = "v"
L(v2.outputs[0], scale.inputs[0])
L(dt, scale.inputs["Scale"])
L(scale.outputs[0], move.inputs["Offset"])
L(move.outputs[0], end.inputs["Geometry"])
L(end.outputs["Geometry"], gout.inputs[0])

bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, radius=1, location=(0, 0, 0))
ball = bpy.context.object
ball.data.transform(Matrix.Translation((0, 0, 2.5)))
ball.modifiers.new("弹跳", "NODES").node_group = g
bpy.ops.mesh.primitive_plane_add(size=6)

for f in range(1, 41):  # 模拟依赖前一帧，必须从第 1 帧起逐帧推进
    scene.frame_set(f)
    if f % 8 == 0:
        ev = ball.evaluated_get(bpy.context.evaluated_depsgraph_get()).evaluated_geometry()
        zs = [p.co.z for p in ev.pointcloud.points]
        print(f"第 {f:2d} 帧  最低 {min(zs):.2f}  最高 {max(zs):.2f}")
