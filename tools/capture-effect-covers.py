"""Render gallery covers from the actual public Three.js canvases.

Run a public-assets production preview, then:
    python tools/capture-effect-covers.py http://localhost:4895/GameDev-AI/ --jobs 3
Requires Playwright Chromium and Pillow. Use --ids to refresh specific cases.
"""
import argparse
import asyncio
import io
import json
from pathlib import Path
from urllib.parse import urlencode

from PIL import Image, ImageStat
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "website/public"

def inventory(collection):
    if collection == "unity":
        index = json.loads((PUBLIC / "unity-index.json").read_text("utf8"))
        return index["scenes"] + index["programs"]
    return json.loads((ROOT / "website/urp/source-index.json").read_text("utf8"))["items"]

async def run(args):
    queue = asyncio.Queue()
    results = []
    sources = [args.collection] if args.collection else ["unity", "urp"]
    for source in sources:
        folder = args.output / source
        folder.mkdir(parents=True, exist_ok=True)
        for row in inventory(source):
            key = row["id"]
            name = row.get("name") or row["sourcePath"].split("/")[-1].rsplit(".", 1)[0]
            if args.ids and key not in args.ids and name not in args.ids:
                continue
            target = folder / (key + ".webp")
            if not (args.resume and target.is_file()):
                queue.put_nowait((source, key, name, target))
    total = queue.qsize()
    args.log.parent.mkdir(parents=True, exist_ok=True)
    with args.log.open("w", encoding="utf8") as log:
        async with async_playwright() as runner:
            chrome = await runner.chromium.launch(args=["--enable-webgl", "--enable-unsafe-swiftshader",
                "--disable-background-timer-throttling", "--disable-renderer-backgrounding"])
            async def worker():
                ctx = await chrome.new_context(viewport={"width": 960, "height": 670}, device_scale_factor=1)
                while not queue.empty():
                    source, key, name, target = queue.get_nowait()
                    page = await ctx.new_page()
                    problems = []
                    def on_console(message):
                        if message.type == "error" and ("Shader Error" in message.text or "VALIDATE_STATUS" in message.text):
                            problems.append(message.text[:700])
                    page.on("console", on_console)
                    page.on("pageerror", lambda error: problems.append(str(error)[:700]))
                    row = {"collection": source, "id": key, "name": name}
                    try:
                        query = urlencode({"case": key, "collection": source, "lang": "en", "time": ".65"})
                        await page.goto(args.site.rstrip("/") + "/effects/?" + query, wait_until="domcontentloaded", timeout=60000)
                        await page.wait_for_function("""() => document.querySelector('#stage[data-ready=true] canvas,#stage[data-failed=true],#preview-stage[data-ready=true] canvas,#preview-stage[data-ready=false]')""",timeout=60000)
                        stage = page.locator("#stage[data-ready=true],#preview-stage[data-ready=true]").first
                        if not await stage.count():
                            raise RuntimeError("Preview unavailable: " + (await page.locator("#state,#preview-message").first.text_content() or ""))
                        await page.add_style_tag(content="#stage, #preview-stage {width:512px!important;height:288px!important;min-height:0!important;max-height:none!important;aspect-ratio:auto!important}")
                        await page.wait_for_timeout(240)
                        canvas = stage.locator("canvas").first
                        png = await canvas.screenshot(timeout=35000, animations="allow")
                        image = Image.open(io.BytesIO(png)).convert("RGB").resize((512,288),Image.Resampling.LANCZOS)
                        deviation = max(ImageStat.Stat(image).stddev)
                        row["contrast"] = round(deviation, 2)
                        if deviation < .5:
                            problems.append("Uniform frame")
                        if not problems:
                            temp = target.with_suffix(".tmp")
                            image.save(temp, format="WEBP", quality=82, method=4)
                            temp.replace(target)
                    except Exception as error:
                        problems.append(str(error)[:900])
                    finally:
                        await page.close()
                    row["errors"] = list(dict.fromkeys(problems))
                    results.append(row)
                    log.write(json.dumps(row, ensure_ascii=False)+"\n")
                    log.flush()
                    if row["errors"] or len(results)%20==0:
                        print(f"{len(results)}/{total} {name}: {row['errors']}", flush=True)
                await ctx.close()
            await asyncio.gather(*(worker() for _ in range(max(1,args.jobs))))
            await chrome.close()
    failed = sum(bool(row["errors"]) for row in results)
    print(f"{total-failed}/{total} rendered. Report: {args.log}")
    return not failed

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site")
    parser.add_argument("--collection",choices=["unity","urp"])
    parser.add_argument("--jobs",type=int,default=3)
    parser.add_argument("--output",type=Path,default=PUBLIC/"effect-covers")
    parser.add_argument("--log",type=Path,default=ROOT/"Temp/effect-covers.jsonl")
    parser.add_argument("--ids",nargs="+")
    parser.add_argument("--resume",action="store_true")
    raise SystemExit(0 if asyncio.run(run(parser.parse_args())) else 1)
