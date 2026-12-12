"""Remove retired gallery records and their unshared exported files.

Without --apply this is a read-only plan. Every changed/deleted original is
backed up before applying, including dirty/untracked working-tree content.
Importers reuse curate_unity()/curate_urp(); retirement is independent of hiding.
"""
from __future__ import annotations

import argparse
import copy
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import re
import shutil
import tempfile

ROOT = Path(__file__).resolve().parents[1]
KEY = re.compile(r"^(?:skills:[a-z0-9]+(?:-[a-z0-9]+)*|(?:unity|urp):[a-f0-9]{32})$")
GUID = re.compile(r"\b[a-f0-9]{32}(?:_-?\d+)?\b")
REMOVALS = "website/content/gallery-removals.json"


def load(path):
    return json.loads(Path(path).read_text(encoding="utf-8-sig"))


def retired(root=ROOT):
    path = Path(root) / REMOVALS
    if not path.exists():
        return set()
    data = load(path)
    if not isinstance(data, dict) or set(data) != {"removed"} or not isinstance(data["removed"], list):
        raise ValueError("Invalid gallery removal manifest")
    if not all(isinstance(key, str) and KEY.fullmatch(key) for key in data["removed"]):
        raise ValueError("Invalid removed gallery key")
    return set(data["removed"])


def all_unity_rows(index, field):
    # A second run uses the previously separated dependencies as its input too.
    return list({row["id"]: row for row in [
        *index.get(field, []), *index.get("dependencies", {}).get(field, [])
    ]}.values())


def curate_unity(index, removed, assets=None, manifests=None):
    result = copy.deepcopy(index)
    all_scenes = all_unity_rows(result, "scenes")
    all_programs = all_unity_rows(result, "programs")
    scenes = {row["id"]: row for row in all_scenes}
    programs = {row["id"]: row for row in all_programs}
    keep_scenes = {id for id in scenes if "unity:" + id not in removed}
    keep_programs = {id for id in programs if "unity:" + id not in removed}
    # A public shader may need a retired scene's authored inputs. Dependencies'
    # own unrelated scene links must not recursively resurrect the whole library.
    context_scenes = keep_scenes | {
        id for key in keep_programs for id in programs[key].get("scenes", []) if id in scenes
    }
    required_programs = keep_programs | {
        id for key in context_scenes for id in scenes[key].get("programs", []) if id in programs
    }
    by_path = {row["path"]: row["id"] for row in all_programs}
    if assets:
        for id in context_scenes:
            path = Path(assets) / "scenes" / (id + ".json")
            if path.exists():
                if manifests is None:
                    manifest = load(path)
                else:
                    if id not in manifests:
                        manifests[id] = load(path)
                    manifest = manifests[id]
                for material in manifest.get("materials", []):
                    shader = material.get("shaderGuid")
                    if shader in programs:
                        required_programs.add(shader)
                    shader = by_path.get(material.get("shaderPath"))
                    if shader:
                        required_programs.add(shader)
    kept_scenes = [row for row in all_scenes if row["id"] in context_scenes]
    kept_programs = [row for row in all_programs if row["id"] in required_programs]
    for row in kept_scenes:
        row["programs"] = [id for id in row.get("programs", []) if id in required_programs]
    for row in kept_programs:
        row["scenes"] = [id for id in row.get("scenes", []) if id in context_scenes]
    result["scenes"] = [row for row in kept_scenes if row["id"] in keep_scenes]
    result["programs"] = [row for row in kept_programs if row["id"] in keep_programs]
    dependencies = {
        "scenes": [row for row in kept_scenes if row["id"] not in keep_scenes],
        "programs": [row for row in kept_programs if row["id"] not in keep_programs],
    }
    if any(dependencies.values()):
        result["dependencies"] = dependencies
    else:
        result.pop("dependencies", None)
    return result


