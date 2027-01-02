"""Capture the live gallery at its normal entry point and first frame.

Start a production preview, then:
    python tools/capture-effect-covers.py http://localhost:4895/GameDev-AI/ --jobs 4

To render full-resolution detail posters without touching card thumbnails or clips:
    python tools/capture-effect-covers.py http://localhost:4895/GameDev-AI/ --posters
Add --aspect wide or --aspect mobile to render matching responsive variants.
An explicit --output directory is always the parent of the collection folders.

For original locally installed Unity assets start a preview with
UNITY_ASSET_PROFILE=capture-local and pass --local-assets Temp/unity-assets.
Private frames are written under that export, never into website/public.
Requires Playwright Chromium, Pillow, and FFmpeg for the short gallery previews.
"""

import argparse
import asyncio
import base64
import hashlib
import io
import json
import math
import os
import time
from pathlib import Path
from urllib.parse import urlencode, urlparse, urlsplit, urlunsplit, parse_qsl

from PIL import Image, ImageChops, ImageDraw, ImageStat
from playwright.async_api import Error as BrowserError
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "website/public"
WIDTH, HEIGHT, FPS, CLIP_SECONDS = 640, 360, 18, 3
POSTER_SIZES = {"standard": (1920, 1080), "wide": (2560, 1080), "mobile": (720, 1280)}
HBAO_SCENE = "63196961dad9e694f855ee7003ae6361"
STARFIELD_RIFT = "e4f2160a60338774299b65736d5bba57"
CLIP_DURATIONS = {
    # Finish one shield overload, dive, cut or orbit before returning to the poster.
    "rose-aegis": 5.8,
    "water-strike": 4.2,
    "tide-cut": 4.2,
    "thunder-flash": 4.8,
    "rising-flame": 5.5,
    "rose-shafts": 8,
    "molten-cleave": 4.6,
    "prism-shockwave": 10.4,
    "ink-slash": 5.44,  # 5.2 s sword form and the pause before auto replay.
    "vfx-dark-lightning": 4.85,
    "leaf-cyclone": math.tau / 1.56,
    "mesh-particles": math.tau / 1.65,
    "panini-projection": math.tau / .72,
    # Keep the sun at its opening position when the slider sweep ends.
    "lens-flare": math.tau / 1.36,
    # Complete one flight of the drone and one glass cycle.
    "089f22048a59319468060344aa53150b": math.tau / 2.63,
    "b84b1ee368ffe4a80aa810cfab286a4c": math.tau / 1.88,
    # Five leaves in each direction, including the pause on each spread.
    "96cfca822e4577745a1ceebb865c22d5": 2 * 5 * (1.9 + .95),
    # Full depth scan cycle, starting partway through the sweep.
    "d0d8a7a7a7f3f2349a187574cd2e8d1a": 3.5,
    "c0e4799647bee2e488326115bac8634e": 3.5,
    # One complete Quinn Idle cycle; clip() samples [0, duration),
    # excluding the duplicate end pose so the last frame returns to the first.
    "9457c91a0a778504481140a5f7f51081": 4.333333492279053,
}

