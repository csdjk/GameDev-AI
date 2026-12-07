"""Independently verify which edit-mode frames survive removing held assets.

Run after export.ps1. Provide its disposable editor project, complete and public archives,
an installed Unity editor, and a new output folder outside the source project.
"""

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
from PIL import Image, ImageChops

from prepare_archive import reason


def digest(file):
    return hashlib.sha256(file.read_bytes()).hexdigest()


def audit(editor_project, full, public, out, editor):
    out = out.resolve()
    source = editor_project.resolve()
    if out.is_relative_to(source) or out.exists():
        raise ValueError("Choose a new audit folder outside the staged source project")
    if not (source / "Assets/Editor/SceneArchive/UnitySceneExport.cs").is_file():
        raise ValueError(
            "Use the staged Unity project previously created by export.ps1"
        )
    out.mkdir(parents=True)
    project = out / "project"
    for folder in ("Assets", "Packages", "ProjectSettings", "Library"):
        src = source / folder
        if not src.is_dir():
            continue
        result = subprocess.run(
            [
                "robocopy",
                str(src),
                str(project / folder),
                "/E",
                "/MT:12",
                "/R:1",
                "/W:1",
                "/XD",
                ".git",
                "/NJH",
                "/NJS",
                "/NFL",
                "/NDL",
                "/NP",
            ],
            stdout=subprocess.DEVNULL,
        )
        if result.returncode >= 8:
            raise RuntimeError("Could not copy " + str(src))
    scenes = [
        json.loads(f.read_text(encoding="utf8"))
        for f in (public / "scenes").glob("*.json")
    ]
    affected = [d for d in scenes if d.get("withheld")]
    held = {
        v["source"]
        for d in affected
        for v in d["withheld"]
        if v["source"].startswith("Assets/")
    }
    guids = []
    for file in list((project / "Assets").rglob("*")):
        path = file.relative_to(project).as_posix()
        if (
            not file.is_file()
            or file.suffix.lower() == ".meta"
            or not (reason(path) or path in held)
        ):
            continue
        meta = file.with_name(file.name + ".meta")
        if meta.exists():
            match = re.search(
                r"(?m)^guid: ([a-f0-9]{32})",
                meta.read_text(encoding="utf-8-sig", errors="replace"),
            )
            if match:
                guids.append(match[1])
        for asset in [file, meta]:
            if not asset.is_file():
                continue
            target = out / "held-source" / asset.relative_to(project)
            target.parent.mkdir(exist_ok=True, parents=True)
            asset.replace(target)
    (out / "removed-guids.txt").write_text("\n".join(sorted(guids)), encoding="utf8")
    (out / "audit-scenes.txt").write_text(
        "\n".join(d["source"] for d in affected), encoding="utf8"
    )
    shutil.copy2(
        Path(__file__).with_name("UnityReferenceAudit.cs"),
        project / "Assets/Editor/SceneArchive/UnityReferenceAudit.cs",
    )
    env = dict(os.environ, UNITY_CASE_EXPORT=str(out))
    subprocess.run(
        [
            str(editor),
            "-batchmode",
            "-force-d3d11",
            "-projectPath",
            str(project),
            "-executeMethod",
            "UnitySceneExport.AuditFilteredReferences",
            "-quit",
            "-logFile",
            str(out / "editor.log"),
        ],
        env=env,
        check=True,
    )
    approved = {}
    for d in affected:
        id = d["id"]
        filtered = out / "references" / (id + ".jpg")
        original = full / "references" / (id + ".jpg")
        if (
            not filtered.exists()
            or not original.exists()
            or digest(filtered) != digest(original)
        ):
            continue
        with Image.open(filtered) as a, Image.open(original) as b:
            if ImageChops.difference(a.convert("RGB"), b.convert("RGB")).getbbox():
                continue
        held_sig = "\n".join(sorted(v["id"] + " " + v["source"] for v in d["withheld"]))
        approved[id] = {
            "sha256": digest(filtered),
            "heldSetSha256": hashlib.sha256(held_sig.encode()).hexdigest(),
        }
    (out / "audited-references.json").write_text(
        json.dumps(approved, indent=2) + "\n", encoding="utf8"
    )
    print(
        "Physically withheld",
        len(guids),
        "assets; identically reproduced",
        len(approved),
        "of",
        len(affected),
        "edit-mode frames.",
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    for name in ["editor_project", "full", "public", "out", "editor"]:
        parser.add_argument(name, type=Path)
    a = parser.parse_args()
    audit(a.editor_project, a.full, a.public, a.out, a.editor)
