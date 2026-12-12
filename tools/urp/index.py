"""Index every scene and shader program in a LearnURP commit's Assets tree."""
import csv
import json
import re
import subprocess
from argparse import ArgumentParser
from pathlib import Path
import sys
sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from gallery_prune import curate_urp, retired

BASE = Path(__file__).resolve().parents[2]
KINDS = {".unity": "scene", ".shader": "shader", ".compute": "compute", ".shadergraph": "shadergraph"}


def inventory(project):
    def git(*args, data=None):
        return subprocess.check_output(["git", "-C", str(project), *args], input=data)

    revision = git("rev-parse", "HEAD").decode().strip()
    tracked = git("ls-tree", "-rz", "--name-only", revision, "Assets").decode().strip("\0").split("\0")
    paths = {path for path in tracked if Path(path).suffix.lower() in KINDS}
    rows = []
    with Path(__file__).with_name("assets.tsv").open(encoding="utf8") as table:
        for path, kernel, variant, en, zh in csv.reader(table, delimiter="\t"):
            if path not in paths:
                raise ValueError("Duplicate or obsolete source: " + path)
            paths.remove(path)
            rows.append(dict(sourcePath=path, kind=KINDS[Path(path).suffix.lower()], kernel=kernel,
                             variant=int(variant), title=dict(en=en, zh=zh)))
    if paths:
        raise ValueError("Unclassified source examples: " + ", ".join(sorted(paths)))

    # Read IDs from the same commit as the inventory, even in sparse or dirty checkouts.
    specs = [revision + ":" + row["sourcePath"] + ".meta" for row in rows]
    response = git("cat-file", "--batch", data=("\n".join(specs) + "\n").encode())
    offset = 0
    items = []
    for row in rows:
        end = response.index(b"\n", offset)
        header = response[offset:end].split()
        if len(header) != 3 or header[1] != b"blob":
            raise ValueError("Missing tracked metadata: " + row["sourcePath"])
        size = int(header[2])
        meta = response[end + 1 : end + 1 + size]
        offset = end + size + 2
        match = re.search(rb"^guid:\s*([a-f0-9]{32})\s*$", meta, re.M)
        if match is None:
            raise ValueError("Invalid Unity GUID: " + row["sourcePath"])
        items.append(dict(id=match[1].decode(), **row))

    if len({item["id"] for item in items}) != len(items):
        raise ValueError("Duplicate Unity GUID")
    return curate_urp(dict(revision=revision, items=items), retired())


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("project", type=Path, help="Git checkout of csdjk/LearnURP")
    result = inventory(parser.parse_args().project)
    output = BASE / "website/urp/source-index.json"
    output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", "utf8")
    print(f"Indexed {len(result['items'])} scenes and programs under Assets.")