# Canvas-space input at the capture resolution, keyed by stable gallery ID.
POOL_TAPS = {
    "c0a98ebe50e106b4b80c9f737e91af2d": {1: (323, 99), 9: (383, 157), 19: (271, 159), 30: (217, 126), 39: (367, 193)},
    "bff6d3012e734504aaed5ab8fa0ab0e3": {1: (409, 127), 10: (310, 171), 19: (303, 76), 30: (212, 132), 39: (385, 179)},
}
POOL_TAPS["0ecf53bc3ace8d843a1be8af31c67dc4"] = POOL_TAPS["c0a98ebe50e106b4b80c9f737e91af2d"]
CLIP_DURATIONS.update(dict.fromkeys(POOL_TAPS, 4.0))
# Slow or static single-image examples benefit from a real inspector sweep.
CONTROLS = {
    "lens-flare": ("control-position", .76),
    "color-curves": ("control-midtones", .24),
    "f8049aaae5cb2cd48b64b2043aa81ba0": ("parameter-slider-2", 0),  # saturation
    "d40bd50215d9aad49a7b9084c13822f2": ("parameter-slider-1", 0),  # edge composite
    "57109401e33af2442986aa3ab1571d12": ("parameter-slider-1", 0),  # edges only
    "67458b8e697f54641b2489065bfb3590": ("parameter-slider-1", 2),  # sampling
    "b824e35efbcc45449ae6b1ca3ac6aa63": ("parameter-slider-2", .45),  # SDF
    "a022afed91848f347bc4bf4d780893cb": ("parameter-slider-6", .11),  # ring width
}
# Normalized start/end positions for live canvas gestures.
SUBJECT_DRAGS = {
    "sdf-particle-collision": (.42, .55, .588, .395),
    "vignette": (.27, .53, .73, .51),
    "b84b1ee368ffe4a80aa810cfab286a4c": (.365, .52, .635, .61),
    "04fafc34a6ef2864ca8074304488a2e8": (.43, .62, .584, .49),
    "ca8d7daa819355446b5616bca36cf6fe": (.442, .54, .59, .47),
}
# Two passes on the paint tools show placement and erasing. The snow
# simulation needs individual contacts along a stroke to keep displacing.
SURFACE_TOOLS = {
    "dc76b4f66844baf45a033ed41991b96f": ("place", 1.55, 1.2),
    "72710755992a814439295f6f8fe368f9": ("uv", .067, .082),
    "eb0844db0d1160946b992cc6752c2e7c": ("world", .38, .48),
    "2b65297267ba26a448944eb2fbb0ff1d": ("cursor", .18, .225),
    "626f74928aede7549953dc6119b9aefa": ("snow", .162, None),
    "ef04404bdd2aab140894ea1bed81d2d6": ("snow", -.162, None),
}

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
_LAYOUT = CLOCK_SETUP + """
  const css = document.createElement('style');
  css.textContent='.gd-header{visibility:hidden!important}#stage,#preview-stage{position:fixed!important;inset:0 auto auto 0!important;z-index:2147483600!important;width:WIDTHpx!important;height:HEIGHTpx!important;min-height:0!important;min-width:0!important;max-height:none!important;max-width:none!important;aspect-ratio:auto!important;box-sizing:border-box!important;margin:0!important;padding:0!important;border:0!important;border-radius:0!important;transform:none!important}#stage:has(.ink-preview-panel){display:block!important}#stage .ink-preview-panel{width:100%!important;margin:0!important;padding:0!important;border:0!important} #stage .viewport:has(canvas){width:WIDTHpx!important;height:HEIGHTpx!important;max-width:none!important;max-height:none!important;min-height:0!important;aspect-ratio:auto!important}#stage .controls,#stage .ink-inspector{display:none!important}#stage>canvas,#stage .viewport>canvas,#preview-stage>canvas{width:100%!important;height:100%!important} #stage>.caption,#stage>.view-actions,#stage>#bar,#stage>#hit-label,#preview-message,#poster{visibility:hidden!important}';
  function setup() {if(!document.head)return;document.head.append(css);obs.disconnect();}
  const obs=new MutationObserver(setup);obs.observe(document,{subtree:true,childList:true});setup();
})();
"""


def capture_layout(width, height):
    return _LAYOUT.replace("WIDTHpx", f"{width}px").replace("HEIGHTpx", f"{height}px")


INIT = capture_layout(WIDTH, HEIGHT)


