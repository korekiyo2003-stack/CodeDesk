import bpy

# 材质是一张节点图。左边是写实材质，右边把明暗压成色阶，就是卡通渲染的核心
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)

def ball(x, mat):
    bpy.ops.mesh.primitive_monkey_add(location=(x, 0, 0), rotation=(0, 0, 0.5))
    o = bpy.context.object
    o.modifiers.new("细分", "SUBSURF").render_levels = 2
    o.data.shade_smooth()
    o.data.materials.append(mat)

real = bpy.data.materials.new("旧金属")
nt = real.node_tree
bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
noise = nt.nodes.new("ShaderNodeTexNoise")
noise.inputs["Scale"].default_value = 6
noise.inputs["Detail"].default_value = 8
bsdf.inputs["Base Color"].default_value = (0.75, 0.42, 0.2, 1)
bsdf.inputs["Metallic"].default_value = 1
# 粗糙度不均匀，看上去才像用旧的
nt.links.new(noise.outputs[0], bsdf.inputs["Roughness"])

toon = bpy.data.materials.new("卡通")
nt = toon.node_tree
nt.nodes.clear()
N = nt.nodes.new
light, normal, dot, ramp, emit, out = N("ShaderNodeCombineXYZ"), N("ShaderNodeNewGeometry"), N("ShaderNodeVectorMath"), N("ShaderNodeValToRGB"), N("ShaderNodeEmission"), N("ShaderNodeOutputMaterial")
# 光的方向，单位向量
for s, v in zip(light.inputs, (0.75, -0.25, 0.61)):
    s.default_value = v
dot.operation = "DOT_PRODUCT"  # 法线·光线 = 兰伯特明暗
nt.links.new(normal.outputs["Normal"], dot.inputs[0])
nt.links.new(light.outputs[0], dot.inputs[1])
nt.links.new(dot.outputs["Value"], ramp.inputs[0])
# 不做渐变，得到清楚的明暗分界
ramp.color_ramp.interpolation = "CONSTANT"
ramp.color_ramp.elements[0].color = (0.35, 0.16, 0.28, 1)
ramp.color_ramp.elements[1].position, ramp.color_ramp.elements[1].color = 0.25, (0.95, 0.55, 0.5, 1)
nt.links.new(ramp.outputs[0], emit.inputs[0])
nt.links.new(emit.outputs[0], out.inputs["Surface"])

ball(-1.6, real)
ball(1.6, toon)
# 卡通颜色要原样输出，AgX 会改变它
bpy.context.scene.view_settings.view_transform = "Standard"
# VRM 的 MToon 也是这个思路，另外加了描边、边缘光和阴影贴图
