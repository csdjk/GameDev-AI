"""Package Unity play-mode reference frames using the same public asset selection as each scene."""
import argparse
import json
import re
from pathlib import Path
from shutil import copyfile

def package(full, public_assets, public_play, log):
    def read(path): return json.loads(path.read_text("utf8"))
    def save(path,rows):path.write_text(json.dumps(rows,ensure_ascii=False,separators=(",",":"))+"\n","utf8")
    allow={r["id"] for r in read(public_assets/"index.json") if r["reference"] and not r["withheld"]}
    events={}
    if log and log.is_file():
        active=""
        for line in log.read_text("utf8",errors="replace").splitlines():
            if line.startswith("Loaded scene '"):active=line.split("'")[1]
            if active.startswith("Assets/") and re.match(r"^\w+(Exception|Error):",line):
                events.setdefault(active,set()).add(line.strip())
    local,public=[],[]
    (public_play/"frames").mkdir(parents=True,exist_ok=True)
    for row in read(full/"index.json"):
        id=row["id"];src=full/"play-references"/(id+".jpg")
        value={"id":id,"frame":8,"fps":30,"notes":sorted(events.get(row["source"],[]))}
        if not src.is_file():continue
        local.append(value)
        if id in allow:
            copyfile(src,public_play/"frames"/src.name);public.append(value)
    kept = {row["id"] for row in public}
    for file in (public_play / "frames").glob("*.jpg"):
        if file.stem not in kept:
            file.unlink()
    save(full/"play-index.json",local);save(public_play/"index.json",public)
    print(len(local),"local play references,",len(public),"published")
if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("--archive",type=Path,default=Path("Temp/unity-assets"));p.add_argument("--assets",type=Path,default=Path("website/public/unity-assets"));p.add_argument("--out",type=Path,default=Path("website/public/unity-play"));p.add_argument("--log",type=Path);a=p.parse_args()
    package(a.archive,a.assets,a.out,a.log)
