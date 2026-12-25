"""用 Blender 执行 CodeDesk 里的 bpy 脚本。

命令：blender --background --factory-startup --python-exit-code 1 --python blender_run.py -- 脚本 图片文件夹
脚本自己渲染过图片时直接采用；没有渲染时补一张预览图，并把场景存成 .blend，方便在 Blender 里打开。
"""
import math
import os
import re
import sys
import time
import traceback

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector

src, out = sys.argv[sys.argv.index("--") + 1:][:2]


def enable_vrm():
    """脚本在出厂设置下运行，插件默认都是关的。用到 VRM 时，把已经装好的插件临时打开。

    default_set 让插件登记自己的偏好设置，VRM 插件缺了它会报错。这里不保存偏好，不影响用户的 Blender。
    """
    import addon_utils

    names = [m.__name__ for m in addon_utils.modules() if re.search(r"(^|[._])vrm([._]|$)", m.__name__, re.I)]
    if not any(addon_utils.enable(n, default_set=True) for n in names):
        print("提示：没有找到能用的 VRM 插件。需要它的脚本会报错，请先在 Blender 的“获取扩展”里安装。", flush=True)


def run_user_script():
    sys.argv = [src]
    sys.path.insert(0, os.path.dirname(src))
    with open(src, encoding="utf-8") as f:
        text = f.read()
    code = compile(text, src, "exec")
    if "vrm" in text.lower():
        enable_vrm()
    try:
        exec(code, {"__name__": "__main__", "__file__": src, "__builtins__": __builtins__})
    except SystemExit as e:
        if e.code:
            raise
    except BaseException:
        # 去掉本文件自己的那一层，让报错从用户的代码开始
        kind, value, tb = sys.exc_info()
        traceback.print_exception(kind, value, tb.tb_next or tb)
        sys.stdout.flush()
        sys.stderr.flush()
        os._exit(1)


def new_images(since):
    ext = (".png", ".jpg", ".jpeg", ".webp", ".bmp")
    folder = os.path.dirname(src)
    return any(n.lower().endswith(ext) and os.path.getmtime(os.path.join(folder, n)) >= since for n in os.listdir(folder))


def bounds(scene):
    deps = bpy.context.evaluated_depsgraph_get()
    boxes = {}
    for i in deps.object_instances:  # 几何节点撒出来的实例也算在内
        o = i.object
        if o.type in {"MESH", "CURVE", "SURFACE", "META", "FONT", "CURVES", "POINTCLOUD"} and i.show_self and not o.original.hide_render:
            box = boxes.setdefault((i.parent or o).name, ([math.inf] * 3, [-math.inf] * 3))
            m = i.matrix_world
            for c in o.bound_box:
                p = m @ Vector(c)
                for k in range(3):
                    box[0][k], box[1][k] = min(box[0][k], p[k]), max(box[1][k], p[k])
    points = [Vector((x, y, z)) for a, b in boxes.values() for x in (a[0], b[0]) for y in (a[1], b[1]) for z in (a[2], b[2])]
    if not points:
        return None
    low = Vector(min(p[i] for p in points) for i in range(3))
    high = Vector(max(p[i] for p in points) for i in range(3))
    return (low + high) / 2, max((high - low).length / 2, 0.01), points


def in_frame(scene, points):
    """现有相机能不能看到全部物体。新场景自带的相机常常拍不全。"""
    bpy.context.view_layer.update()
    views = [world_to_camera_view(scene, scene.camera, p) for p in points]
    return all(v.z > 0 and 0 <= v.x <= 1 and 0 <= v.y <= 1 for v in views)


def untouched(cam):
    """新场景自带的那台相机，用户没有动过。用户自己摆的相机，构图由用户决定。"""
    return cam.name == stock_name and cam.matrix_basis == stock_pose


def add_missing(scene, center, radius, points):
    """没有灯光、没有相机或相机拍不全时，补上预览用的。它们只影响这张预览图，不写进 .blend。"""
    added = []
    if scene.camera is None or (untouched(scene.camera) and not in_frame(scene, points)):
        data = bpy.data.cameras.new("CodeDesk 预览相机")
        cam = bpy.data.objects.new(data.name, data)
        way = Vector((1, -1.25, 0.8)).normalized()
        r = scene.render
        wide, tall = r.resolution_x * r.pixel_aspect_x, r.resolution_y * r.pixel_aspect_y
        half = math.atan(math.tan(data.angle / 2) * min(wide, tall) / max(wide, tall))  # 画面较窄一边的半视角
        cam.location = center + way * radius / math.sin(half) * 1.05
        cam.rotation_euler = (-way).to_track_quat("-Z", "Y").to_euler()
        data.clip_end = max(1000, radius * 20)
        scene.collection.objects.link(cam)
        scene.camera = cam
        added.append(cam)
    if not any(o.type == "LIGHT" for o in scene.objects):
        data = bpy.data.lights.new("CodeDesk 预览灯光", "SUN")
        data.energy = 3
        data.angle = 0.2
        sun = bpy.data.objects.new(data.name, data)
        sun.rotation_euler = (math.radians(50), 0, math.radians(35))
        scene.collection.objects.link(sun)
        added.append(sun)
    return added


def preview(scene):
    r = scene.render
    keep = (r.filepath, r.resolution_percentage, r.engine, r.image_settings.file_format, scene.cycles.samples)
    r.filepath = os.path.join(out, "001.png")
    r.image_settings.file_format = "PNG"
    r.resolution_percentage = min(100, max(1, round(100 * 960 / max(r.resolution_x, r.resolution_y))))
    # EEVEE 需要显卡。显卡不可用时改用 Cycles 的处理器渲染，画面相近，只是慢一些
    engines = [r.engine] if r.engine == "CYCLES" else [r.engine, "CYCLES"]
    if not bpy.app.binary_path or (sys.platform.startswith("linux") and not os.environ.get("DISPLAY")):
        engines = ["CYCLES"]
    for engine in engines:
        r.engine = engine
        scene.cycles.samples = min(scene.cycles.samples, 48)
        scene.cycles.use_denoising = True
        try:
            bpy.ops.render.render(write_still=True)
            break
        except RuntimeError as e:
            print(f"{engine} 渲染失败：{e}")
    r.filepath, r.resolution_percentage, r.engine, r.image_settings.file_format, scene.cycles.samples = keep


started = time.time() - 1
stock = bpy.context.scene.camera
stock_name, stock_pose = (stock.name, stock.matrix_basis.copy()) if stock else ("", None)  # 只记值，物体可能被脚本删掉
run_user_script()
scene = bpy.context.scene
blend = os.path.join(out, "scene.blend")
bpy.ops.wm.save_as_mainfile(filepath=blend, copy=True, check_existing=False)
if not new_images(started):
    found = bounds(scene)
    if found:
        print("没有调用渲染，下面生成一张预览图", flush=True)
        added = add_missing(scene, *found)
        preview(scene)
        for o in added:
            bpy.data.objects.remove(o)
    else:
        print("场景里没有可见物体，没有生成预览图")
sys.stdout.flush()
