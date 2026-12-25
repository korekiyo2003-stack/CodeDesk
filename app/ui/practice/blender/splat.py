import bpy
import numpy as np

# 高斯泼溅（3DGS）的 .ply 里，每个点是一个半透明的椭球。文件存的不是最终数值，要先还原：
#   大小 = exp(scale)   不透明度 = sigmoid(opacity)   颜色 = 0.5 + 0.28209479 × f_dc
# 这样存，训练时参数可以取任意实数，还原后仍然是正数或落在 0 到 1 之间
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
rng = np.random.default_rng(0)

n = 1500  # 造一份小数据：一只贴满椭球的圆环
a, b = rng.uniform(0, 2 * np.pi, (2, n))
normal = np.stack([np.cos(a) * np.cos(b), np.sin(a) * np.cos(b), np.sin(b)], 1)
xyz = np.stack([2 * np.cos(a), 2 * np.sin(a), 0 * a], 1) + 0.8 * normal
# 把 z 轴转到法线方向的四元数 (w, x, y, z)
half = np.stack([-normal[:, 1], normal[:, 0], 0 * a], 1)
quat = np.concatenate([1 + normal[:, 2:], half], 1)
raw = {
    "scale": np.log(np.stack([0.16 + 0 * a, 0.10 + 0 * a, 0.012 + 0 * a], 1)),
    "opacity": rng.normal(2, 1, n),
    "f_dc": (np.stack([0.5 + 0.5 * np.cos(a), 0.45 + 0.3 * np.sin(b), 0.5 + 0.5 * np.sin(a)], 1) - 0.5) / 0.28209479,
}

scale = np.exp(raw["scale"])  # 还原
alpha = 1 / (1 + np.exp(-raw["opacity"]))
# 文件里是显示用的颜色，Blender 计算用线性颜色
rgb = np.clip(0.5 + 0.28209479 * raw["f_dc"], 0, 1) ** 2.2
quat /= np.linalg.norm(quat, axis=1, keepdims=True)

me = bpy.data.meshes.new("点")
me.from_pydata(xyz.tolist(), [], [])
for name, kind, key, data in (("大小", "FLOAT_VECTOR", "vector", scale), ("朝向", "QUATERNION", "value", quat), ("颜色", "FLOAT_COLOR", "color", np.c_[rgb, alpha])):
    me.attributes.new(name, kind, "POINT").data.foreach_set(key, data.astype(np.float32).ravel())
cloud = bpy.data.objects.new("泼溅", me)
bpy.context.collection.objects.link(cloud)

mat = bpy.data.materials.new("泼溅")
nt = mat.node_tree
nt.nodes.clear()
N, L = nt.nodes.new, nt.links.new
attr, emit, clear, mix, out = N("ShaderNodeAttribute"), N("ShaderNodeEmission"), N("ShaderNodeBsdfTransparent"), N("ShaderNodeMixShader"), N("ShaderNodeOutputMaterial")
attr.attribute_type, attr.attribute_name = "INSTANCER", "颜色"
# 光照已经烘在颜色里，所以用自发光
L(attr.outputs["Color"], emit.inputs[0])
L(attr.outputs["Alpha"], mix.inputs[0])
L(clear.outputs[0], mix.inputs[1])
L(emit.outputs[0], mix.inputs[2])
L(mix.outputs[0], out.inputs[0])

g = bpy.data.node_groups.new("泼溅", "GeometryNodeTree")
g.interface.new_socket("几何", in_out="INPUT", socket_type="NodeSocketGeometry")
g.interface.new_socket("几何", in_out="OUTPUT", socket_type="NodeSocketGeometry")
N, L = g.nodes.new, g.links.new
def attribute(name, kind):
    x = N("GeometryNodeInputNamedAttribute")
    x.data_type = kind
    x.inputs[0].default_value = name
    return x.outputs[0]
ball, put, paint = N("GeometryNodeMeshIcoSphere"), N("GeometryNodeInstanceOnPoints"), N("GeometryNodeSetMaterial")
ball.inputs["Subdivisions"].default_value = 3
paint.inputs["Material"].default_value = mat
L(N("NodeGroupInput").outputs[0], put.inputs["Points"])
L(ball.outputs[0], paint.inputs["Geometry"])
L(paint.outputs[0], put.inputs["Instance"])
L(attribute("朝向", "QUATERNION"), put.inputs["Rotation"])
L(attribute("大小", "FLOAT_VECTOR"), put.inputs["Scale"])
L(put.outputs[0], N("NodeGroupOutput").inputs[0])
cloud.modifiers.new("泼溅", "NODES").node_group = g
bpy.context.scene.view_settings.view_transform = "Standard"
print("点", n, "  不透明度", alpha.min().round(2), "到", alpha.max().round(2))

# 真正的 3DGS 边缘按高斯函数淡出，而且颜色随视角变化。Blender 5.3 开始能直接导入，5.2 要用插件
