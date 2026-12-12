"""Refresh optional upstream *reading copies* at the revisions in GameDev-AI.

Run only to update the reference collection. The viewer, offline reproducer, npm
build and validation use the checked-in files and never need source checkouts.
The input directory is a parent containing the author's Git repositories.
"""
import argparse
import collections
import io
import json
import pathlib
import re
import subprocess
import sys
import zipfile

ROOT = pathlib.Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "website/public"
OUT = ROOT / "website/sources"
sys.dont_write_bytecode = True
sys.path.insert(0, str(ROOT / "tools/unity-assets"))
from prepare_archive import reason

# Prefer actual runtime assets. Only missing, redistributable images are archived.
TEXT = {".unity", ".shader", ".shadergraph", ".compute", ".mat", ".cs", ".vfx",
        ".controller", ".lighting", ".prefab", ".rendertexture", ".asset"}


def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def read_revision(root, revision, paths):
    # One subprocess per repository, with no index changes or network access.
    requests = "".join(f"{revision}:{path}\n" for path in paths)
    packed = subprocess.check_output(["git", "cat-file", "--batch"], cwd=root,
                                     input=requests.encode("utf8"))
    stream = io.BytesIO(packed)
    for path in paths:
        header = stream.readline().split()
        if len(header) != 3 or header[1] != b"blob":
            raise ValueError(f"No source blob for {root.name} {revision} {path}")
        raw = stream.read(int(header[2]))
        assert stream.read(1) == b"\n"
        if raw.startswith(b"version https://git-lfs"):
            raise ValueError(f"Git LFS pointer in {path}")
        if path.lower().endswith((".jpg", ".png")) or (path.endswith(".asset") and b"\0" in raw):
            yield raw, True
            continue
        if b"\0" in raw:
            raise ValueError(f"Not plain source text: {path}")
        # Unity's SDF authoring scene serialized a workstation-local save path.
        text = re.sub(r"(?m)^(\s*savePath: )[A-Za-z]:[\\/].*?([\\/]Assets[\\/][^\r\n]+)",
                      lambda m: m[1] + m[2][1:].replace("\\", "/"), raw.decode("utf-8-sig"))
        if re.search(r"\b[a-zA-Z]:[\\/]", text):
            raise ValueError(f"Local path in {path}")
        yield text.encode("utf8"), False


def generate(projects):
    unity = read(PUBLIC / "unity-index.json")
    urp = read(ROOT / "website/urp/source-index.json")
    queue = collections.defaultdict(dict)
    media = collections.defaultdict(set)
    unity_root = projects / "LearnUnityShader"

    def source(collection, path, repo, revision, filename=None):
        queue[repo, revision][filename or path] = f"{collection}/{path}"

    paths = {item["path"] for group in (unity, unity["dependencies"])
             for item in group["scenes"] + group["programs"]}
    withheld = set()
    for file in sorted((PUBLIC / "unity-assets/scenes").glob("*.json")):
        scene = read(file)
        paths.update(scene["dependencies"])
        withheld.update(item["source"] for item in scene.get("withheld", []))
        for tex in scene["textures"]:
            if tex.get("file") and tex["source"].startswith("Assets/"):
                media[tex["source"]].add("unity-assets/" + tex["file"])
        for node in scene["nodes"]:
            path = node.get("meshSource", "")
            if node.get("mesh") and path.startswith("Assets/") and path.lower().endswith((".fbx", ".obj", ".dae")):
                media[path].add("unity-assets/meshes/" + node["mesh"] + ".bin")

    for path in sorted(paths):
        if not path.startswith("Assets/") or reason(path):
            continue
        ext = pathlib.PurePosixPath(path).suffix.lower()
        if ext not in TEXT and not (ext in {".png", ".jpg"} and path not in media and path not in withheld):
            continue
        sub = next((s for s in unity["modules"] if path.startswith(s["path"] + "/")), None)
        if sub:
            source("unity", path, unity_root / sub["path"], sub["revision"],
                   path.removeprefix(sub["path"] + "/"))
        else:
            source("unity", path, unity_root, unity["revision"])

    bundled = []
    for item in urp["items"]:
        path = item["sourcePath"]
        # Never import third-party downloadable examples. Their local viewer
        # implementations are exposed by tools/effect-sources.mjs instead.
        if path.startswith("Assets/Scenes/") or path.startswith("Assets/Shaders/"):
            source("urp", path, projects / "LearnURP", urp["revision"])
        else:
            assert item["kernel"] in ("paintcan", "workshop", "worley"), path
            bundled.append(path)

    removed = set(read(ROOT / "website/content/gallery-removals.json")["removed"])
    for file in sorted((ROOT / "skills").glob("*/entry.json")):
        item = read(file)
        if "skills:" + item["slug"] in removed:
            continue
        if item.get("sourceRepo") and item.get("sourcePaths"):
            repo = item["sourceRepo"].split("/")[-1]
            local = {"LcL-Tools-Unity": unity_root / "Assets/LcL-Tools-Unity",
                     "LcL-URP-Render": projects / "LcL-URP-Render",
                     "LcL-VisualEffectGraph": projects / "LcL-VisualEffectGraph"}[repo]
            for path in item["sourcePaths"]:
                source("skills", item["slug"] + "/" + path, local, item["sourceRevision"], path)

    files = {}
    binaries = set()
    for (repo, revision), items in queue.items():
        for key, (raw, binary) in zip(items.values(), read_revision(repo, revision, items), strict=True):
            files[key] = raw
            if binary:
                binaries.add(key)
    for key, urls in media.items():
        assert not reason(key), key
        assert all((PUBLIC / url).is_file() for url in urls), key

    # If a dependency belongs to a withheld model pack, expose its public
    # translated WebGL program, never material/character assets from that pack.
    converted = {row["path"]: row["id"] for row in unity["dependencies"]["programs"]
                 if reason(row["path"]) and row["kind"] == "shader"}
    OUT.mkdir(exist_ok=True)
    stream = io.BytesIO()
    with zipfile.ZipFile(stream, "w") as archive:
        for key in sorted(files):
            entry = zipfile.ZipInfo(key)
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            archive.writestr(entry, files[key], compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
    (OUT / "effect-references.zip").write_bytes(stream.getvalue())
    index = {"text": sorted(files.keys() - binaries), "binary": sorted(binaries),
             "bundled": sorted(bundled), "converted": converted,
             "media": {k: sorted(v) for k, v in sorted(media.items())}}
    (OUT / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=1) + "\n",
                                    encoding="utf8", newline="\n")
    print(len(files), "references,", len(media), "media sources,", len(stream.getvalue()), "bytes")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("projects", type=pathlib.Path)
    generate(parser.parse_args().projects)
