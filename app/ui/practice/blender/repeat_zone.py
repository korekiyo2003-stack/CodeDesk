import bpy
from mathutils import Matrix

# 重复区域等于节点里的 for 循环：每一轮把上一轮的结果缩小、旋转，再和自己合并
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)

g = bpy.data.node_groups.new("分形", "GeometryNodeTree")
g.interface.new_socket("几何", in_out="INPUT", socket_type="NodeSocketGeometry")
g.interface.new_socket("几何", in_out="OUTPUT", socket_type="NodeSocketGeometry")
N, L = g.nodes.new, g.links.new
gin, gout = N("NodeGroupInput"), N("NodeGroupOutput")
start, end = N("GeometryNodeRepeatInput"), N("GeometryNodeRepeatOutput")
# 一进一出要配对，中间的节点才算循环体
start.pair_with_output(end)
start.inputs["Iterations"].default_value = 7
L(gin.outputs[0], start.inputs["Geometry"])

join = N("GeometryNodeJoinGeometry")
for turn in ((0.45, 0.2, 0.6), (-0.5, 0.1, 1.7)):
    t = N("GeometryNodeTransform")
    # 接在树干顶端
    t.inputs["Translation"].default_value = (0, 0, 1)
    t.inputs["Rotation"].default_value = turn
    t.inputs["Scale"].default_value = (0.74, 0.74, 0.74)
    L(start.outputs["Geometry"], t.inputs["Geometry"])
    L(t.outputs[0], join.inputs[0])
L(gin.outputs[0], join.inputs[0])  # 每一轮都重新加上树干
L(join.outputs[0], end.inputs["Geometry"])
L(end.outputs["Geometry"], gout.inputs[0])

bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=0.12, radius2=0.08, depth=1, location=(0, 0, 0))
tree = bpy.context.object
tree.data.transform(Matrix.Translation((0, 0, 0.5)))
tree.modifiers.new("分形", "NODES").node_group = g

deps = bpy.context.evaluated_depsgraph_get()
# 2^0 + 2^1 + … + 2^7 = 255
print("一根树干变成", len(tree.evaluated_get(deps).data.polygons) // 10, "根")
