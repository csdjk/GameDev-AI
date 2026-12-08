"""Capture the live gallery at its normal entry point and first frame.

Start a production preview, then:
    python tools/capture-effect-covers.py http://localhost:4895/GameDev-AI/ --jobs 4

For original locally installed Unity assets start a preview with
UNITY_ASSET_PROFILE=capture-local and pass --local-assets Temp/unity-assets.
Private frames are written under that export, never into website/public.
Requires Playwright Chromium, Pillow, and FFmpeg for the short skill previews.
"""

import argparse
import asyncio
import base64
import hashlib
import io
import json
import os
import time
from pathlib import Path
from urllib.parse import urlencode, urlparse

from PIL import Image, ImageChops, ImageStat
from playwright.async_api import Error as BrowserError
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "website/public"
WIDTH, HEIGHT, FPS, CLIP_SECONDS = 640, 360, 18, 3

# Freeze animation time before the page starts: first frame, unchanged default
# controls, ordinary camera. Advance the same RAF loop for short hover clips.
CLOCK_SETUP = """
(() => {
  const nativeFrame = window.requestAnimationFrame.bind(window);
  let now = 0, serial = 0;
  const callbacks = new Map();
  performance.now = () => now;
  window.requestAnimationFrame = fn => {callbacks.set(++serial,fn);return serial};
  window.cancelAnimationFrame = id => callbacks.delete(id);
  window.galleryStep = seconds => {
    now += seconds * 1000;
    for(const id of [...callbacks.keys()]){
      const fn=callbacks.get(id);
      if (fn) { callbacks.delete(id); fn(now); }
    }
  };
  window.galleryComposited = () => new Promise(resolve => nativeFrame(() => nativeFrame(resolve)));
  const getContext=HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext=function(kind,options,...rest){
    if(kind==='webgl2'||kind==='webgl') options={...options,preserveDrawingBuffer:true};
    return getContext.call(this,kind,options,...rest);
  };
"""
# Input tests need the ordinary layout so clicks reach the actual canvas.
CLOCK = CLOCK_SETUP + "})();"
INIT = CLOCK_SETUP + """
  const css = document.createElement('style');
  css.textContent='#stage,#preview-stage{position:fixed!important;inset:0 auto auto 0!important;z-index:2147483600!important;width:640px!important;height:360px!important;min-height:0!important;min-width:0!important;max-height:none!important;max-width:none!important;aspect-ratio:auto!important;box-sizing:border-box!important;margin:0!important;padding:0!important;border:0!important;border-radius:0!important;transform:none!important}#stage:has(.ink-preview-panel){display:block!important}#stage .ink-preview-panel{width:100%!important;margin:0!important;padding:0!important;border:0!important} #stage .viewport:has(canvas){width:640px!important;height:360px!important;max-width:none!important;max-height:none!important;min-height:0!important;aspect-ratio:auto!important}#stage .controls,#stage .ink-inspector{display:none!important}#stage>canvas,#stage .viewport>canvas,#preview-stage>canvas{width:100%!important;height:100%!important} #stage>.caption,#stage>.view-actions,#stage>#bar,#stage>#hit-label,#preview-message,#poster{visibility:hidden!important}';
  function setup() {if(!document.head)return;document.head.append(css);obs.disconnect();}
  const obs=new MutationObserver(setup);obs.observe(document,{subtree:true,childList:true});setup();
})();
"""


def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def inventories():
    archive = read(PUBLIC / "unity-index.json")
    return {
        "unity": archive["scenes"] + archive["programs"],
        "urp": read(ROOT / "website/urp/source-index.json")["items"],
        "skills": [
            {"id": p.parent.name}
            for p in sorted((ROOT / "skills").glob("*/prompts"))
            if (p.parent / "package.json").exists()
        ],
    }


