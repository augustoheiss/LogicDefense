"""
Blender MCP / Headless Export Pipeline for Logic Ascension (Trilha A WebGL/WebGPU + Trilha B UE 5.7/5.8)
Follows UE5 permanent studio rules:
- Metric Unit Scale = 1.0 (1 m in Blender = 100 uu/cm in UE5)
- Transforms applied (Rotation & Scale)
- Clean UCX_<MeshName>_01 convex collisions
- Dual export:
  1) Compressed .glb -> public/assets/logic-ascension/models/ (WebGPU/TSL Three.js)
  2) Clean .fbx (Smoothing=FACE, no leaf bones) -> exports/ue5/ (Unreal Engine 5.7/5.8 Interchange/FBX)

Usage inside Blender Scripting or via Blender Lab MCP:
    python scripts/ue5/export_blender_citadel_pack.py
"""

import os
from pathlib import Path

try:
    import bpy
except ImportError as exc:
    raise SystemExit("Run this script inside Blender (or via Blender Lab MCP).") from exc

REPO_ROOT = Path(__file__).resolve().parents[2]
WEB_EXPORT_DIR = REPO_ROOT / "public" / "assets" / "logic-ascension" / "models"
UE5_EXPORT_DIR = REPO_ROOT / "exports" / "ue5" / "LogicAscension"

ASSET_PREFIXES = ("SM_", "SK_", "UCX_")


def ensure_metric_ue5_scene() -> None:
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0


def prepare_mesh_objects(objects: list) -> None:
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        if obj.type != "MESH":
            continue
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        obj.select_set(False)


def export_asset_group(asset_name: str, objects: list) -> dict:
    WEB_EXPORT_DIR.mkdir(parents=True, exist_ok=True)
    UE5_EXPORT_DIR.mkdir(parents=True, exist_ok=True)

    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]

    glb_path = WEB_EXPORT_DIR / f"{asset_name}.glb"
    fbx_path = UE5_EXPORT_DIR / f"{asset_name}.fbx"

    # 1. Export compressed GLB for Three.js r184 WebGPU/TSL
    bpy.ops.export_scene.gltf(
        filepath=str(glb_path),
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )

    # 2. Export UE5-ready FBX (Face smoothing, no leaf bones, includes sibling UCX_ hulls)
    bpy.ops.export_scene.fbx(
        filepath=str(fbx_path),
        use_selection=True,
        mesh_smooth_type="FACE",
        add_leaf_bones=False,
        bake_space_transform=False,
        path_mode="AUTO",
    )

    return {
        "asset": asset_name,
        "glb_bytes": os.path.getsize(glb_path),
        "fbx_bytes": os.path.getsize(fbx_path),
    }


def main() -> None:
    ensure_metric_ue5_scene()
    groups: dict[str, list] = {}
    for obj in bpy.context.scene.objects:
        if obj.name.startswith(("SM_", "SK_")):
            groups.setdefault(obj.name, []).append(obj)
        elif obj.name.startswith("UCX_"):
            base = "_".join(obj.name[4:].split("_")[:-1])
            groups.setdefault(base, []).append(obj)

    results = []
    for name, objs in groups.items():
        prepare_mesh_objects(objs)
        results.append(export_asset_group(name, objs))

    print("EXPORT_SUMMARY:", results)


if __name__ == "__main__":
    main()
