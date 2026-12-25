import bpy
import numpy as np

# 用数组一次写入全部顶点。二十万个顶点逐个赋值要几秒，foreach_set 只要几毫秒
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)

n = 200
x, y = np.meshgrid(np.linspace(-4, 4, n), np.linspace(-4, 4, n), indexing="ij")
r = np.hypot(x, y)
z = np.sin(3 * r) / (1 + r)
co = np.stack([x, y, z], axis=-1).reshape(-1, 3)

i = np.arange(n * n).reshape(n, n)
# 逆时针，法线朝上
faces = np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], axis=-1).reshape(-1, 4)

me = bpy.data.meshes.new("波纹")
me.from_pydata([(0, 0, 0)] * len(co), [], faces.tolist())
me.vertices.foreach_set("co", co.astype(np.float32).ravel())
me.shade_smooth()
me.update()
print("数据有问题被修正:", me.validate())
bpy.context.collection.objects.link(bpy.data.objects.new("波纹", me))

# 读回来也用同样的办法
back = np.empty(len(me.vertices) * 3, np.float32)
me.vertices.foreach_get("co", back)
print("顶点", len(me.vertices), "最高点", back[2::3].max())

# 试一试：把 z 换成你自己的函数，或换成一张灰度图