def local_cases(archive, local_assets):
    # Public preprocessing strips restricted models and textures and can change
    # a node's material/geometry bindings. Reference images do not affect a card.
    fields = (
        "nodes",
        "materials",
        "textures",
        "meshAssets",
        "environment",
        "lighting",
        "camera",
    )
    modified = set()
    for row in archive:
        if row["kind"] != "scene":
            continue
        file = "scenes/" + row["id"] + ".json"
        public = read(PUBLIC / "unity-assets" / file)
        original = read(local_assets / file)
        if any(public.get(key) != original.get(key) for key in fields):
            modified.add(row["id"])
    return modified | {
        r["id"]
        for r in archive
        if r["kind"] == "shader" and r["scenes"] and r["scenes"][0] in modified
    }


def digest(file):
    return hashlib.sha256(file.read_bytes()).hexdigest()


def ink_inputs(checkout):
    files = [
        checkout / "website" / name
        for name in ("demo.ts", "scene.ts", "ink-camera.ts", "ink-sword.ts")
    ]
    files.extend(
        p for p in (checkout / "skills/ink-slash/src").rglob("*") if p.is_file()
    )
    return {p.relative_to(checkout).as_posix(): digest(p) for p in files if p.is_file()}


def public_revision(directory, archive):
    files = sorted(row["id"] for row in archive)
    sha = hashlib.sha256()
    for key in files:
        path = directory / "unity" / (key + ".webp")
        if not path.is_file():
            return None
        sha.update(key.encode("ascii"))
        sha.update(path.read_bytes())
    return sha.hexdigest()


def default_url(base, source, key):
    if source == "skills":
        return base + key + "/?lang=en"
    return (
        base
        + "effects/?"
        + urlencode({"case": key, "collection": source, "lang": "en"})
    )


async def gallery_cards(context, base):
    page = await context.new_page()
    try:
        await page.goto(base + "?shown=3000&lang=en", wait_until="domcontentloaded")
        await page.locator('#results[aria-busy="false"]').wait_for(state="attached")
        cards = await page.locator(".effect-card[data-case-id]").evaluate_all("""cards =>
          cards.map(card => ({collection:card.dataset.collection, id:card.dataset.caseId,
            href:card.querySelector(".effect-open").href, image:card.querySelector("img").src}))""")
        return {(card["collection"], card["id"]): card for card in cards}
    finally:
        await page.close()


async def open_preview(page, base, source, key, href=None):
    await page.goto(
        href or default_url(base, source, key),
        wait_until="domcontentloaded",
        timeout=75000,
    )
    await page.wait_for_function(
        """key => {
      window.galleryStep(0);
      if(key==='ink-slash') return document.querySelector('#fields input') && document.querySelector('#play')?.onclick;
      return document.querySelector('#stage[data-ready=true] canvas,#stage[data-failed=true],#preview-stage[data-ready=true] canvas,#preview-stage[data-ready=false]');
    }""",
        arg=key,
        timeout=70000,
        polling=60,
    )
    if key == "ink-slash":
        stage = "#stage"
    elif source == "unity":
        stage = "#stage[data-ready=true]"
    else:
        stage = "#preview-stage[data-ready=true]"
    if not await page.locator(stage + " canvas").count():
        raise RuntimeError("Interactive preview unavailable for " + key)
    await page.evaluate(
        "async()=>{await galleryComposited();galleryStep(0);await galleryComposited()}"
    )
    return stage


async def frame(page, cdp, selector, layered, dt=0):
    data = await page.evaluate(
        """([selector,layered,dt]) => {
       galleryStep(dt);
       if(layered) return null;
       return document.querySelector(selector+' canvas').toDataURL('image/png').split(',')[1];
    }""",
        [selector, layered, dt],
    )
    if layered:
        await page.evaluate("galleryComposited()")
        rect = await page.locator(selector).bounding_box()
        data = (
            await cdp.send(
                "Page.captureScreenshot",
                {
                    "format": "png",
                    "clip": {
                        "x": rect["x"],
                        "y": rect["y"],
                        "width": WIDTH,
                        "height": HEIGHT,
                        "scale": 1,
                    },
                },
            )
        )["data"]
    image = Image.open(io.BytesIO(base64.b64decode(data))).convert("RGB")
    if image.size != (WIDTH, HEIGHT):
        image = image.resize((WIDTH, HEIGHT), Image.Resampling.LANCZOS)
    return image


