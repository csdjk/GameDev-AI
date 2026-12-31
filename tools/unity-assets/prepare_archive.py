"""Prepare a complete local archive and a shareable subset from the Unity Editor export.

Use the exact upstream project, so its notices and asset paths can travel alongside the conversion.
Only run on your own export directory. No project source files are modified.
"""

import argparse
import hashlib
import json
import pathlib
import shutil
import tempfile
import re
from PIL import Image
import sys
sys.dont_write_bytecode = True
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from gallery_prune import required_scene_ids


def write_json(file, data):
    file.parent.mkdir(parents=True, exist_ok=True)
    file.write_text(
        json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf8"
    )


# These named third-party characters, store packs and artist samples need individual permission
# to distribute their downloadable source assets. Locally exported originals remain available.
REVIEW = [
    (
        "Assets/Models/DamagedHelmet/",
        "earlier Damaged Helmet attribution/noncommercial provenance requires review",
    ),
    ("Assets/Models/FortniteOmega/", "Epic Games character"),
    ("Assets/Models/NieRAutomata/", "NieR:Automata character"),
    ("Assets/Models/OverHit/", "OVERHIT character"),
    ("Assets/Models/YuanShen/", "Genshin Impact character"),
    ("Assets/Models/Jan/", "third-party Jan character"),
    ("Assets/Models/RobotKyle/", "Unity Asset Store Robot Kyle source model"),
    ("Assets/Models/SciFi_Fighter_AK5/", "third-party SciFi Fighter AK5 asset pack"),
    ("Assets/Models/Head/", "third-party scanned human head"),
    ("Assets/Models/WhiteModel/Role/", "imported animated game character"),
    ("Assets/Textures/InteriorMap/simon-hughes-", "named third-party artwork"),
    ("Assets/Textures/2DSprite/bg2.jpg", "third-party character illustration"),
    ("Assets/Textures/2DSprite/bg3.jpg", "third-party character illustration"),
    ("Assets/Textures/2DSprite/sprite", "third-party character illustration"),
    ("Assets/Textures/girl.jpg", "third-party character illustration"),
    ("Assets/SkyBox/CartoonSkbox/FS", "Render Knight Fantasy Skybox pack"),
    ("Assets/SkyBox/SP/", "Substance 3D Painter environment"),
]


def reason(path):
    return next(
        (title for prefix, title in REVIEW if path.lower().startswith(prefix.lower())),
        None,
    )


def prepare_textures(full):
    # Unity can import DDS bytes even when the source filename ends in .png.
    for texture in full.glob("textures/*.png"):
        with texture.open("rb") as stream:
            if stream.read(4) == b"DDS ":
                shutil.copy2(texture, texture.with_suffix(".source.dds"))
    for source in full.glob("textures/*.source*"):
        dest = source.with_name(source.name.split(".source")[0] + ".png")
        output = tempfile.NamedTemporaryFile(dir=dest.parent, suffix=".png.tmp", delete=False)
        temp = pathlib.Path(output.name)
        try:
            with output, Image.open(source) as image:
                mode = "RGBA" if "A" in image.getbands() or image.mode == "P" else "RGB"
                image.convert(mode).save(output, format="PNG", optimize=True)
            temp.replace(dest)
        finally:
            temp.unlink(missing_ok=True)


GENERATED_EXR = re.compile(r"textures/generated_[0-9a-f]{32}\.exr")


def share_generated_environments(public, texture_files):
    """Share identical, already-approved sky bakes without changing texture IDs."""
    by_digest = {}
    aliases = {}
    for name in sorted(texture_files):
        if not GENERATED_EXR.fullmatch(name):
            continue
        digest = hashlib.sha256((public / name).read_bytes()).digest()
        canonical = by_digest.setdefault(digest, name)
        if canonical != name:
            aliases[name] = canonical
    if aliases:
        for path in public.glob("scenes/*.json"):
            scene = json.loads(path.read_text(encoding="utf8"))
            changed = False
            for texture in scene["textures"]:
                if texture["file"] in aliases:
                    texture["file"] = aliases[texture["file"]]
                    changed = True
            if changed:
                write_json(path, scene)
    write_json(public / "texture-aliases.json", aliases)
    return texture_files.difference(aliases)