def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def inventories():
    archive = read(PUBLIC / "unity-index.json")
    removed = set(read(ROOT / "website/content/gallery-removals.json")["removed"])
    collections = {
        "unity": archive["scenes"] + archive["programs"],
        "urp": read(ROOT / "website/urp/source-index.json")["items"],
        "skills": [
            {"id": slug}
            for slug in sorted({"ink-slash"} | {p.parent.name for p in (ROOT / "skills").glob("*/entry.json")})
        ],
    }
    return {
        collection: [row for row in rows if collection + ":" + row["id"] not in removed]
        for collection, rows in collections.items()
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
        for name in ("demo.ts", "scene.ts", "ink-sword.ts")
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
        # Submissions supply their own optional covers and have no capture stage.
        cards = await page.locator('.effect-card[data-case-id]:not([data-collection="community"])').evaluate_all("""cards =>
          cards.map(card => ({collection:card.dataset.collection, id:card.dataset.caseId,
            href:card.querySelector(".effect-open").href, image:card.querySelector("img").src}))""")
        return {(card["collection"], card["id"]): card for card in cards}
    finally:
        await page.close()


async def open_preview(page, base, source, key, href=None):
    # Capture the effect itself unless the caller explicitly tests comparison.
    target = urlsplit(href or default_url(base, source, key))
    query = parse_qsl(target.query, keep_blank_values=True)
    if source == "skills" and key in ("water-strike", "tide-cut"):
        query.append(("time", "3"))
    if source == "skills" and key == "thunder-flash":
        query.append(("time", str(62 / 30)))
    if source == "skills" and key == "rising-flame":
        query.append(("time", "2.1"))
    if source == "skills" and key == "rainbow-black-hole":
        # The sequence opens on an empty studio before the first rift.
        query.append(("time", "3.5"))
    if source == "urp" and key == STARFIELD_RIFT:
        query.append(("time", "1.8"))
    if not any(k == "compare" for k, _ in query):
        query.append(("compare", "0"))
    await page.goto(
        urlunsplit(target._replace(query=urlencode(query))),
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
    # All viewers must finish restoring the same defaults as a normal visit.
    # Refuse to publish a cover rendered with a failed or stale environment.
    await page.wait_for_function("""()=>{
      window.galleryStep(0);
      return document.documentElement.dataset.previewReady === 'true';
    }""", timeout=70000, polling=60)
    if key == "ink-slash":
        # Sample the impact, then resume from the same pose for the hover loop.
        await page.evaluate("""()=>{
            const timeline = document.querySelector('#timeline');
            timeline.valueAsNumber = 2.14;
            timeline.dispatchEvent(new Event('input'));
            document.querySelector('#pause').click();
        }""")
        stage = "#stage"
    elif source == "unity":
        stage = "#stage[data-ready=true]"
    else:
        stage = "#preview-stage[data-ready=true]"
    if not await page.locator(stage + " canvas").count():
        raise RuntimeError("Interactive preview unavailable for " + key)
    await page.wait_for_function("""s=>{
      const c=document.querySelector(s+' canvas');
      return !!c && c.dataset.environmentState!=='loading' && c.dataset.skyboxState!=='loading';
    }""", arg=stage, timeout=70000)
    state=await page.locator(stage+" canvas").first.evaluate("""c=>({
      status:c.dataset.environmentState, requested:c.dataset.environmentRequested,
      active:c.dataset.environmentActive, sky:c.dataset.skyboxState
    })""")
    if state.get("status")=="error" or state.get("sky")=="error" or (state.get("requested") and state.get("active")!=state["requested"]):
        raise RuntimeError("Cannot capture a fallback environment: "+str(state))
    await page.evaluate(
        "async()=>{await galleryComposited();galleryStep(0);await galleryComposited()}"
    )
    return stage


async def frame(page, cdp, selector, layered, dt=0, size=(WIDTH, HEIGHT), *, native=False):
    data = await page.evaluate(
        """([selector,layered,dt,native,width,height]) => {
       galleryStep(dt);
       const stages = document.querySelectorAll(selector+' canvas');
       if(native && !Array.from(stages).some(c=>c.width===width && c.height===height))
         throw Error("Expected a native "+width+"×"+height+" render canvas");
       if(layered) return null;
       return stages[0].toDataURL(dt ? 'image/jpeg' : 'image/png', native ? 1 : .96).split(',')[1];
    }""",
        [selector, layered, dt, native, *size],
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
                        "width": size[0],
                        "height": size[1],
                        "scale": 1,
                    },
                },
            )
        )["data"]
    image = Image.open(io.BytesIO(base64.b64decode(data))).convert("RGB")
    if image.size != size:
        if native or size != (WIDTH, HEIGHT):
            raise RuntimeError(f"Expected native {size} capture, got {image.size}")
        image = image.resize(size, Image.Resampling.LANCZOS)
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


