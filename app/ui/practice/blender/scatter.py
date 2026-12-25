import bpy

# 撒草的完整做法：按噪波决定密度，坡陡不长，靠近石头不长，大小和朝向随机
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)

def color(name, rgb):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*rgb, 1)
    next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"].default_value = (*rgb, 1)
    return m

blade = bpy.data.meshes.new("草叶")
blade.from_pydata([(-0.03, 0, 0), (0.03, 0, 0), (-0.02, 0.05, 0.25), (0.02, 0.05, 0.25), (0, 0.16, 0.45)], [], [(0, 1, 3, 2), (2, 3, 4)])
blade.materials.append(color("草", (0.12, 0.4, 0.08)))
grass = bpy.data.objects.new("草叶", blade)
grass.hide_render = True
bpy.context.collection.objects.link(grass)

bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=0.9, location=(0.8, -0.4, 0.2))
rock = bpy.context.object
rock.data.materials.append(color("石", (0.35, 0.34, 0.32)))
bpy.ops.mesh.primitive_grid_add(x_subdivisions=60, y_subdivisions=60, size=8)
ground = bpy.context.object
for v in ground.data.vertices:
    v.co.z = 0.9 * max(0, -v.co.x - 1.5) ** 1.5  # 左边是一段陡坡
ground.data.materials.append(color("土", (0.2, 0.13, 0.08)))

g = bpy.data.node_groups.new("撒草", "GeometryNodeTree")
g.interface.new_socket("几何", in_out="INPUT", socket_type="NodeSocketGeometry")
g.interface.new_socket("几何", in_out="OUTPUT", socket_type="NodeSocketGeometry")
dens = g.interface.new_socket("密度", in_out="INPUT", socket_type="NodeSocketFloat")
dens.default_value = 260  # 暴露出来，修改器面板里就能调

def node(kind, **at):
    n = g.nodes.new(kind)
    for k, v in at.items():
        setattr(n, k, v)
    return n

def link(a, b):
    g.links.new(a, b)

def math(op, a, b):
    n = node("ShaderNodeMath", operation=op)
    for s, v in zip(n.inputs, (a, b)):
        if isinstance(v, (int, float)):
            s.default_value = v
        else:
            link(v, s)
    return n.outputs[0]

gin, gout = node("NodeGroupInput"), node("NodeGroupOutput")
noise = node("ShaderNodeTexNoise")
noise.inputs["Scale"].default_value = 0.8
# 遮罩一：成片生长
patch = math("GREATER_THAN", noise.outputs[0], 0.45)
up = node("ShaderNodeSeparateXYZ")
link(node("GeometryNodeInputNormal").outputs[0], up.inputs[0])
# 遮罩二：法线朝上的才算平地
flat = math("GREATER_THAN", up.outputs["Z"], 0.75)
info = node("GeometryNodeObjectInfo", transform_space="RELATIVE")
info.inputs["Object"].default_value = rock
near = node("GeometryNodeProximity")
link(info.outputs["Geometry"], near.inputs[0])
# 遮罩三：离石头 25 厘米以上
away = math("GREATER_THAN", near.outputs["Distance"], 0.25)

spread = node("GeometryNodeDistributePointsOnFaces")
link(gin.outputs[0], spread.inputs["Mesh"])
link(math("MULTIPLY", gin.outputs[1], math("MULTIPLY", patch, math("MULTIPLY", flat, away))), spread.inputs["Density"])

turn, size = node("FunctionNodeRandomValue", data_type="FLOAT_VECTOR"), node("FunctionNodeRandomValue")
for s, v in ((turn.inputs["Min"], (-0.3, -0.3, 0)), (turn.inputs["Max"], (0.3, 0.3, 6.28)), (size.inputs["Min"], 0.5), (size.inputs["Max"], 1.4)):
    s.default_value = v
blades = node("GeometryNodeObjectInfo")
blades.inputs["Object"].default_value = grass
blades.inputs["As Instance"].default_value = True
# 实例只存位置，几万根草共用一份网格
put = node("GeometryNodeInstanceOnPoints")
link(spread.outputs["Points"], put.inputs["Points"])
link(blades.outputs["Geometry"], put.inputs["Instance"])
link(turn.outputs[0], put.inputs["Rotation"])
link(size.outputs[0], put.inputs["Scale"])
join = node("GeometryNodeJoinGeometry")
link(gin.outputs[0], join.inputs[0])
link(put.outputs[0], join.inputs[0])
link(join.outputs[0], gout.inputs[0])
ground.modifiers.new("撒草", "NODES").node_group = g

deps = bpy.context.evaluated_depsgraph_get()
print("草叶", sum(i.is_instance for i in deps.object_instances), "根")
# 试一试：把石头挪到别处再运行，草会自动让开。也可以把这三个遮罩加进你自己场景的撒草节点