def prepare(full, public, source, revision):
    audits_path = pathlib.Path(__file__).with_name("audited-references.json")
    audits = (
        json.loads(audits_path.read_text(encoding="utf8"))
        if audits_path.is_file()
        else {}
    )
    prepare_textures(full)
    selected_scenes = required_scene_ids()
    index = []
    pubindex = []
    inventory = {}
    covered = set()
    for folder in (
        "scenes",
        "references",
        "meshes",
        "textures",
        "skins",
        "animations",
        "particles",
    ):
        (public / folder).mkdir(parents=True, exist_ok=True)

    def copy(rel):
        if not rel or rel in covered:
            return
        name = full / rel
        if not name.is_file():
            raise ValueError(f"Export missing {rel}")
        path = public / rel
        if (
            not path.exists()
            or path.stat().st_size != name.stat().st_size
            or name.stat().st_mtime > path.stat().st_mtime
            # Restoring an older export can change a bake without changing its size.
            or (GENERATED_EXR.fullmatch(rel) and path.read_bytes() != name.read_bytes())
        ):
            shutil.copy2(name, path)
        covered.add(rel)

    for file in sorted(full.glob("scenes/*.json")):
        d = json.loads(file.read_text(encoding="utf-8-sig"))
        issues = {}
        index.append(
            dict(
                id=d["id"],
                source=d["source"],
                reference=d["reference"]["file"] or None,
                withheld=0,
                nodes=len(d["nodes"]),
                meshes=sum(bool(n["mesh"]) for n in d["nodes"]),
            )
        )

        if selected_scenes is not None and d["id"] not in selected_scenes:
            continue

        def permit(uid, path):
            r = reason(path)
            inventory[path] = r or "upstream project resource"
            if not r:
                return True
            issues[uid] = {"id": uid, "source": path, "reason": r}
            return False

        for n in d["nodes"]:
            for behaviour in n["behaviours"]:
                for prop in behaviour["properties"]:
                    raw = prop["value"]
                    if isinstance(raw, str) and re.match(r"^[a-zA-Z]:[/\\]", raw):
                        relative = raw.replace("\\", "/").partition("/Assets/")
                        prop["value"] = (
                            "Assets/" + relative[2]
                            if relative[1]
                            else pathlib.PureWindowsPath(raw).name
                        )
            if not n["mesh"]:
                continue
            if permit(n["mesh"], n["meshSource"]):
                copy("meshes/" + n["mesh"] + ".bin")
            else:
                n["mesh"] = ""
        for n in d["nodes"]:
            skin = n.get("skin")
            if skin:
                if permit(skin["id"], skin["source"]):
                    copy("meshes/" + skin["id"] + ".bin")
                    copy(skin["file"])
                else:
                    n["skin"] = None
            animator = n.get("animation")
            if animator:
                for binding in animator["clips"]:
                    clip = binding["clip"]
                    if permit(clip["id"], clip["source"]):
                        copy(clip["file"])
                    else:
                        clip["file"] = ""
            particles = n.get("particles")
            if particles and particles.get("stream"):
                copy(particles["stream"])
        for m in d.get("meshAssets", []):
            if permit(m["id"], m["source"]):
                copy("meshes/" + m["id"] + ".bin")
        d["meshAssets"] = [
            m for m in d.get("meshAssets", []) if not reason(m["source"])
        ]
        for tx in d["textures"]:
            if not tx["file"]:
                continue
            if permit(tx["id"], tx["source"]):
                copy(tx["file"])
            else:
                tx["file"] = ""
        # An equirectangular bake may contain an external sky. Treat it as the same source asset.
        sky = d["environment"].get("skyTexture", "")
        if sky:
            skyMat = next(
                (m for m in d["materials"] if m["id"] == d["environment"]["skybox"]),
                None,
            )
            external = next(
                (
                    t["source"]
                    for t in (skyMat or {}).get("textures", [])
                    if reason(t["source"])
                ),
                None,
            )
            if external:
                for t in d["textures"]:
                    if t["id"] == sky:
                        t["file"] = ""
                        issues[sky] = {
                            "id": sky,
                            "source": external,
                            "reason": reason(external),
                        }
        # A baked reflection can reproduce a third-party character even with the original mesh removed.
        if issues:
            derived = {
                n["reflectionProbe"]["texture"]
                for n in d["nodes"]
                if n.get("reflectionProbe") and n["reflectionProbe"]["mode"] == "Baked"
            }
            for tx in d["textures"]:
                if tx["id"] in derived and tx["file"]:
                    tx["file"] = ""
                    issues[tx["id"]] = {
                        "id": tx["id"],
                        "source": tx["source"],
                        "reason": "reflection baked from a scene containing withheld artwork",
                    }
        ref = d["reference"]["file"]
        proof = audits.get(d["id"])
        independent_frame = None
        if issues and ref and proof:
            held_set = "\n".join(
                sorted(v["id"] + " " + v["source"] for v in issues.values())
            )
            # Each approved frame was rendered independently in a Unity project without the held assets.
            # Source/frame or policy changes invalidate previous pixel-equivalence evidence.
            sha = lambda path: hashlib.sha256(path.read_bytes()).hexdigest()
            if (
                hashlib.sha256(held_set.encode()).hexdigest() == proof["heldSetSha256"]
                and sha(full / ref) == proof["sha256"]
            ):
                for candidate in (
                    full / "filtered-references" / pathlib.Path(ref).name,
                    public / ref,
                    pathlib.Path(__file__).resolve().parents[2]
                    / "website/public/unity-assets"
                    / ref,
                ):
                    if candidate.is_file() and sha(candidate) == proof["sha256"]:
                        independent_frame = candidate
                        break
        if independent_frame is not None:
            if independent_frame.resolve() != (public / ref).resolve():
                shutil.copy2(independent_frame, public / ref)
            covered.add(ref)
            d["reference"]["warnings"].append(
                "Independently rendered in a filtered Unity project. The camera image matches the full edit-mode frame byte for byte."
            )
        elif issues and ref:
            d["reference"]["mode"] = "unavailable"
            d["reference"]["file"] = ""
            d["reference"]["warnings"].append(
                "Full Unity reference is available in the local archive; it includes source assets pending redistribution review."
            )
        elif ref:
            copy(ref)
        d["withheld"] = list(issues.values())
        pubindex.append(
            dict(
                index[-1],
                withheld=len(issues),
                reference=d["reference"]["file"] or None,
                meshes=sum(bool(n["mesh"]) for n in d["nodes"]),
            )
        )
        write_json(public / "scenes" / file.name, d)
        covered.add("scenes/" + file.name)
    # Retired standalone scenes are omitted; dependency scenes still travel with live shaders.
    if selected_scenes is not None:
        for file in public.glob("scenes/*.json"):
            if file.stem not in selected_scenes:
                file.unlink()
    # Eliminate orphaned pool blobs from a previous run (particularly newly withheld content).
    allowed_meshes = set()
    allowed_tex = set()
    for f in public.glob("scenes/*.json"):
        d = json.loads(f.read_text(encoding="utf8"))
        allowed_meshes.update(
            "meshes/" + n["mesh"] + ".bin" for n in d["nodes"] if n["mesh"]
        )
        allowed_meshes.update(
            "meshes/" + n["skin"]["id"] + ".bin" for n in d["nodes"] if n.get("skin")
        )
        allowed_meshes.update(
            "meshes/" + n["id"] + ".bin"
            for n in d.get("meshAssets", [])
            if not reason(n["source"])
        )
        allowed_tex.update(t["file"] for t in d["textures"] if t["file"])
    allowed_tex = share_generated_environments(public, allowed_tex)
    for folder in (
        "meshes",
        "textures",
        "references",
        "skins",
        "animations",
        "particles",
    ):
        for f in (public / folder).glob("*"):
            rel = f.relative_to(public).as_posix()
            if (
                rel not in covered
                or (folder == "meshes" and rel not in allowed_meshes)
                or (folder == "textures" and rel not in allowed_tex)
            ):
                f.unlink()
    shutil.copy2(pathlib.Path(__file__).with_name("CREDITS.md"), public / "CREDITS.md")
    write_json(full / "index.json", index)
    write_json(public / "index.json", pubindex)
    if source:
        notices = public / "upstream-notices"
        notices.mkdir(exist_ok=True)
        for file in source.glob("Assets/**/*"):
            if (
                file.is_file()
                and file.suffix.lower() in [".txt", ".md", ".license"]
                and (
                    "license" in file.name.lower()
                    or "notice" in file.name.lower()
                    or "copyright" in file.name.lower()
                )
            ):
                outfile = notices / file.relative_to(source)
                outfile.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(file, outfile)
    write_json(
        public / "provenance.json",
        dict(
            upstream="https://github.com/csdjk/LearnUnityShader",
            revision=revision,
            resources=inventory,
        ),
    )
    print(
        "Scenes",
        len(index),
        "public references",
        sum(bool(i["reference"]) for i in pubindex),
        "withheld-resource scenes",
        sum(bool(i["withheld"]) for i in pubindex),
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("full", type=pathlib.Path)
    p.add_argument("public", type=pathlib.Path)
    p.add_argument("--source", type=pathlib.Path)
    p.add_argument("--revision", required=True)
    a = p.parse_args()
    prepare(a.full, a.public, a.source, a.revision)
