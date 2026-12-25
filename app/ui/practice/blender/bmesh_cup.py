import bpy
import bmesh

# bmesh 保存了点、线、面的相邻关系，适合挤出、内插这类改结构的操作
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)

bm = bmesh.new()
bmesh.ops.create_cone(bm, cap_ends=True, segments=32, radius1=0.8, radius2=1.0, depth=2.2)
top = max(bm.faces, key=lambda f: f.calc_center_median().z)

# 向内收一圈，成为杯口
bmesh.ops.inset_region(bm, faces=[top], thickness=0.12)
# 挤出杯子内壁
down = bmesh.ops.extrude_face_region(bm, geom=[top])
verts = [v for v in down["geom"] if isinstance(v, bmesh.types.BMVert)]
bmesh.ops.translate(bm, verts=verts, vec=(0, 0, -2.0))
for v in verts:  # 杯底比杯口窄，内壁也跟着收
    v.co.x *= 0.78
    v.co.y *= 0.78
# 原来的盖子已经没用了
bmesh.ops.delete(bm, geom=[top], context="FACES")
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

me = bpy.data.meshes.new("杯子")
bm.to_mesh(me)
bm.free()
cup = bpy.data.objects.new("杯子", me)
bpy.context.collection.objects.link(cup)

me.shade_smooth()
# 真实物体没有绝对锋利的边，倒角会接住高光
bevel = cup.modifiers.new("倒角", "BEVEL")
bevel.width, bevel.segments = 0.03, 3
check = bmesh.new()
check.from_mesh(me)
print("没有封闭的边:", sum(not e.is_manifold for e in check.edges), "（0 才能放心做布尔和 3D 打印）")
check.free()