def save_poster(path, image):
    # Keep the initial render sharp, compress noisy scenes more aggressively.
    part = path.with_suffix(".partial.webp")
    for quality in (84, 74, 62, 52):
        image.save(part, format="WEBP", quality=quality, method=4)
        if part.stat().st_size <= 180 * 1024:
            break
    publish_capture(part, path)
    return path.stat().st_size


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


async def surface_stroke(page, tool, coords, index, count):
    kind, size, reverse_size = tool
    if kind == "snow":
        if 2 <= index <= count - 5:
            for step in (0, 1):
                t = (index - 2 + step) / (count - 6)
                point = coords(.13 + .74 * t, .578 + size * math.sin(math.tau * t))
                await page.mouse.move(*point, steps=3 if step else 1)
                if not step:
                    await page.mouse.down()
            await page.mouse.up()
        return

    for reverse, (start, end) in enumerate(((2, 24), (29, 50))):
        if index == end + 1:
            await page.mouse.up()
        if not start <= index <= end:
            continue
        if index == start:
            erase = (kind == "place") != bool(reverse)
            await page.evaluate("""([radius, erase]) => {
              document.querySelectorAll('.edit-bar button')[erase ? 2 : 1].click();
              const field = document.querySelector('#brush-radius');
              field.value = String(radius);
              field.dispatchEvent(new Event('input', {bubbles:true}));
            }""", [reverse_size if reverse else size, erase])
        t = ((end - index) if reverse else (index - start)) / (end - start)
        if kind == "place":
            point = coords(.29 + .5*t, .64 - .068*math.sin(math.tau*t))
        elif kind == "uv":
            point = coords(.26 + .5*t, .345 + .293*t)
        else:
            point = coords(.315 + .535*t, .407 + .183*t)
        await page.mouse.move(*point)
        if index == start:
            await page.mouse.down()


