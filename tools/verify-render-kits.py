"""Download each published card and boot its own extracted replay with off-origin requests blocked."""
import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import json
from pathlib import Path
import runpy
import tempfile
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright


def exercise(ctx, key, site, kit, href):
    family, name = key.split(":")
    at = "3.5" if name == "rainbow-black-hole" else "0.42"
    state = "&t=" if family == "unity" or name == "ink-slash" else "&paused=1&time="
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.route(lambda url: url.endswith(("/api/effect-heat/copy", "/rest/v1/rpc/gallery_copy")),
               lambda r: r.fulfill(json={"counted":False,"week":0,"total":0}))
    try:
        kit["open_page"](page, href(site, family, name) + state + at)
        text, recipe = kit["copy"](page)
        assert recipe["key"] == key, (key, recipe["key"])
        with page.expect_download(timeout=90000) as download:
            page.locator(".replay-download button").first.evaluate("b=>b.click()")
        path = download.value.path()
        size = path.stat().st_size
        assert not errors, errors[:2]
    finally:
        page.close()
    with tempfile.TemporaryDirectory(dir=Path("Temp").resolve(), prefix="render-kit-") as folder:
        root = Path(folder)
        kit["unpack"](path, root)
        assert (root / "prompt.md").read_text("utf8") == text.replace("\r\n", "\n"), "Copy and download differ"
        kit["check_files"](root, recipe)
        kit["replay"](ctx, root, recipe)
        files = json.loads((root / "recipe.json").read_text("utf8"))["sources"]
        return {"bytes":size, "sources":len(files), "replayed":True}


def batch(keys, site, kit, href, save):
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge", args=["--enable-gpu"])
        for key in keys:
            with browser.new_context(viewport={"width":1280,"height":840}, accept_downloads=True) as ctx:
                ctx.add_init_script("Object.defineProperty(navigator,'clipboard',{value:{writeText:async v=>window.lastCopy=v}})")
                try:
                    result = exercise(ctx, key, site, kit, href)
                except Exception as error:
                    result = {"errors":[type(error).__name__,str(error).split("\n")[0][:200]]}
                save(key, result)
        browser.close()


def main():
    import threading
    parser = argparse.ArgumentParser()
    parser.add_argument("site")
    parser.add_argument("--jobs", type=int, default=2)
    parser.add_argument("--key", action="append")
    parser.add_argument("--out", type=Path, default=Path("docs/rendering/standard/kits.json"))
    parser.add_argument("--resume", action="store_true")
    args = parser.parse_args()
    assert urlsplit(args.site).hostname in ("localhost","127.0.0.1") and args.jobs > 0
    rows = json.loads(Path("docs/rendering/dependencies.json").read_text("utf8"))["rows"]
    keys = [r["key"] for r in rows if r["listing"]=="public"]
    report = json.loads(args.out.read_text("utf8")) if (args.key or args.resume) and args.out.exists() else {}
    queue = list(args.key or keys)
    assert all(k in keys for k in queue)
    if args.resume:
        queue = [k for k in queue if not report.get(k,{}).get("replayed")]
    kit = runpy.run_path("tools/verify-reproduction.py")
    href = runpy.run_path("tools/capture-effect-covers.py")["default_url"]
    lock = threading.Lock()
    args.out.parent.mkdir(exist_ok=True, parents=True)
    Path("Temp").mkdir(exist_ok=True)

    def save(key, result):
        with lock:
            report[key] = result
            args.out.write_text(json.dumps(report,indent=1,sort_keys=True)+"\n","utf8")
            print(len(report),key,result,flush=True)
    with ThreadPoolExecutor(max_workers=args.jobs) as pool:
        jobs = [pool.submit(batch, queue[i::args.jobs], args.site.rstrip("/")+"/", kit, href, save)
                for i in range(min(args.jobs,len(queue)))]
        for job in as_completed(jobs):
            job.result()
    bad = [k for k,v in report.items() if not v.get("replayed")]
    if bad:
        raise SystemExit(f"Review {len(bad)} kits")


if __name__ == "__main__":
    main()