def curate_urp(index, removed):
    return {**index, "items": [row for row in index["items"] if "urp:" + row["id"] not in removed]}


def scene_files(scene):
    files = set()
    def add(relative):
        if relative:
            if not isinstance(relative, str) or "\\" in relative or relative.startswith("/") or Path(relative).is_absolute() or re.match(r"^[A-Za-z]:", relative) or ".." in Path(relative).parts:
                raise ValueError("Invalid exported asset reference: " + repr(relative))
            files.add(relative)
    add(scene.get("reference", {}).get("file"))
    for node in scene.get("nodes", []):
        if node.get("mesh"):
            add("meshes/" + node["mesh"] + ".bin")
        if node.get("skin"):
            add("meshes/" + node["skin"]["id"] + ".bin")
            add(node["skin"].get("file"))
        for binding in (node.get("animation") or {}).get("clips", []):
            add(binding["clip"].get("file"))
        add((node.get("particles") or {}).get("stream"))
    for mesh in scene.get("meshAssets", []):
        add("meshes/" + mesh["id"] + ".bin")
    for texture in scene.get("textures", []):
        add(texture.get("file"))
    return files


def runtime_references(root):
    text = "\n".join(
        file.read_text(encoding="utf-8-sig")
        for folder in ["website/unity", "website/unity-assets", "website/catalog", "website/urp"]
        for file in (Path(root) / folder).glob("**/*.ts")
    )
    return text, set(GUID.findall(text))


def retained_shader_descriptors(root, descriptors, index=None, manifests=None, runtime=None):
    root = Path(root)
    asset_root = root / "website/public/unity-assets"
    index = index or load(root / "website/public/unity-index.json")
    unity = curate_unity(index, retired(root), asset_root, manifests)
    programs = all_unity_rows(unity, "programs")
    paths = {row["path"] for row in programs}
    guids = {row["id"] for row in programs if row["kind"] == "shader"}
    for row in all_unity_rows(unity, "scenes"):
        file = asset_root / "scenes" / (row["id"] + ".json")
        if not file.exists():
            continue
        manifest = manifests[row["id"]] if manifests is not None and row["id"] in manifests else load(file)
        for material in manifest.get("materials", []):
            paths.add(material.get("shaderPath", ""))
            guids.add(material.get("shaderGuid", ""))
    text, ids = runtime if runtime is not None else runtime_references(root)
    return {id: row for id, row in descriptors.items()
            if id in guids or row.get("source") in paths or id in ids or
            (row.get("source") and row["source"] in text) or
            (row.get("name") and ('"' + row["name"] + '"') in text)}


def required_scene_ids(root=ROOT):
    root = Path(root)
    index = root / "website/public/unity-index.json"
    if not retired(root) or not index.is_file():
        return None
    curated = curate_unity(load(index), retired(root), root / "website/public/unity-assets")
    return {row["id"] for row in all_unity_rows(curated, "scenes")}