def publish_capture(part, path):
    # On Windows a concurrent thumbnail reader can briefly hold the previous frame open.
    for delay in (0.05, 0.15, 0.4, 0.8):
        try:
            os.replace(part, path)
            return
        except PermissionError:
            time.sleep(delay)
    os.replace(part, path)


def output_file(path, image):
    part = path.with_suffix(".partial.webp")
    image.save(part, format="WEBP", quality=86, method=4)
    # Preserve high-frequency UV/normal diagnostics when lossy WebP subsamples chroma.
    with Image.open(part) as encoded:
        error = (
            sum(
                ImageStat.Stat(
                    ImageChops.difference(image, encoded.convert("RGB"))
                ).mean
            )
            / 3
        )
    if error > 2.5:
        image.save(part, format="WEBP", lossless=True, method=4)
    publish_capture(part, path)


async def clip(page, cdp, selector, layered, first, path):
    temp = path.with_suffix(".partial.mp4")
    encoder = await asyncio.create_subprocess_exec(
        "ffmpeg",
        "-nostdin",
        "-loglevel",
        "error",
        "-y",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgb24",
        "-s",
        f"{WIDTH}x{HEIGHT}",
        "-r",
        str(FPS),
        "-i",
        "pipe:0",
        "-an",
        "-c:v",
        "libx264",
        "-threads",
        "2",
        "-preset",
        "veryfast",
        "-crf",
        "23",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        str(temp),
        stdin=asyncio.subprocess.PIPE,
    )
    try:
        for index in range(FPS * CLIP_SECONDS):
            image = (
                first
                if index == 0
                else await frame(page, cdp, selector, layered, 1 / FPS)
            )
            encoder.stdin.write(image.tobytes())
            await encoder.stdin.drain()
        encoder.stdin.close()
        if await encoder.wait():
            raise RuntimeError("FFmpeg failed")
        publish_capture(temp, path)
    finally:
        if encoder.returncode is None:
            encoder.kill()
            await encoder.wait()
        temp.unlink(missing_ok=True)


