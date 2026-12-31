"""The public export can share sky bytes, but must keep scene bindings independent."""
import importlib.util
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch


root = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("unity_export", root / "tools/unity-assets/prepare_archive.py")
archive = importlib.util.module_from_spec(spec)
spec.loader.exec_module(archive)


class EnvironmentPoolTest(unittest.TestCase):
    def test_public_export_preserves_bindings_and_splits_changed_bakes(self):
        with TemporaryDirectory() as folder:
            full, public = (Path(folder) / name for name in ("full", "public"))
            (full / "textures").mkdir(parents=True)
            ids = ["generated_" + char * 32 for char in "abc"]
            names = [f"textures/{key}.exr" for key in ids]
            for file, payload in zip(names, [b"sky1", b"sky1", b"sky2"]):
                (full / file).write_bytes(payload)
            # An authored map is not a generated bake even with identical bytes.
            authored = "textures/authored.exr"
            (full / authored).write_bytes(b"sky1")
            for i, scene_id in enumerate(["1" * 32, "2" * 32]):
                archive.write_json(full / "scenes" / (scene_id + ".json"), {
                    "id": scene_id, "source": "Assets/Scenes/" + scene_id, "nodes": [],
                    "reference": {"file": ""}, "materials": [],
                    "environment": {"skyTexture": ids[i], "skybox": ""},
                    "textures": [
                        {"id": ids[i], "file": names[i], "source": "", "sRGB": bool(i)},
                        {"id": ids[2], "file": names[2], "source": ""},
                        {"id": "authored", "file": authored, "source": "Assets/map.exr"},
                    ],
                })

            def export():
                with patch.object(archive, "required_scene_ids", return_value=None):
                    archive.prepare(full, public, None, "test")
                return json.loads((public / "texture-aliases.json").read_text(encoding="utf8"))

            for _ in range(2):
                self.assertEqual(export(), {names[1]: names[0]})
                self.assertFalse((public / names[1]).exists())
                for file in [names[0], names[2], authored]:
                    self.assertEqual((public / file).read_bytes(), (full / file).read_bytes())
                path = Path("scenes") / ("2" * 32 + ".json")
                source = json.loads((full / path).read_text(encoding="utf8"))
                result = json.loads((public / path).read_text(encoding="utf8"))
                self.assertEqual(source["textures"][0]["file"], names[1])
                self.assertEqual(result["environment"], source["environment"])
                self.assertEqual(result["textures"][0], {**source["textures"][0], "file": names[0]})
            (full / names[1]).write_bytes(b"sky3")
            (full / names[0]).write_bytes(b"sky4")
            os.utime(full / names[0], (1, 1))
            self.assertEqual(export(), {})
            self.assertEqual((public / names[0]).read_bytes(), b"sky4")
            self.assertEqual((public / names[1]).read_bytes(), b"sky3")
