"""Bind the audit to the current working tree and check the entire fresh public build."""
import hashlib
from html.parser import HTMLParser
import json
import os
from pathlib import Path
import subprocess
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[2]
os.chdir(ROOT)
dist = Path(os.environ.get("INVARIANT_DIST", ROOT / "dist")).resolve()
extensions = {".ts",".js",".mjs",".py",".ps1",".cs",".yml",".yaml",".json",".html",".css",".unityshader",".glsl",".md"}
top = {"package.json","package-lock.json","vite.config.js","tsconfig.json"}
paths = subprocess.check_output(["git","ls-files","-c","-o","--exclude-standard","-z"]).split(b"\0")
digest=hashlib.sha256()
count=0
for raw in sorted(set(paths)-{b""}):
    name=raw.decode("utf8")
    if name not in top and not (name.startswith(("website/","skills/","tools/","community/",".github/workflows/")) and Path(name).suffix.lower() in extensions):
        continue
    p=Path(name)
    if p.is_file():
        digest.update(raw+b"\0"+hashlib.sha256(p.read_bytes()).digest())
        count+=1
print("Selected production inputs:",subprocess.check_output(["git","rev-parse","--short","HEAD"]).decode().strip(),
      "with",count,"source/config/data files, SHA-256",digest.hexdigest())

class Head(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.canonical=[]
        self.preloads=set()
        self.noindex=False
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag=="link" and a.get("rel")=="canonical": self.canonical.append(a["href"])
        if tag=="link" and a.get("rel")=="preload" and a.get("as")=="fetch":
            self.preloads.add(a.get("href"))
        if tag=="meta" and a.get("name")=="robots": self.noindex="noindex" in a.get("content","").split(",")

site="https://csdjk.github.io/GameDev-AI/"
hints={"/GameDev-AI/unity-cards.json","/GameDev-AI/urp-index.json"}
pages = {}
for path in dist.rglob("*.html"):
    details=Head()
    details.feed(path.read_text(encoding="utf8"))
    relative=path.relative_to(dist).as_posix()
    pages[relative]=details
    assert (details.preloads & hints)==(hints if relative=="index.html" else set()),relative
terms=json.loads(Path("website/content/terms.json").read_text(encoding="utf8"))
hidden=set(json.loads(Path("website/content/gallery-curation.json").read_text(encoding="utf8"))["hidden"])
skill_ids={"ink-slash"}|{p.parent.name for p in Path("skills").glob("*/entry.json")}
removed=set(json.loads(Path("website/content/gallery-removals.json").read_text(encoding="utf8"))["removed"])
replacements=json.loads(Path("website/content/gallery-duplicates.json").read_text(encoding="utf8"))
# The archive endpoint still serves shared skill source packages by slug.
listed_ids={s for s in skill_ids if "skills:"+s not in removed}
# Retired standalone entries may retain shared source code. Their static URL
# is a noindex redirect, even if the last entry.json was deleted.
for key in sorted(removed):
    if not key.startswith("skills:"):
        continue
    path=key.removeprefix("skills:")+"/index.html"
    page=pages[path]
    target=replacements.get(key)
    destination="?unlisted=1"
    if target and target not in removed:
        source,slug=target.split(":")
        destination=slug+"/" if source=="skills" else f"effects/?collection={source}&case={slug}"
    assert page.canonical==[site+destination] and page.noindex,path
metas={s+"/":("skills:"+s in hidden) for s in listed_ids}
metas.update({"terms/"+term["slug"]+"/":False for term in terms})
metas["terms/"]=False
for route,hide in metas.items():
    page=pages[route+"index.html"]
    assert page.canonical==[site+route] and page.noindex==hide,route

expected={p.parent.name for p in Path("skills").glob("*/SKILL.md") if p.parent.name in skill_ids}
archives=list(dist.glob("*.zip"))
assert {p.stem for p in archives}==expected
members=0
for path in archives:
    with ZipFile(path) as z:
        assert z.testzip() is None
        names=z.namelist()
        assert len(set(names))==len(names)
        for item in z.infolist():
            parts=item.filename.split("/")
            assert parts[0]==path.stem and all(s not in ("..","") for s in parts)
            assert item.date_time==(2000,1,1,0,0,0)
        members+=len(names)
print(f"B2: {len(pages)} HTML files, homepage-only gallery preloads, canonical and listing metadata on all {len(metas)} generated routes; {len(archives)} ZIPs, {members} unique per-package, root-contained, fixed-timestamp members.")
