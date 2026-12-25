import bpy

# 有向距离场（SDF）：每个格子存“离表面多远，里面为负”。布尔运算变成取最大最小值，不怕网格有重叠的面
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)

g = bpy.data.node_groups.new("SDF", "GeometryNodeTree")
g.interface.new_socket("几何", in_out="OUTPUT", socket_type="NodeSocketGeometry")
N, L = g.nodes.new, g.links.new
voxel = 0.04  # 越小越精细，占用按三次方增长

def grid(node):
    n = N("GeometryNodeMeshToSDFGrid")
    n.inputs["Voxel Size"].default_value = voxel
    L(node.outputs["Mesh"], n.inputs["Mesh"])
    return n.outputs[0]

box = N("GeometryNodeMeshCube")
box.inputs["Size"].default_value = (2, 2, 2)
ball = N("GeometryNodeMeshIcoSphere")
ball.inputs["Radius"].default_value = 1.3
ball.inputs["Subdivisions"].default_value = 5
cyl = N("GeometryNodeMeshCylinder")
cyl.inputs["Radius"].default_value = 0.55
cyl.inputs["Depth"].default_value = 4

both = N("GeometryNodeSDFGridBoolean")
both.operation = "INTERSECT"  # 交集 = max(a, b)
# 交集和并集不分先后，都接到同一个多输入口
L(grid(box), both.inputs["Grid 2"])
L(grid(ball), both.inputs["Grid 2"])
cut = N("GeometryNodeSDFGridBoolean")
cut.operation = "DIFFERENCE"  # 挖去 = max(a, -b)
L(both.outputs[0], cut.inputs["Grid 1"])
L(grid(cyl), cut.inputs["Grid 2"])
soft = N("GeometryNodeSDFGridMean")  # 对距离取平均，棱角变圆
soft.inputs["Iterations"].default_value = 2
L(cut.outputs[0], soft.inputs[0])
mesh = N("GeometryNodeGridToMesh")  # 取距离等于 0 的面，变回网格
L(soft.outputs[0], mesh.inputs[0])
smooth = N("GeometryNodeSetShadeSmooth")
L(mesh.outputs[0], smooth.inputs[0])
L(smooth.outputs[0], N("NodeGroupOutput").inputs[0])

o = bpy.data.objects.new("SDF", bpy.data.meshes.new("空"))
bpy.context.collection.objects.link(o)
o.modifiers.new("SDF", "NODES").node_group = g
print("面数", len(o.evaluated_get(bpy.context.evaluated_depsgraph_get()).data.polygons))

# 试一试：把 voxel 改成 0.1 和 0.02，比较精细程度和运行时间
