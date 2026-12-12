"""Regression tests for destructive gallery cleanup, isolated to temporary projects."""
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools"))
from gallery_prune import Plan, curate_unity, plan_pruning, plan_urp_dependencies, scene_files

A, B, C, D, E = [c * 32 for c in "abcde"]


class GalleryPruning(unittest.TestCase):
    def test_catalog_separates_dependencies_without_resurrecting_routes(self):
        scene = lambda id, uses: dict(id=id, kind="scene", path="Assets/" + id + ".unity", programs=uses)
        program = lambda id, uses: dict(id=id, kind="shader", path="Assets/" + id + ".shader", scenes=uses)
        inventory = dict(scenes=[scene(A, [D]), scene(B, [D]), scene(E, [])],
                         programs=[program(C, [B]), program(D, [A, B, E])])
        removed = {"unity:" + id for id in [B, D, E]}
        result = curate_unity(inventory, removed)
        self.assertEqual([row["id"] for row in result["scenes"]], [A])
        self.assertEqual([row["id"] for row in result["programs"]], [C])
        self.assertEqual([row["id"] for row in result["dependencies"]["scenes"]], [B])
        self.assertEqual(result["dependencies"]["programs"][0]["scenes"], [A, B])
        self.assertEqual(curate_unity(result, removed), result)
        self.assertEqual(len(inventory["scenes"]), 3)  # Does not mutate the source.

    def test_all_runtime_asset_channels_are_retained_and_paths_are_bounded(self):
        scene = dict(reference={"file": "references/a.jpg"}, nodes=[{
            "mesh": "body", "skin": {"id": "hands", "file": "skins/hands.bin"},
            "animation": {"clips": [{"clip": {"file": "animations/run.bin"}}]},
            "particles": {"stream": "particles/dust.bin"}}],
            meshAssets=[{"id": "prop"}], textures=[{"file": "textures/albedo.webp"}])
        self.assertEqual(scene_files(scene), {
            "references/a.jpg", "meshes/body.bin", "meshes/hands.bin", "skins/hands.bin",
            "animations/run.bin", "particles/dust.bin", "meshes/prop.bin", "textures/albedo.webp"})
        for unsafe in ["../outside", "/outside", "C:/outside", "textures/../../outside"]:
            with self.assertRaises(ValueError):
                scene_files({"textures": [{"file": unsafe}]})
        with tempfile.TemporaryDirectory() as temporary:
            with self.assertRaises(ValueError):
                Plan(temporary).delete("../outside")

    def test_dry_run_apply_backup_shared_resources_and_idempotence(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            def write(relative, data):
                target = root / relative
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(data if isinstance(data, bytes) else json.dumps(data).encode())
            scene = lambda id, programs: {"id": id, "kind": "scene", "path": "Assets/" + id + ".unity", "programs": programs}
            program = lambda id: {"id": id, "kind": "shader", "path": "Assets/" + id + ".shader", "scenes": [A]}
            write("website/content/gallery-removals.json", {"removed": ["unity:" + B, "unity:" + D, "unity:" + E]})
            write("website/public/unity-index.json", {"scenes": [scene(A, [C, D]), scene(B, [E])],
                "programs": [program(C), program(D), {**program(E), "scenes": [B]}]})
            write("website/urp/source-index.json", {"revision": "fixture", "items": []})
            write("website/public/unity-assets/index.json", [{"id": A}, {"id": B}])
            for id, files in [(A, ["shared.png"]), (B, ["shared.png", "dead.png"])]:
                write("website/public/unity-assets/scenes/" + id + ".json", {
                    "id": id, "nodes": [], "materials": [], "textures": [
                        {"file": "textures/" + file} for file in files], "reference": {"file": ""}})
            write("website/public/unity-assets/textures/shared.png", b"shared dirty working copy")
            write("website/public/unity-assets/textures/dead.png", b"unique dirty working copy")
            write("website/public/unity-play/index.json", [])
            write("website/public/unity-thumbs/index.json", [])
            write("website/unity/shaders/index.json", {
                id: {"source": "Assets/" + id + ".shader", "name": id} for id in [C, D, E]})
            for id in [C, D, E]:
                write("website/unity/shaders/programs/" + id + ".unityshader", b"compiled " + id.encode())
            for id in [A, B, C, D, E]:
                write("website/public/effect-covers/unity/" + id + ".webp", b"cover " + id.encode())
            write("website/public/effect-covers/revision.json", {"unity": "before"})
            original = (root / "website/public/unity-index.json").read_bytes()
            plan = plan_pruning(root)
            self.assertEqual((root / "website/public/unity-index.json").read_bytes(), original)
            self.assertIn("website/public/unity-assets/textures/dead.png", plan.deletes)
            self.assertNotIn("website/public/unity-assets/textures/shared.png", plan.deletes)
            self.assertNotIn("website/unity/shaders/programs/" + D + ".unityshader", plan.deletes)
            self.assertIn("website/unity/shaders/programs/" + E + ".unityshader", plan.deletes)
            backup = plan.apply()
            self.assertEqual((backup / "files/website/public/unity-index.json").read_bytes(), original)
            self.assertEqual((backup / "files/website/public/unity-assets/textures/dead.png").read_bytes(),
                             b"unique dirty working copy")
            self.assertFalse((root / "website/public/unity-assets/textures/dead.png").exists())
            self.assertTrue((root / "website/public/unity-assets/textures/shared.png").exists())
            again = plan_pruning(root)
            self.assertFalse(again.writes)
            self.assertFalse(again.deletes)



    def test_urp_shared_layouts_and_exclusive_asset_backup(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            def write(relative, content):
                file = root / relative
                file.parent.mkdir(parents=True, exist_ok=True)
                file.write_bytes(content if isinstance(content, bytes) else json.dumps(content).encode())
            entries = {"items": [
                {"kernel": "rim", "variant": 1, "kind": "shader"},
                {"kernel": "coords", "variant": 5, "kind": "shader"},
                {"kernel": "skin", "variant": 2, "kind": "compute"},
            ]}
            write("website/urp/explanations.json", {key: {} for key in
                ["rim:1", "coords:5", "skin:2", "skin:2:compute", "skin:2:shader", "face:0"]})
            write("website/urp/specimen-layouts.json",
                  {"rim:0": ["shared"], "coords:4": ["shared"], "face:0": [], "green:1": []})
            source = b'const image = kernel === "ice" ? ice\r\n      : kernel === "face" ? new URL("./assets/face-shadow.png", import.meta.url)\r\n      : undefined;\r\n'
            write("website/urp/effects.ts", source)
            write("website/urp/assets/face-shadow.png", b"retired texture")
            write("website/urp/assets/SOURCES.md", b"| face-shadow.png | Source |\r\n| keep.png | Other |\r\n")
            plan = Plan(root)
            plan_urp_dependencies(plan, entries)
            self.assertEqual(json.loads(plan.writes["website/urp/specimen-layouts.json"]),
                             {"rim:0": ["shared"], "coords:4": ["shared"]})
            self.assertEqual(set(json.loads(plan.writes["website/urp/explanations.json"])),
                             {"rim:1", "coords:5", "skin:2", "skin:2:compute"})
            self.assertIn("website/urp/assets/face-shadow.png", plan.deletes)
            self.assertEqual((root / "website/urp/effects.ts").read_bytes(), source)
            backup = plan.apply()
            self.assertEqual((backup / "files/website/urp/effects.ts").read_bytes(), source)
            self.assertEqual((root / "website/urp/effects.ts").read_bytes(),
                             b'const image = kernel === "ice" ? ice\r\n      : undefined;\r\n')
            again = Plan(root)
            plan_urp_dependencies(again, entries)
            self.assertFalse(again.writes)
            self.assertFalse(again.deletes)

    def test_urp_future_shared_asset_use_prevents_deletion(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            folder = root / "website/urp/assets"
            folder.mkdir(parents=True)
            (folder / "face-shadow.png").write_bytes(b"shared")
            (folder.parent / "effects.ts").write_text(
                ': kernel === "face" ? new URL("./assets/face-shadow.png", import.meta.url)\n',
                encoding="utf-8")
            (folder.parent / "shared.ts").write_text(
                'new URL("./assets/face-shadow.png", import.meta.url)', encoding="utf-8")
            plan = Plan(root)
            plan_urp_dependencies(plan, {"items": []})
            self.assertFalse(plan.deletes)
            self.assertFalse(plan.writes)
            self.assertIn("face-shadow.png", plan.notes["preserved_urp_shared_assets"])

    def test_edit_during_backup_aborts_before_mutation(self):
        with tempfile.TemporaryDirectory() as temporary:
            file = Path(temporary) / "index.json"
            file.write_text('{"value":1}', encoding="utf-8")
            plan = Plan(temporary)
            plan.json("index.json", {"value": 2})
            def edit_while_copying(source, target):
                # Simulate another editor writing after the initial snapshot check.
                source.write_text('{"value":3}', encoding="utf-8")
                target.write_bytes(source.read_bytes())
            with patch("gallery_prune.shutil.copy2", side_effect=edit_while_copying):
                with self.assertRaisesRegex(RuntimeError, "File changed while preparing backup"):
                    plan.apply()
            self.assertEqual(json.loads(file.read_text(encoding="utf-8")), {"value": 3})

    def test_concurrent_working_copy_changes_are_not_overwritten(self):
        with tempfile.TemporaryDirectory() as temporary:
            file = Path(temporary) / "index.json"
            file.write_text('{"value":1}', encoding="utf-8")
            plan = Plan(temporary)
            plan.json("index.json", {"value": 2})
            file.write_text('{"value":3}', encoding="utf-8")
            with self.assertRaisesRegex(RuntimeError, "File changed after planning"):
                plan.apply()
            self.assertEqual(json.loads(file.read_text(encoding="utf-8")), {"value": 3})

if __name__ == "__main__":
    unittest.main()
