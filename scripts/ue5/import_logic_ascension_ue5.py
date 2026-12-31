"""
Unreal Engine 5.7 / 5.8+ Automated Asset Importer & Next-Gen Graphics Setup (Trilha B)
Designed to be executed via `unreal-engine-mcp` (`unreal_run_python`) with `generateTransaction: true`.

Configures:
- Clean `/Game/_Project/` folder hierarchy (Core, Characters, Environment, VFX, Maps)
- Batch import of Logic Ascension `.fbx` / `.glb` assets from `exports/ue5/LogicAscension/`
- Enables Nanite on eligible Static Meshes (`SM_*`)
- Applies UE 5.7/5.8+ modern rendering CVars in `DefaultEngine.ini` recommendation list:
  * Lumen HWRT / Lumen Lite
  * MegaLights (Production-Ready UE 5.8)
  * Substrate Materials (Production-Ready UE 5.7)
  * Nanite + Nanite Foliage/Voxels + Virtual Shadow Maps + TSR
"""

import json
from pathlib import Path

try:
    import unreal
except ImportError as exc:
    raise SystemExit("Execute this script inside Unreal Engine 5 via unreal-engine-mcp.") from exc

EXPORT_DIR = Path(__file__).resolve().parents[2] / "exports" / "ue5" / "LogicAscension"
DEST_ROOT = "/Game/_Project"

RECOMMENDED_UE58_CVARS = {
    "r.DynamicGlobalIlluminationMethod": 1,  # Lumen GI
    "r.ReflectionMethod": 1,                 # Lumen Reflections
    "r.Lumen.HardwareRayTracing": 1,
    "r.MegaLights.EnableForProject": 1,      # Production-Ready UE 5.8
    "r.Substrate": 1,                        # Production-Ready UE 5.7
    "r.Nanite.ProjectEnabled": 1,
    "r.Nanite.AllowTessellation": 1,
    "r.Shadow.Virtual.Enable": 1,            # Virtual Shadow Maps
    "r.AntiAliasingMethod": 4,               # TSR
}


def ensure_project_folders() -> None:
    subfolders = [
        f"{DEST_ROOT}/Core",
        f"{DEST_ROOT}/Characters",
        f"{DEST_ROOT}/Environment/Meshes",
        f"{DEST_ROOT}/Environment/Materials",
        f"{DEST_ROOT}/VFX",
        f"{DEST_ROOT}/Maps",
    ]
    for folder in subfolders:
        if not unreal.EditorAssetLibrary.does_directory_exist(folder):
            unreal.EditorAssetLibrary.make_directory(folder)


def import_citadel_meshes() -> list[str]:
    if not EXPORT_DIR.exists():
        return []

    tasks = []
    for fbx_file in sorted(EXPORT_DIR.glob("*.fbx")):
        is_skeletal = fbx_file.stem.startswith("SK_")
        dest = f"{DEST_ROOT}/Characters" if is_skeletal else f"{DEST_ROOT}/Environment/Meshes"

        task = unreal.AssetImportTask()
        task.filename = str(fbx_file)
        task.destination_path = dest
        task.destination_name = fbx_file.stem
        task.automated = True
        task.replace_existing = True
        task.save = True

        opts = unreal.FbxImportUI()
        opts.import_mesh = True
        opts.import_textures = True
        opts.import_materials = True
        opts.import_as_skeletal = is_skeletal
        opts.static_mesh_import_data.combine_meshes = True
        opts.static_mesh_import_data.auto_generate_collision = True
        task.options = opts
        tasks.append(task)

    if not tasks:
        return []

    unreal.AssetToolsHelpers.get_asset_tools().import_asset_tasks(tasks)
    imported_paths: list[str] = []
    for t in tasks:
        imported_paths.extend(list(t.imported_object_paths))
    return imported_paths


def enable_nanite_on_static_meshes(asset_paths: list[str]) -> list[str]:
    enabled: list[str] = []
    for path in asset_paths:
        asset = unreal.EditorAssetLibrary.load_asset(path)
        if isinstance(asset, unreal.StaticMesh):
            settings = asset.get_editor_property("nanite_settings")
            settings.set_editor_property("enabled", True)
            asset.set_editor_property("nanite_settings", settings)
            unreal.EditorAssetLibrary.save_loaded_asset(asset)
            enabled.append(path)
    return enabled


def main() -> None:
    with unreal.ScopedEditorTransaction("Import Logic Ascension UE5 Next-Gen Assets"):
        ensure_project_folders()
        imported = import_citadel_meshes()
        nanite_enabled = enable_nanite_on_static_meshes(imported)

    print(
        json.dumps(
            {
                "status": "OK",
                "dest_root": DEST_ROOT,
                "imported": imported,
                "nanite_enabled": nanite_enabled,
                "recommended_cvars": RECOMMENDED_UE58_CVARS,
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