async def run(args):
    base = args.site.rstrip("/") + "/"
    inventories_by_source = inventories()
    private = args.local_assets.resolve() if args.local_assets else None
    local_ink = args.local_ink.resolve() if args.local_ink else None
    output = args.output.resolve() if args.output else PUBLIC / "effect-covers"
    if private or local_ink:
        if args.output:
            raise ValueError("Local frame location is attached to its own asset pack")
        output = (
            private / "gallery-covers"
            if private
            else local_ink / "Temp/gallery-card-media"
        )
        if output.resolve().is_relative_to(PUBLIC):
            raise ValueError("Local previews must remain outside website/public")
    required = (
        local_cases(inventories_by_source["unity"], private) if private else set()
    )
    provenance = None
    fresh_pack = False
    if private:
        provenance = {
            "version": 2,
            "preview": read(PUBLIC / "effect-covers/revision.json")["unity"],
            "inventory": digest(PUBLIC / "unity-index.json"),
            "export": digest(private / "export-report.json"),
        }
        marker = output / "pack.json"
        if marker.is_file():
            previous = read(marker)
            fresh_pack = (
                all(previous.get(k) == v for k, v in provenance.items())
                and set(previous["cases"]) == required
            )
        if not fresh_pack and not args.verify:
            # Do not certify images left from another export or public preview revision.
            args.resume = False
    sources = (
        ["unity"]
        if private
        else ["skills"]
        if local_ink
        else [args.collection]
        if args.collection
        else list(inventories_by_source)
    )
    queue = asyncio.Queue()
    hidden = (
        set(read(ROOT / "website/content/gallery-curation.json")["hidden"])
        if args.verify or urlparse(base).hostname not in {"localhost", "127.0.0.1", "::1"}
        else set()
    )
    for source in sources:
        (output / source).mkdir(parents=True, exist_ok=True)
        for row in inventories_by_source[source]:
            key = row["id"]
            name = row.get("name") or Path(row.get("sourcePath", key)).stem
            if source + ":" + key in hidden:
                continue
            if private and key not in required or local_ink and key != "ink-slash":
                continue
            if args.ids and key not in args.ids and name not in args.ids:
                continue
            file = output / source / (key + ".webp")
            if (
                args.resume
                and file.exists()
                and (source != "skills" or file.with_suffix(".mp4").exists())
            ):
                continue
            queue.put_nowait((source, key, name, file))
    total = queue.qsize()
    args.log.parent.mkdir(parents=True, exist_ok=True)
    failures = 0
    completed = 0
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(
            args=[
                "--enable-webgl",
                "--enable-unsafe-swiftshader",
                "--disable-background-timer-throttling",
                "--disable-renderer-backgrounding",
            ]
        )
        initial = await browser.new_context()
        response = await initial.request.get(base + "gallery-profile.json")
        profile = await response.json() if response.ok and not local_ink else {}
        if not local_ink:
            # Check the actual scene too. This model is omitted by the public
            # asset exporter. A stale middleware must not publish local captures.
            probe = "scenes/b0c777880bfef7648945b2a35b7d7f4e.json"
            scene = await initial.request.get(base + "unity-assets/" + probe)
            expected = read((private or PUBLIC / "unity-assets") / probe)
            if not scene.ok or await scene.json() != expected:
                raise RuntimeError(
                    "The served Dissolve scene does not match the selected asset edition"
                )
        cards = await gallery_cards(initial, base) if args.verify else {}
        await initial.close()
        if private and profile.get("unity") != "local":
            raise RuntimeError(
                "Local covers require the capture-local server and an installed full export"
            )
        if (
            not private
            and not local_ink
            and profile != {"unity": "public", "ink": "public"}
        ):
            raise RuntimeError(
                "Public capture requires the public preview profile; select UNITY_ASSET_PROFILE=public"
            )
        with args.log.open("w", encoding="utf8") as log:

            async def worker():
                nonlocal failures, completed
                ctx = await browser.new_context(
                    viewport={"width": 1152, "height": 710}, device_scale_factor=1
                )
                await ctx.add_init_script(INIT)
                if not args.verify:
                    await ctx.add_init_script("window.__recordOriginalGalleryItem = true;")
                while not queue.empty():
                    source, key, name, path = queue.get_nowait()
                    row = {"collection": source, "id": key, "name": name}
                    errors = []
                    for attempt in range(2):
                        page = await ctx.new_page()
                        try:
                            errors.clear()
                            page.on(
                                "pageerror",
                                lambda err, messages=errors: messages.append(
                                    str(err)[:500]
                                ),
                            )

                            def console(msg, messages=errors):
                                if msg.type == "error" and (
                                    "Shader Error" in msg.text
                                    or "VALIDATE_STATUS" in msg.text
                                ):
                                    messages.append(msg.text[:500])

                            page.on("console", console)
                            card = cards[(source, key)] if args.verify else None
                            stage = await open_preview(
                                page, base, source, key, card["href"] if card else None
                            )
                            layered = await page.locator(stage).evaluate(
                                """s=>s.querySelectorAll('canvas').length>1 || Boolean(s.querySelector('#demo-layer > *'))"""
                            )
                            cdp = await ctx.new_cdp_session(page)
                            image = await frame(page, cdp, stage, layered)
                            contrast = max(ImageStat.Stat(image).stddev)
                            row["contrast"] = round(contrast, 2)
                            if contrast < 0.5:
                                raise RuntimeError("Blank default canvas")
                            if errors:
                                raise RuntimeError(errors[0])
                            if args.verify:
                                still = await ctx.request.get(card["image"])
                                if not still.ok:
                                    raise RuntimeError(
                                        "Gallery thumbnail returned HTTP "
                                        + str(still.status)
                                    )
                                content = await still.body()
                                if (
                                    hashlib.sha256(content).digest()
                                    != hashlib.sha256(path.read_bytes()).digest()
                                ):
                                    raise RuntimeError(
                                        "The gallery served a different cover than the selected asset edition"
                                    )
                                old = (
                                    Image.open(io.BytesIO(content))
                                    .convert("RGB")
                                    .resize(image.size)
                                )
                                mae = (
                                    sum(
                                        ImageStat.Stat(
                                            ImageChops.difference(image, old)
                                        ).mean
                                    )
                                    / 3
                                )
                                row["mae"] = round(mae, 3)
                                if mae > args.tolerance:
                                    raise RuntimeError(
                                        f"Cover/first-frame MAE {mae:.2f} exceeds {args.tolerance}"
                                    )
                            else:
                                if source == "skills":
                                    await clip(
                                        page,
                                        cdp,
                                        stage,
                                        layered,
                                        image,
                                        path.with_suffix(".mp4"),
                                    )
                                output_file(path, image)
                            break
                        except (
                            BrowserError,
                            OSError,
                            ValueError,
                            KeyError,
                            RuntimeError,
                        ) as e:
                            errors.append(str(e)[:700])
                        finally:
                            await page.close()
                    row["errors"] = list(dict.fromkeys(errors))
                    if errors:
                        failures += 1
                    completed += 1
                    log.write(json.dumps(row, ensure_ascii=False) + "\n")
                    log.flush()
                    if errors or completed % 30 == 0:
                        print(
                            f"{completed}/{total} {name}: {row['errors']}", flush=True
                        )
                await ctx.close()

            await asyncio.gather(*(worker() for _ in range(max(1, args.jobs))))
        await browser.close()
    if not failures and not args.verify:
        if not private and not local_ink and "unity" in sources:
            revision = public_revision(output, inventories_by_source["unity"])
            if revision:
                (output / "revision.json").write_text(
                    json.dumps({"unity": revision}) + "\n", encoding="utf8"
                )
        if (
            private
            and (total == len(required) or fresh_pack)
            and all((output / "unity" / (key + ".webp")).exists() for key in required)
        ):
            pack = {**provenance, "cases": sorted(required)}
            marker = output / "pack.tmp"
            marker.write_text(json.dumps(pack), encoding="utf8")
            marker.replace(output / "pack.json")
        if local_ink:
            (output / "ink.json").write_text(
                json.dumps({"inputs": ink_inputs(local_ink)}),
                encoding="utf8",
            )
    print(f"{total - failures}/{total} passed. {output}", flush=True)
    return not failures


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site")
    parser.add_argument("--collection", choices=["unity", "urp", "skills"])
    parser.add_argument("--jobs", type=int, default=3)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--log", type=Path, default=ROOT / "Temp/effect-covers.jsonl")
    profiles = parser.add_mutually_exclusive_group()
    profiles.add_argument("--local-assets", type=Path)
    profiles.add_argument(
        "--local-ink",
        type=Path,
        metavar="CHECKOUT",
        help="Capture a local checkout’s custom ink demo into its ignored Temp directory",
    )
    parser.add_argument("--resume", action="store_true")
    parser.add_argument(
        "--verify",
        action="store_true",
        help="Compare live startup pixels against the existing covers",
    )
    parser.add_argument(
        "--tolerance",
        type=float,
        default=4.0,
        help="Mean absolute RGB difference, on a 0–255 scale",
    )
    parser.add_argument("--ids", nargs="+")
    raise SystemExit(0 if asyncio.run(run(parser.parse_args())) else 1)