class Plan:
    def __init__(self, root):
        self.root = Path(root).resolve()
        self.writes = {}
        self.deletes = set()
        self.notes = {}
        self.expected = {}

    def path(self, relative):
        original = self.root / relative
        file = original.resolve()
        if not file.is_relative_to(self.root) or file == self.root or original.is_symlink():
            raise ValueError("Refusing unsafe project path: " + str(relative))
        return file

    def json(self, relative, value, indent=None):
        file = self.path(relative)
        # Retain existing formatting when the JSON value has not changed.
        before = file.read_bytes() if file.is_file() else None
        if before is not None and json.loads(before.decode("utf-8-sig")) == value:
            return
        self.expected[file.relative_to(self.root).as_posix()] = (
            hashlib.sha256(before).hexdigest() if before is not None else None)
        encoded = (json.dumps(value, ensure_ascii=False, indent=indent,
                   separators=(",", ":") if indent is None else None) + "\n").encode("utf-8")
        self.writes[str(file.relative_to(self.root)).replace("\\", "/")] = encoded

    def text(self, relative, value):
        file = self.path(relative)
        before = file.read_bytes() if file.is_file() else None
        encoded = value.encode("utf-8")
        if before == encoded:
            return
        relative = file.relative_to(self.root).as_posix()
        self.expected[relative] = hashlib.sha256(before).hexdigest() if before is not None else None
        self.writes[relative] = encoded

    def delete(self, relative):
        file = self.path(relative)
        if file.is_file():
            relative = file.relative_to(self.root).as_posix()
            self.expected[relative] = hashlib.sha256(file.read_bytes()).hexdigest()
            self.deletes.add(relative)

    def summary(self):
        return {
            **self.notes,
            "write_count": len(self.writes),
            "delete_count": len(self.deletes),
            "delete_bytes": sum(self.path(path).stat().st_size for path in self.deletes),
            "writes": sorted(self.writes),
            "deletes": sorted(self.deletes),
        }

    def apply(self):
        if not self.writes and not self.deletes:
            return None
        # Abort rather than overwrite edits made while the dependency graph was read.
        for relative, digest in self.expected.items():
            path = self.path(relative)
            current = hashlib.sha256(path.read_bytes()).hexdigest() if path.is_file() else None
            if current != digest:
                raise RuntimeError("File changed after planning: " + relative)
        # The operator runs the plan only on this project's existing working tree.
        stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S")
        parent = self.root / "Temp/gallery-prune"
        parent.mkdir(parents=True, exist_ok=True)
        backup = Path(tempfile.mkdtemp(prefix=stamp + "-", dir=parent))
        originals = {}
        for relative in sorted(set(self.writes) | self.deletes):
            source = self.path(relative)
            if source.exists():
                if not source.is_file():
                    raise ValueError("Expected regular file: " + relative)
                target = backup / "files" / relative
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(source, target)
                originals[relative] = hashlib.sha256(target.read_bytes()).hexdigest()
            else:
                originals[relative] = None
        report = {**self.summary(), "original_sha256": originals}
        (backup / "plan.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        # Verify the entire snapshot before the first mutation.
        for relative, digest in originals.items():
            path = self.path(relative)
            current = hashlib.sha256(path.read_bytes()).hexdigest() if path.is_file() else None
            if current != digest or digest != self.expected[relative]:
                raise RuntimeError("File changed while preparing backup: " + relative)
        for relative, data in sorted(self.writes.items()):
            target = self.path(relative)
            target.parent.mkdir(parents=True, exist_ok=True)
            with tempfile.NamedTemporaryFile(dir=target.parent, delete=False) as output:
                temp = Path(output.name)
                output.write(data)
            temp.replace(target)
        for relative in sorted(self.deletes):
            self.path(relative).unlink()
        return backup


def plan_urp_dependencies(plan, index):
    """Trim per-example content and one proven exclusive asset; keep shared kernels."""
    root = plan.root
    pairs = {row["kernel"] + ":" + str(row["variant"]) for row in index["items"]}
    kinds = {row["kernel"] + ":" + str(row["variant"]) + ":" + row["kind"] for row in index["items"]}
    path = "website/urp/explanations.json"
    if (root / path).is_file():
        topics = load(root / path)
        kept = {key: value for key, value in topics.items() if key in pairs or key in kinds}
        for row in index["items"]:
            key = row["kernel"] + ":" + str(row["variant"])
            if key not in kept and key + ":" + row["kind"] not in kept:
                raise ValueError("Retained URP explanation missing: " + key)
        plan.json(path, kept, indent=2)
        plan.notes["removed_urp_explanations"] = sorted(set(topics) - set(kept))

    # Aliases mirror nativeSubjects(): several live variants share one authored layout.
    layout_keys = {
        "green:1" if row["kernel"] == "green" else
        "rim:0" if row["kernel"] == "rim" else
        "coords:4" if row["kernel"] == "coords" and row["variant"] == 5 else
        row["kernel"] + ":" + str(row["variant"])
        for row in index["items"]
    }
    path = "website/urp/specimen-layouts.json"
    if (root / path).is_file():
        layouts = load(root / path)
        kept = {key: value for key, value in layouts.items() if key in layout_keys}
        plan.json(path, kept, indent=2)
        plan.notes["removed_urp_layouts"] = sorted(set(layouts) - set(kept))

    if any(row["kernel"] == "face" for row in index["items"]):
        return
    path = "website/urp/effects.ts"
    if not (root / path).is_file():
        return
    before = (root / path).read_bytes().decode("utf-8")
    branch = re.compile(r'(?m)^[ \t]*: kernel === "face" \? new URL\("\./assets/face-shadow\.png", import\.meta\.url\)\r?\n')
    after, count = branch.subn("", before)
    # A future shared use must retain the file rather than accidentally break it.
    other_uses = [
        file.relative_to(root).as_posix()
        for file in (root / "website").rglob("*")
        if file.is_file() and file.suffix in {".ts", ".js", ".json", ".css", ".html"}
        and file != root / path
        and "face-shadow.png" in file.read_text(encoding="utf-8-sig")
    ]
    if "face-shadow.png" in after or other_uses or count > 1:
        plan.notes["preserved_urp_shared_assets"] = {
            "face-shadow.png": other_uses or ["website/urp/effects.ts"]
        }
        return
    plan.text(path, after)
    plan.delete("website/urp/assets/face-shadow.png")
    credits = "website/urp/assets/SOURCES.md"
    if (root / credits).is_file():
        before = (root / credits).read_bytes().decode("utf-8")
        after = "".join(line for line in before.splitlines(keepends=True)
                        if not line.startswith("| face-shadow.png |"))
        plan.text(credits, after)


def plan_pruning(root=ROOT):
    root = Path(root).resolve()
    removed = retired(root)
    plan = Plan(root)
    unity_path = "website/public/unity-index.json"
    urp_path = "website/urp/source-index.json"
    asset_root = root / "website/public/unity-assets"
    original = load(root / unity_path)
    manifests = {}
    unity = curate_unity(original, removed, asset_root, manifests)
    urp = curate_urp(load(root / urp_path), removed)
    plan.json(unity_path, unity)
    plan.json(urp_path, urp, indent=2)
    scenes = all_unity_rows(unity, "scenes")
    scene_ids = {row["id"] for row in scenes}
    runtime = runtime_references(root)
    _, runtime_ids = runtime
    assets = set()
    source_paths = set()
    for row in scenes:
        file = asset_root / "scenes" / (row["id"] + ".json")
        if not file.is_file():
            raise ValueError("Retained scene manifest missing: " + str(file))
        scene = manifests[row["id"]]
        assets.update(scene_files(scene))
        source_paths.update(scene.get("dependencies", []))
        source_paths.update(t.get("source", "") for t in scene.get("textures", []))
        source_paths.update(m.get("source", "") for m in scene.get("meshAssets", []))
        source_paths.update(n.get("meshSource", "") for n in scene.get("nodes", []))
    for file in (asset_root / "scenes").glob("*.json"):
        if file.stem not in scene_ids:
            plan.delete(file.relative_to(root))
    asset_index = load(asset_root / "index.json")
    plan.json("website/public/unity-assets/index.json", [row for row in asset_index if row["id"] in scene_ids])
    for folder in ["meshes", "textures", "references", "skins", "animations", "particles"]:
        for file in (asset_root / folder).glob("*"):
            if not file.is_file():
                continue
            relative = file.relative_to(asset_root).as_posix()
            # E.g. the shared reflection probe is loaded directly by its stable ID.
            if file.stem in runtime_ids:
                assets.add(relative)
            if relative not in assets:
                plan.delete(file.relative_to(root))
    for relative in sorted(assets):
        if not (asset_root / relative).is_file():
            raise ValueError("Retained asset missing: " + relative)
    for directory, index_file, id_field in [
        ("unity-play/frames", "unity-play/index.json", "id"),
        ("unity-thumbs", "unity-thumbs/index.json", None),
    ]:
        index = load(root / "website/public" / index_file)
        kept = [row for row in index if (row[id_field] if id_field else row) in scene_ids]
        plan.json("website/public/" + index_file, kept)
        kept_ids = {row[id_field] if id_field else row for row in kept}
        for file in (root / "website/public" / directory).glob("*.jpg"):
            if file.stem not in kept_ids:
                plan.delete(file.relative_to(root))
    shader_index_path = "website/unity/shaders/index.json"
    descriptors = load(root / shader_index_path)
    kept_descriptors = retained_shader_descriptors(root, descriptors, unity, manifests, runtime)
    plan.json(shader_index_path, kept_descriptors)
    for file in (root / "website/unity/shaders/programs").glob("*.unityshader"):
        if file.stem not in kept_descriptors:
            plan.delete(file.relative_to(root))
    # Card images/videos are not part of the rendering dependency closure.
    for key in sorted(removed):
        collection, id = key.split(":", 1)
        for variant in ["", "wide/", "mobile/"]:
            plan.delete("website/public/effect-posters/" + variant + collection + "/" + id + ".webp")
        for extension in ["webp", "mp4"]:
            plan.delete("website/public/effect-covers/" + collection + "/" + id + "." + extension)
    revision_path = "website/public/effect-covers/revision.json"
    if (root / revision_path).is_file():
        revision = load(root / revision_path)
        digest = hashlib.sha256()
        for id in sorted(row["id"] for field in ["scenes", "programs"] for row in unity[field]):
            cover = root / "website/public/effect-covers/unity" / (id + ".webp")
            if not cover.is_file():
                raise ValueError("Retained cover missing: " + id)
            digest.update(id.encode())
            digest.update(cover.read_bytes())
        revision["unity"] = digest.hexdigest()
        plan.json(revision_path, revision, indent=2)
    provenance_path = "website/public/unity-assets/provenance.json"
    if (root / provenance_path).is_file():
        provenance = load(root / provenance_path)
        provenance["resources"] = {key: value for key, value in provenance.get("resources", {}).items()
                                  if key in source_paths}
        plan.json(provenance_path, provenance)
    plan.notes = {
        "removed_keys": len(removed),
        "catalog_before": {
            "unity": len(original["scenes"]) + len(original["programs"]),
            "urp": len(load(root / urp_path)["items"]),
        },
        "catalog_after": {"unity": len(unity["scenes"]) + len(unity["programs"]), "urp": len(urp["items"])},
        "shared_dependencies": {
            "scenes": [row["id"] for row in unity.get("dependencies", {}).get("scenes", [])],
            "programs": [row["id"] for row in unity.get("dependencies", {}).get("programs", [])],
        },
        "retained_resources": len(assets),
        "retained_shader_programs": len(kept_descriptors),
        "skill_packages_preserved_for_dependency_review": [
            key for key in sorted(removed) if key.startswith("skills:") and
            (root / "skills" / key.split(":")[1]).is_dir()
        ],
    }
    plan_urp_dependencies(plan, urp)
    return plan


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=ROOT)
    parser.add_argument("--apply", action="store_true", help="Apply the reviewed plan after backing up original files")
    parser.add_argument("--report", type=Path, help="Write a JSON report without changing the project")
    args = parser.parse_args()
    plan = plan_pruning(args.root)
    result = {"mode": "apply" if args.apply else "dry-run", **plan.summary()}
    if args.apply:
        backup = plan.apply()
        result["backup"] = str(backup) if backup else None
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({key: value for key, value in result.items() if key not in ["writes", "deletes"]}, ensure_ascii=True))


if __name__ == "__main__":
    main()
