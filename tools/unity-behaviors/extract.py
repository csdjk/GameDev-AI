"""Read authored behavior settings from LearnUnityShader scene YAML."""
import argparse
import json
import re
from pathlib import Path

import yaml


def extract(project):
    assets = project / "Assets"
    guids = {}
    for meta in assets.rglob("*.meta"):
        prefix = meta.read_text("utf-8-sig", errors="replace")[:1024]
        match = re.search(r"(?m)^guid: ([\da-f]{32})$", prefix)
        if match:
            guids[match[1]] = meta.with_suffix("").relative_to(project).as_posix()
    result = {}
    for source in sorted((assets / "Scenes").rglob("*.unity")):
        blocks = re.findall(r"(?ms)^--- !u!(1|114) &(-?\d+)[^\n]*\n(.*?)(?=^--- !u!|\Z)", source.read_text("utf-8-sig", errors="replace"))
        objects = {}
        behaviors = []
        for kind, fid, raw in blocks:
            if kind == "1":
                name = re.search(r"(?m)^  m_Name: (.*)$", raw)
                active = re.search(r"(?m)^  m_IsActive: (\d+)", raw)
                if name:
                    objects[fid] = (name[1], not active or active[1] == "1")
                continue
            ref = re.search(r"(?m)^  m_Script: \{fileID: [^,]+, guid: ([\da-f]+)", raw)
            script = guids.get(ref[1]) if ref else None
            if not script or not script.startswith("Assets/Scenes/"):
                continue
            try:
                data = yaml.safe_load(raw)["MonoBehaviour"]
            except (yaml.YAMLError, KeyError):
                continue
            settings = {key: value for key, value in data.items() if not key.startswith("m_") and not key.lower().endswith("savepath")}
            behaviors.append((str(data["m_GameObject"]["fileID"]), bool(data.get("m_Enabled", 1)), script, settings))
        entries = []
        for fid, enabled, script, settings in behaviors:
            name, active = objects.get(fid, ("", True))
            entries.append(dict(script=script, node=name, enabled=enabled and active, values=settings))
        if entries:
            result[source.relative_to(assets / "Scenes").as_posix()] = entries
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("project", type=Path)
    parser.add_argument("--output", type=Path, default=Path("website/unity/behaviors/settings.json"))
    args = parser.parse_args()
    data = extract(args.project)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{len(data)} scenes / {sum(map(len, data.values()))} serialized behavior records")
