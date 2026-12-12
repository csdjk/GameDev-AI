"""Verify file references and GPU buffer layouts after preparing either edition."""

import argparse
from collections import Counter
import json
from pathlib import Path
import struct

from PIL import Image


def validate(root):
    index = json.loads((root / "index.json").read_text(encoding="utf-8-sig"))
    seen = set()
    assets = set()
    totals = Counter()

    def asset(relative):
        if not relative:
            return
        file = (root / relative).resolve()
        if not file.is_relative_to(root.resolve()) or not file.is_file():
            raise ValueError(f"Invalid asset reference: {relative}")
        if relative in assets:
            return
        assets.add(relative)
        if relative.startswith("meshes/"):
            with file.open("rb") as fp:
                magic, vertices, flags, groups = struct.unpack("<4sIII", fp.read(16))
                if magic != b"U3M1":
                    raise ValueError(f"Invalid mesh header: {relative}")
                stride = (
                    12
                    + 12 * bool(flags & 1)
                    + 16 * bool(flags & 2)
                    + 4 * bool(flags & 4)
                )
                for i in range(4):
                    if flags & (8 << i):
                        stride += 4 * (2 + ((flags >> (12 + 2 * i)) & 3))
                fp.seek(vertices * stride, 1)
                for _ in range(groups):
                    topology, indices = struct.unpack("<II", fp.read(8))
                    if topology == 0 and indices % 3:
                        raise ValueError(f"Invalid triangle list: {relative}")
                    fp.seek(indices * 4, 1)
                if fp.tell() != file.stat().st_size:
                    raise ValueError(f"Unexpected mesh length: {relative}")
        elif relative.startswith("textures/") and file.suffix.lower() in (".png", ".jpg", ".jpeg"):
            with Image.open(file) as image:
                if image.format not in ("PNG", "JPEG", "WEBP"):
                    raise ValueError(f"Unsupported browser image format {image.format}: {relative}")
                image.verify()
        elif relative.startswith("references/"):
            with Image.open(file) as im:
                if im.size != (640, 360):
                    raise ValueError(f"Unexpected reference size: {relative}")
                im.verify()

    for item in index:
        scene_id = item["id"]
        if scene_id in seen:
            raise ValueError(f"Duplicate scene ID: {scene_id}")
        seen.add(scene_id)
        scene = json.loads(
            (root / "scenes" / f"{scene_id}.json").read_text(encoding="utf-8-sig")
        )
        if scene["id"] != scene_id or item["source"] != scene["source"]:
            raise ValueError(f"Index mismatch: {scene_id}")
        if (scene["reference"]["file"] or None) != item["reference"]:
            raise ValueError(f"Reference mismatch: {scene_id}")
        asset(item["reference"])
        totals["references"] += bool(item["reference"])
        for i, node in enumerate(scene["nodes"]):
            if node["parent"] < -1 or node["parent"] >= i:
                raise ValueError(f"Invalid hierarchy in {scene_id} at {i}")
            mesh = node["mesh"]
            if mesh:
                asset("meshes/" + mesh + ".bin")
                totals["renderers_with_mesh"] += 1
            if node.get("skin"):
                asset("meshes/" + node["skin"]["id"] + ".bin")
                asset(node["skin"]["file"])
            if node.get("animation"):
                for binding in node["animation"]["clips"]:
                    asset(binding["clip"]["file"])
            if node.get("particles"):
                asset(node["particles"]["stream"])
        for mesh in scene.get("meshAssets", []):
            asset("meshes/" + mesh["id"] + ".bin")
        for texture in scene["textures"]:
            asset(texture["file"])
        totals["nodes"] += len(scene["nodes"])
        totals["issues"] += len(scene["issues"])
        totals["withheld_scenes"] += bool(scene.get("withheld"))
    if seen != {p.stem for p in (root / "scenes").glob("*.json")}:
        raise ValueError("Scene directory and gallery index disagree")
    print(json.dumps(dict(scenes=len(seen), files=len(assets), **totals)))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("root", type=Path)
    validate(parser.parse_args().root)