async def clip(page, cdp, selector, layered, first, path, compare_occlusion=False, duration=CLIP_SECONDS,
               *, demonstration="auto", video_args=None):
    temp = path.with_suffix(".partial.mp4")
    if video_args is None:
        video_args = ["-c:v", "libx264", "-threads", "2", "-preset", "veryfast", "-crf", "23",
                      "-pix_fmt", "yuv420p", "-movflags", "+faststart"]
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
        *video_args,
        str(temp),
        stdin=asyncio.subprocess.PIPE,
    )
    try:
        # Sample the ordinary animation first. Stationary studies use their
        # comparison slider or a short reversible camera orbit.
        frame_count = max(1, round(FPS * duration))
        rift = path.stem == STARFIELD_RIFT
        probe = round(FPS * 1.25) if rift else FPS // 3
        if rift:
            # Keep the open pose for posters. Replay the cut before orbiting.
            await page.locator('button[data-action-icon="replay"]').evaluate("button => button.click()")
            first = await frame(page, cdp, selector, layered, 1 / FPS)
        tool = SURFACE_TOOLS.get(path.stem)
        taps = POOL_TAPS.get(path.stem, {})
        stroke = SUBJECT_DRAGS.get(path.stem) if demonstration in ("auto", "interaction") and frame_count > probe + 1 else None
        motion = tool[0] if tool else "water" if taps else "play"
        if stroke:
            motion = "subject"
        if await page.locator(".meadow-roam").count():
            motion = "walk-run"
        control = CONTROLS.get(path.stem)
        if demonstration == "interaction" and not (tool or taps or stroke or motion == "walk-run"):
            raise ValueError("未找到该场景的交互控件，请检查预览。")
        if demonstration in ("orbit", "parameter"):
            tool, taps, motion = None, {}, "play"
            if demonstration == "orbit":
                control = None
            elif not control:
                control = await page.evaluate("""() => {
                  const input = [...document.querySelectorAll(
                    'input[type=range][data-key],input[type=range][id^=parameter-slider-],#fields input[type=range],.controls input[type=range],input[type=range]#foil'
                  )].find(i => i.id && !i.disabled && !i.closest('.control-row[hidden]') &&
                    !/timeline|playback|timeScale|camera|rotationSpeed/i.test(i.id) && Number(i.max) > Number(i.min));
                  if (!input) return null;
                  const min = Number(input.min), span = Number(input.max) - min;
                  return [input.id, min + span * (Number(input.value) < min + span / 2 ? .85 : .15)];
                }""")
                if not control:
                    raise ValueError("未找到可调节的效果参数，请选择自动演示。")
        if control:
            slider = page.locator("#" + control[0])
            start = float(await slider.input_value())
        bypass = page.locator("#control-enabled, #control-active").first
        bounds = await page.locator(selector + " canvas").first.bounding_box()

        def coords(x, y):
            return bounds["x"] + x * bounds["width"], bounds["y"] + y * bounds["height"]

        baseline = first.resize((96, 54))
        peak = 0
        for index in range(frame_count):
            if tool:
                await surface_stroke(page, tool, coords, index, frame_count)
            if index in taps:
                x, y = taps[index]
                await page.mouse.click(*coords(x / WIDTH, y / HEIGHT))
            if compare_occlusion and index in (FPS, 2 * FPS):
                view = "occlusion" if index == FPS else "composite"
                await page.locator("#control-view").select_option(view, force=True)
            if stroke:
                # Keep the normal opening still. Release in time for the
                # pane to settle or the energy pulse to finish spreading.
                end = max(probe + 1, frame_count - FPS)
                if probe <= index <= end:
                    t = (index - probe) / (end - probe)
                    k = .5 - .5 * math.cos(math.pi * t)
                    x, y, u, v = stroke
                    await page.mouse.move(*coords(x + (u - x) * k, y + (v - y) * k - .075 * math.sin(math.pi * t)))
                    if index == probe:
                        await page.mouse.down()
                    elif index == end:
                        await page.mouse.up()
            elif motion == "walk-run":
                # Drive the same controls as the live scene. Keep the first
                # frame untouched, then leave time for the wake to settle.
                if index == probe:
                    await page.keyboard.down("w")
                elif index == FPS:
                    await page.keyboard.down("Shift")
                elif index == frame_count - probe:
                    await page.keyboard.up("w")
                    await page.keyboard.up("Shift")
            elif index == probe and not (compare_occlusion or taps or tool):
                if control:
                    motion = "inspector"
                elif demonstration == "orbit" or rift or path.stem in ("parallax-foil", "79d5895c217959d43afbd2f5731fa137"):
                    motion = "drag"
                elif peak < .45:
                    if await page.locator("#compare-original").count():
                        motion = "compare"
                        await page.evaluate("document.querySelector('#compare-original').click()")
                    elif await bypass.count() and await bypass.is_checked():
                        motion = "bypass"
                    else:
                        motion = "drag"
                if motion == "drag":
                    await page.mouse.move(*coords(.40, .48))
                    await page.mouse.down()

            phase = max(0, index - probe) / (frame_count - 1 - probe)
            progress = math.sin(math.pi * phase) ** 2
            if motion == "inspector":
                await slider.evaluate("""(input, value) => {
                  input.value = value;
                  input.dispatchEvent(new Event('input', {bubbles:true}));
                }""", start + (control[1] - start) * progress)
            elif motion == "compare":
                split = round(96 * progress)
                await page.evaluate("""position => {
                    const handle = document.querySelector('.image-comparison-handle');
                    const delta = position - Number(handle.getAttribute('aria-valuenow'));
                    const key = delta > 0 ? 'ArrowRight' : 'ArrowLeft';
                    for (let i = 0; i < Math.abs(delta); ++i)
                      handle.dispatchEvent(new KeyboardEvent('keydown', {key, bubbles:true}));
                }""", split)
            elif motion == "bypass" and index in (FPS, 2 * FPS):
                await bypass.evaluate("input => input.click()")
            elif motion == "drag":
                # The print starts at -17 degrees. Drag left across the frontal highlight.
                distance = -.22 if path.stem == "parallax-foil" else .052 if rift else .13
                await page.mouse.move(*coords(.40 + distance * progress, .48 + .018 * progress))
            image = first if not index else await frame(page, cdp, selector, layered, duration / frame_count)
            if index and (index < probe or index % 5 == 0):
                diff = ImageChops.difference(baseline, image.resize(baseline.size))
                peak = max(peak, sum(ImageStat.Stat(diff).mean) / 3)
            if motion == "compare" and split and not layered:
                # Canvas captures exclude the DOM comparison handle.
                x = round(WIDTH * split / 100)
                draw = ImageDraw.Draw(image, "RGBA")
                draw.line((x, 0, x, HEIGHT), fill=(0, 0, 0, 100), width=4)
                draw.line((x, 0, x, HEIGHT), fill=(255, 255, 255, 225), width=2)
            encoder.stdin.write(image.tobytes())
            await encoder.stdin.drain()
        if motion == "drag":
            await page.mouse.up()
        encoder.stdin.close()
        if await encoder.wait():
            raise RuntimeError("FFmpeg failed")
        publish_capture(temp, path)
        return {"type": motion, "peak_mae": round(peak, 3)}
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
    posters = getattr(args, "posters", False)
    if posters and (private or local_ink or args.verify):
        raise ValueError("--posters captures public stills only")
    aspect = getattr(args, "aspect", "standard")
    if not posters and aspect != "standard":
        raise ValueError("--aspect requires --posters")
    size = POSTER_SIZES[aspect] if posters else (WIDTH, HEIGHT)
    viewport = size if aspect != 'standard' else (size[0] + 512, size[1] + 350)
    destination = PUBLIC / ("effect-posters" if posters else "effect-covers")
    if aspect != "standard":
        destination /= aspect
    output = args.output.resolve() if args.output else destination
    if posters and output == (PUBLIC / "effect-covers").resolve():
        raise ValueError("Choose a separate directory for detail posters")
    if aspect != "standard" and output == (PUBLIC / "effect-posters").resolve():
        raise ValueError("Choose a separate output directory for the responsive variant")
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
                and (posters or file.with_suffix(".mp4").exists())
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
                "--enable-gpu",
                *(["--use-angle=d3d11"] if os.name == "nt" else []),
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
        compositions = read(ROOT / "website/content/gallery-compositions.json")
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
                    viewport={"width": viewport[0], "height": viewport[1]}, device_scale_factor=1
                )
                await ctx.add_init_script(capture_layout(*size))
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
                            card = cards.get((source, key)) if args.verify else None
                            # Legacy comparison pages have their own live URL and cover,
                            # but no longer appear as cards or preset links (visibility.ts).
                            if args.verify and not card and source + ":" + key in compositions:
                                card = {"href": default_url(base, source, key),
                                        "image": base + f"effect-covers/{source}/{key}.webp"}
                            if args.verify and not card:
                                # A merged variant is reached through its representative's
                                # preset strip. Check the actual link and served thumbnail.
                                await open_preview(page, base, source, key)
                                parent = await page.locator("[data-preview-presets] a[href]").evaluate_all(
                                    """links => links.map(a => {
                                        const q = new URL(a.href).searchParams;
                                        return [q.get('collection'), q.get('case')];
                                    })"""
                                )
                                primary = next((cards[tuple(p)] for p in parent if tuple(p) in cards), None)
                                if not primary:
                                    raise RuntimeError("Missing public card or preset owner")
                                await open_preview(page, base, primary["collection"], primary["id"], primary["href"])
                                card = await page.locator("[data-preview-presets] a[href]").evaluate_all(
                                    """(links, [source, key]) => {
                                        const link = links.find(a => {
                                            const q = new URL(a.href).searchParams;
                                            return q.get('collection') === source && q.get('case') === key;
                                        });
                                        return link && {href: link.href, image: link.querySelector('img').src};
                                    }""", [source, key]
                                )
                                if not card:
                                    raise RuntimeError("Missing public preset link")
                            stage = await open_preview(
                                page, base, source, key, card["href"] if card else None
                            )
                            layered = await page.locator(stage).evaluate(
                                """s=>s.querySelectorAll('canvas').length>1 || Boolean(s.querySelector('#demo-layer > *'))"""
                            )
                            cdp = await ctx.new_cdp_session(page)
                            if posters:
                                row["canvas"] = await page.locator(stage + " canvas").first.evaluate(
                                    "c => [c.width, c.height]"
                                )
                                if tuple(row["canvas"]) != size:
                                    raise RuntimeError(f"Incorrect render buffer dimensions {row['canvas']}")
                            image = await frame(page, cdp, stage, layered, size=size)
                            contrast = max(ImageStat.Stat(image).stddev)
                            row["contrast"] = round(contrast, 2)
                            if contrast < 0.5:
                                raise RuntimeError("Blank default canvas")
                            if errors:
                                raise RuntimeError(errors[0])
                            if posters:
                                row["bytes"] = await asyncio.to_thread(save_poster, path, image)
                            elif args.verify:
                                # The grid may serve a lightweight derivative, but the
                                # full-resolution cover remains the rendering oracle.
                                from urllib.parse import urlsplit
                                served_path = urlsplit(card["image"]).path
                                thumbnail = PUBLIC / "effect-thumbnails" / source / (key + ".webp")
                                derivative = f"/effect-thumbnails/{source}/{key}.webp"
                                expected_card = thumbnail if served_path.endswith(derivative) else path
                                still = await ctx.request.get(card["image"])
                                if not still.ok or hashlib.sha256(await still.body()).digest() != hashlib.sha256(expected_card.read_bytes()).digest():
                                    raise RuntimeError("The gallery served a different thumbnail than the selected asset edition")
                                cover_url = base + f"effect-covers/{source}/{key}.webp"
                                original = await ctx.request.get(cover_url)
                                if not original.ok or hashlib.sha256(await original.body()).digest() != hashlib.sha256(path.read_bytes()).digest():
                                    raise RuntimeError("The gallery served a different cover than the selected asset edition")
                                old = Image.open(path).convert("RGB").resize(image.size)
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
                                row["motion"] = await clip(
                                    page,
                                    cdp,
                                    stage,
                                    layered,
                                    image,
                                    path.with_suffix(".mp4"),
                                    compare_occlusion=source == "urp" and key == HBAO_SCENE,
                                    duration=CLIP_DURATIONS.get(key, CLIP_SECONDS),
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
    if not failures and not args.verify and not posters:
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
    if not args.verify and not private and not local_ink and output == destination.resolve():
        from preview_media import refresh
        refresh(ROOT)
    print(f"{total - failures}/{total} passed. {output}", flush=True)
    return not failures


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site")
    parser.add_argument("--collection", choices=["unity", "urp", "skills"])
    parser.add_argument("--jobs", type=int, default=3)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--posters", action="store_true", help="Capture native 1920×1080 public detail posters only")
    parser.add_argument("--aspect", choices=POSTER_SIZES, default="standard", help="Detail poster viewport")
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
