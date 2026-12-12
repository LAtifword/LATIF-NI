"""Run only inside Blender. The local server supplies a validated job manifest."""
import bpy
import json
import sys
from pathlib import Path
from mathutils import Vector

job = json.loads(Path(sys.argv[sys.argv.index("--") + 1]).read_text(encoding="utf-8"))
out = Path(job["out"])
scene = bpy.context.scene

def to_view(v):
    return [v.x, v.z, -v.y]

def from_view(v):
    return Vector((v[0], -v[2], v[1]))

def pose(obj):
    eye = obj.matrix_world.translation
    direction = obj.matrix_world.to_quaternion() @ Vector((0, 0, -1))
    return {"name": obj.name, "position": to_view(eye), "target": to_view(eye + direction * 5)}

if job["action"] == "import":
    if not any(obj.type in {"MESH", "CURVE", "SURFACE", "FONT"} for obj in scene.objects):
        raise RuntimeError("The active Blender scene has no supported geometry.")
    bpy.ops.export_scene.gltf(filepath=str(out / "scene.glb"), export_format="GLB",
                              use_active_scene=True, export_yup=True, export_cameras=False)
    cameras = [pose(obj) for obj in scene.objects if obj.type == "CAMERA"]
    (out / "result.json").write_text(json.dumps(cameras), encoding="utf-8")
else:
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = job["samples"]
    scene.cycles.use_denoising = False
    for layer in scene.view_layers:
        layer.cycles.use_denoising = False
    scene.render.use_compositing = False
    scene.render.use_sequencer = False
    scene.render.threads_mode = "FIXED"
    scene.render.threads = min(8, __import__("os").cpu_count() or 2)
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "JPEG"
    scene.render.image_settings.quality = 90
    scene.render.use_file_extension = False
    scene.render.film_transparent = False
    temporary = bpy.data.cameras.new("LATIF Render Camera")
    camera = bpy.data.objects.new("LATIF Render Camera", temporary)
    scene.collection.objects.link(camera)
    scene.camera = camera
    for index, view in enumerate(job["views"]):
        original = scene.objects.get(view["name"]) if view.get("source") == "blender" else None
        if original is not None and original.type == "CAMERA":
            camera.data = original.data.copy()
            camera.matrix_world = original.matrix_world.copy()
        else:
            camera.data = temporary.copy()
            camera.location = from_view(view["position"])
            target = from_view(view["target"])
            camera.rotation_euler = (target - camera.location).to_track_quat("-Z", "Y").to_euler()
        if job["panorama"]:
            camera.data.type = "PANO"
            camera.data.panorama_type = "EQUIRECTANGULAR"
        elif camera.data.type == "PANO":
            camera.data.type = "PERSP"
        scene.render.resolution_x = job["width"]
        scene.render.resolution_y = job["width"] // 2 if job["panorama"] else round(job["width"] * 9 / 16)
        scene.render.filepath = str(out / f"{index}.jpg")
        bpy.ops.render.render(write_still=True)
        print(f"LATIF_PROGRESS {index + 1}/{len(job['views'])}", flush=True)
