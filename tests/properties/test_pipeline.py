"""Generated properties for release retries and the public Unity shader compiler CLI."""
import json
import os
from pathlib import Path
import random
import re
import subprocess
import sys
import tempfile
import unittest

import yaml

ROOT = Path(__file__).resolve().parents[2]
SEED = int(os.environ.get("PROPERTY_SEED", "20261209"))
UNIFORM = """#define HLSLCC_ENABLE_UNIFORM_BUFFERS 0
#if HLSLCC_ENABLE_UNIFORM_BUFFERS
#define UNITY_UNIFORM
#else
#define UNITY_UNIFORM uniform
#endif
"""
LOCATION = """#define UNITY_SUPPORTS_UNIFORM_LOCATION 0
#if UNITY_SUPPORTS_UNIFORM_LOCATION
#define UNITY_LOCATION(x) layout(location = x)
#define UNITY_BINDING(x) layout(binding = x, std140)
#else
#define UNITY_LOCATION(x)
#define UNITY_BINDING(x) layout(std140)
#endif
"""


class PipelineProperties(unittest.TestCase):
    def test_pages_retry_upload_and_deploy_choose_the_same_unique_artifact(self):
        # 4c847a7: GitHub retains artifacts from earlier attempts of the same run.
        workflow = yaml.safe_load((ROOT / ".github/workflows/pages.yml").read_text(encoding="utf8"))
        steps = workflow["jobs"]["deploy"]["steps"]
        def template(action, key):
            step, = (s for s in steps if s.get("uses", "").split("@")[0] == action)
            return step.get("with", {}).get(key, "github-pages")

        upload = template("actions/upload-pages-artifact", "name")
        deploy = template("actions/deploy-pages", "artifact_name")
        rng = random.Random(f"{SEED}/pages")
        for i in range(48):
            run_id, run_number = rng.randrange(1, 2**46), rng.randrange(1, 2**20)
            attempts = [1, *sorted(rng.sample(range(2, 500), rng.randint(2, 8)))]
            with self.subTest(seed=SEED, case=i, run_id=run_id, attempts=attempts):
                names = set()
                for attempt in attempts:
                    context = dict(run_attempt=attempt, run_id=run_id, run_number=run_number)
                    def resolve(value):
                        return re.sub(r"\$\{\{\s*github\.(\w+)\s*\}\}",
                                      lambda m: str(context[m[1]]), value)
                    name = resolve(upload)
                    self.assertNotIn("${{", name)
                    self.assertEqual(name, resolve(deploy))
                    self.assertNotIn(name, names, "retry collides with a previously uploaded artifact")
                    names.add(name)

    def test_shader_export_preserves_forward_aliases_unknown_headers_and_sensitive_directives(self):
        # Drive the real exporter with synthetic Unity outputs, including both stages of every pass.
        rng = random.Random(f"{SEED}/headers")
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            native = root / "work/native"
            native.mkdir(parents=True)
            (root / "scene.shader").write_text('Shader "Example" { SubShader { Pass { } } }', encoding="utf8")
            guid = "8" * 32
            (root / "scene.shader.meta").touch()
            variants = []
            passes = []
            for i in range(96):
                header, flag, macro, live = rng.choice([
                    (UNIFORM, "HLSLCC_ENABLE_UNIFORM_BUFFERS", "UNITY_UNIFORM", "#define UNITY_UNIFORM uniform"),
                    (LOCATION, "UNITY_SUPPORTS_UNIFORM_LOCATION", "UNITY_BINDING", "#define UNITY_BINDING(x) layout(std140)"),
                    (LOCATION, "UNITY_SUPPORTS_UNIFORM_LOCATION", "UNITY_LOCATION", "#define UNITY_LOCATION(x)"),
                ])
                mode = ["unused", "used", "forward", "flag", "include", "paste", "line", "unknown"][i % 8]
                prefix = "#define ALIAS_" + str(i) + " " + macro + "\n" if mode == "forward" else ""
                hazard = {"include": '#include "other.glsl"\n', "paste": "#define JOIN(a,b) a ## b\n",
                          "line": "const int srcLine = __LINE__;\n"}.get(mode, "")
                if mode == "unknown":
                    header = header.replace("#else", "#elif defined(OTHER_TARGET)")
                use = {"flag": "#if " + flag + "\n#endif\n", "used": "#define USE " + macro + "\n"}.get(mode, "")
                body = prefix + header + hazard + use + "void main() {}\n"
                expected = body
                if mode in {"unused", "used", "forward", "flag"}:
                    keep = live + "\n" if mode in {"forward", "used"} else "#define " + flag + " 0\n" if mode == "flag" else ""
                    expected = prefix + keep + use + "void main() {}\n"
                filename = f"stage-{i}.glsl"
                (native / filename).write_text(body, encoding="utf8")
                passes.append(dict(subshader=0, index=i, name=f"pass{i}", lightMode="FORWARDBASE", vertex=filename, fragment=filename))
                variants.append((mode, expected))
            manifest = {"shaders": [dict(guid=guid, path="scene.shader", shader="Example", defaults={}, passes=passes)]}
            (native / "manifest.json").write_text(json.dumps(manifest), encoding="utf8")
            subprocess.run([sys.executable, str(ROOT / "tools/unity-shaders/prepare.py"),
                            "--project", str(root), "--work", str(native.parent), "--out", str(root / "out")],
                           check=True, capture_output=True)
            result = json.loads((root / "out/programs" / (guid + ".unityshader")).read_text(encoding="utf8"))
            self.assertEqual(len(result["programs"]), len(variants))
            for program, (mode, expected) in zip(result["programs"], variants, strict=True):
                with self.subTest(seed=SEED, mode=mode, index=program["index"]):
                    self.assertEqual(program["vertex"], expected)
                    self.assertEqual(program["fragment"], expected)

            # A custom output stays independent unless the caller explicitly supplies
            # a gallery registry. The same source can still be curated for publishing.
            gallery = root / "gallery"
            (gallery / "website/content").mkdir(parents=True)
            (gallery / "website/public").mkdir(parents=True)
            (gallery / "website/content/gallery-removals.json").write_text(
                json.dumps({"removed": ["unity:" + guid]}), encoding="utf8")
            (gallery / "website/public/unity-index.json").write_text(json.dumps({
                "scenes": [],
                "programs": [{"id": guid, "kind": "shader", "path": "scene.shader", "scenes": []}],
            }), encoding="utf8")
            subprocess.run([sys.executable, str(ROOT / "tools/unity-shaders/prepare.py"),
                            "--project", str(root), "--work", str(native.parent),
                            "--out", str(root / "out"), "--gallery-root", str(gallery)],
                           check=True, capture_output=True)
            self.assertFalse((root / "out/programs" / (guid + ".unityshader")).exists())
            self.assertEqual(json.loads((root / "out/index.json").read_text(encoding="utf8")), {})


if __name__ == "__main__":
    unittest.main()
