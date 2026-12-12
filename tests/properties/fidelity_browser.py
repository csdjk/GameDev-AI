"""Sample historical rendering regressions via real gallery cards and their recorded public covers."""
import asyncio
import json
import os
from pathlib import Path
import random
import runpy
import tempfile
from types import SimpleNamespace

ROOT = Path(__file__).resolve().parents[2]
CAPTURE = runpy.run_path(str(ROOT / "tools/capture-effect-covers.py"))
SEED = int(os.environ.get("PROPERTY_SEED", "20261209"))

# Cases with a recorded, redistributable visual oracle in gallery-fidelity.md.
FAMILIES = [
    ("unity", ["CartoonWater", "StylizedWater"]),
    ("unity", ["DepthTexture", "DepthScan", "DepthReconstructWorldCoordinates"]),
    ("unity", ["Mirror", "Ghost", "CommandBufferStencil"]),
    ("unity", ["ShadowMap", "PlanarShadow", "UnityShadow"]),
    ("unity", ["SnowGround", "DistanceBasedTessell", "TessellDemo1"]),
    ("unity", ["Fresnel", "OutLine_Fresnel", "Fresnel_Shield"]),
    ("urp", ["VolumeCloud", "MultiPassCloud"]),
    ("urp", ["StarfieldCrack", "Fire"]),
    ("urp", ["SDF", "SDF-FaceShadow", "DepthTest"]),
]

async def main():
    rng = random.Random(f"{SEED}/gallery-covers")
    inventory = CAPTURE["inventories"]()
    hidden = set(CAPTURE["read"](ROOT / "website/content/gallery-curation.json")["hidden"])
    selected = []
    for collection, names in FAMILIES:
        matches = []
        for row in inventory[collection]:
            key = collection + ":" + row["id"]
            if key in hidden:
                continue
            if collection == "unity":
                if row.get("kind") != "scene":
                    continue
                name = row["name"]
            else:
                path = Path(row["sourcePath"])
                if path.suffix != ".unity":
                    continue
                name = path.stem
            if name in names:
                matches.append(row["id"])
        if not matches:
            raise AssertionError(f"Missing visual regression family {collection}: {names}")
        selected.append((collection, rng.choice(sorted(matches))))
    print(f"gallery first frame | PROPERTY_SEED={SEED} | cases={selected}", flush=True)
    with tempfile.TemporaryDirectory() as temp:
        args = SimpleNamespace(site=os.environ["PROPERTY_BASE_URL"], local_assets=None, local_ink=None,
                               verify=True, output=None, collection=None, ids=[k for _,k in selected],
                               resume=False, log=Path(temp) / "frames.jsonl", jobs=1, tolerance=4.0)
        passed = await CAPTURE["run"](args)
        rows = [json.loads(line) for line in args.log.read_text(encoding="utf8").splitlines()]
        checked = {(r["collection"], r["id"]) for r in rows}
        if checked != set(selected) or not passed:
            failures = [r for r in rows if r.get("errors")]
            raise AssertionError(f"PROPERTY_SEED={SEED} missing={set(selected)-checked} failures={failures}")
        print(f"{len(rows)} public first frames match their covers, max RGB MAE {max(r['mae'] for r in rows):.2f}/255")

if __name__ == "__main__":
    asyncio.run(main())
