"""Seeded WebGL properties against the running public gallery, with the actual GPU or SwiftShader."""
import argparse
import asyncio
import json
import math
import os
import random
import runpy
from pathlib import Path
from urllib.parse import urlencode

from playwright.async_api import async_playwright

TOOLS = Path(__file__).resolve().parents[2] / "tools"
HDR = runpy.run_path(str(TOOLS / "verify-studio-hdr.py"))
WATER = runpy.run_path(str(TOOLS / "verify-water-input.py"))
CAPTURE = HDR["CAPTURE"]

# Three's devtools event exposes the actual scene and camera used for the draw.
# Measure the revealed brush geometry after applying the vertex shader's spread.
INK_PROBE = """
window.__THREE_DEVTOOLS__ = new EventTarget();
window.__THREE_DEVTOOLS__.addEventListener('observe', ({detail: scene}) => {
  if (!scene.isScene) return;
  const original = scene.onBeforeRender;
  scene.onBeforeRender = function(renderer, current, camera, ...rest) {
    original.call(this, renderer, current, camera, ...rest);
    if (!camera.isPerspectiveCamera || camera.position.y < 0) return;
    let points = 0, extent = 0;
    scene.traverseVisible(mesh => {
      const attr = mesh.geometry?.attributes;
      const u = mesh.material?.uniforms;
      if (!attr?.spread || !u?.head || u.fade.value >= .95) return;
      const p = mesh.position.clone(), spread = p.clone();
      for (let i = 0; i < attr.position.count; i++) {
        const s = attr.uv.getX(i);
        if (s < .03 || s > Math.min(.97, u.head.value - .065)) continue;
        p.fromBufferAttribute(attr.position, i)
         .addScaledVector(spread.fromBufferAttribute(attr.spread, i), u.width.value)
         .applyMatrix4(mesh.matrixWorld).project(camera);
        extent = Math.max(extent, Math.abs(p.x), Math.abs(p.y));
        points++;
      }
    });
    if (points) window.inkBounds = {points, extent, aspect: camera.aspect};
  };
});
"""


async def ink_framing(browser, site, rng):
    params = [(320, 620, math.pi, 3.4, 1.42), (425, 611, 2.2042528331134004, 3.35, 2.08)]
    params.extend((rng.randint(320, 525), rng.randint(580, 780), rng.uniform(1.95, 4.2),
                   rng.randint(20, 68) / 20, rng.choice([1.28, 1.45, 1.98, 2.13, 3.60])) for _ in range(5))
    for width, height, angle, radius, clock in params:
        ctx = await browser.new_context(viewport={"width": width, "height": height})
        try:
            await ctx.add_init_script(CAPTURE["CLOCK"])
            await ctx.add_init_script(INK_PROBE)
            # The embedded viewport follows the available slot, including portrait embeds.
            page = await ctx.new_page()
            url = site + "ink-slash/?" + urlencode(dict(lang="en", t=clock, angle=angle, radius=radius))
            await CAPTURE["open_preview"](page, site, "skills", "ink-slash", url)
            await page.wait_for_function("document.querySelector('#ink-share')?.disabled === false")
            await page.locator("#stage .viewport").evaluate("""(element, size) => {
                element.style.setProperty('width', size[0] + 'px', 'important');
                element.style.setProperty('height', size[1] + 'px', 'important');
                element.style.setProperty('aspect-ratio', 'auto', 'important');
            }""", [min(width - 40, height - 195), height - 160])
            result = await page.evaluate("""async () => {
                window.inkBounds = null;
                for (let i = 0; i < 4; i++) { await galleryComposited(); galleryStep(0); }
                return window.inkBounds;
            }""")
            assert result and result["points"] > 0 and result["aspect"] < 1 and result["extent"] <= 1.0001, (
                "ink cropped or empty", width, height, angle, radius, clock, result)
        finally:
            await ctx.close()
    print(f"ink-framing [dac480c] passed {len(params)} portrait reverse-swing cases", flush=True)


async def hdr_properties(browser, site, rng):
    context = await browser.new_context(viewport={"width": 980, "height": 700})
    try:
        await context.add_init_script(CAPTURE["INIT"])
        await context.add_init_script(path=TOOLS / "studio-hdr-probe.js")
        # Archived source previews can be reached locally even if the public card has a replacement.
        await context.add_init_script("window.__recordOriginalGalleryItem = true")
        cases = list(HDR["CASES"].items())
        rng.shuffle(cases)
        removed = set(json.loads((TOOLS.parent / "website/content/gallery-removals.json").read_text(encoding="utf8"))["removed"])
        aliases = json.loads((TOOLS.parent / "website/content/gallery-duplicates.json").read_text(encoding="utf8"))
        active = [(key, item) for key, item in cases if "unity:"+key not in removed]
        retired = [(key, item) for key, item in cases if "unity:"+key in removed]
        # Permanently retired effects are tested for the public retirement contract,
        # not by waiting forever for a canvas that intentionally cannot mount.
        for key, (name, _) in retired:
            page = await context.new_page()
            try:
                await page.goto(CAPTURE["default_url"](site, "unity", key), wait_until="domcontentloaded")
                target = aliases.get("unity:"+key)
                if target and target not in removed:
                    source, replacement = target.split(":")
                    await page.wait_for_function("""([source,key])=>{
                      const q=new URLSearchParams(location.search);
                      return (q.get("collection")||"unity")===source && q.get("case")===key;
                    }""", arg=[source,replacement])
                    assert replacement in HDR["CASES"], (name, "missing replacement HDR probe")
                    continue
                await page.wait_for_function("new URLSearchParams(location.search).get('unlisted') === '1'")
                assert await page.locator("#stage canvas").count() == 0, name
            finally:
                await page.close()
        for key, (name, limit) in active:
            page = await context.new_page()
            try:
                await CAPTURE["open_preview"](page, site, "unity", key)
                for phase in (0, rng.uniform(.05, .65), rng.uniform(.1, .8)):
                    await page.evaluate("""dt => {
                        const steps = Math.ceil(dt / .05);
                        for(let i = 0; i < steps; i++) galleryStep(dt / steps);
                    }""", phase)
                    await HDR["measure"](page, name, f"{phase:.5f}s", limit)
                if name.startswith("Water_InteractionParticle"):
                    await HDR["verify_water_depth"](page)
                if name == "BoxMask":
                    field = HDR["box_mask_falloff"](page)
                    assert await field.count() == 1, "Expected one BoxMask falloff field"
                    for ratio in (0, rng.random(), 1):
                        await field.evaluate("""(input, ratio) => {
                            input.value = +input.min + ratio * (input.max - input.min);
                            input.dispatchEvent(new Event('input', {bubbles:true}));
                            galleryStep(0); galleryStep(0);
                        }""", ratio)
                        await HDR["measure"](page, name, f"falloff fraction {ratio:.6f}", limit)
            finally:
                await page.close()
    finally:
        await context.close()
    print(f"studio-HDR [e7a6d87] {len(active)} authored scenes stay finite; {len(retired)} retired routes redirect to their replacement or the catalog", flush=True)


async def film_orbit(browser, site, rng):
    # LaserPBR_Reflect historically fed negative log2 inputs when the view direction changed.
    key = "c7eb1fc7de5e35f4c822ff244cb20462"
    context = await browser.new_context(viewport={"width": 960, "height": 650}, has_touch=True)
    try:
        await context.add_init_script(CAPTURE["CLOCK"])
        await context.add_init_script(path=TOOLS / "studio-hdr-probe.js")
        await context.add_init_script("window.__recordOriginalGalleryItem = true")
        await context.add_init_script("""window.__THREE_DEVTOOLS__ = new EventTarget();
        __THREE_DEVTOOLS__.addEventListener("observe", ({detail: scene}) => {
          if (!scene.isScene) return;
          const original = scene.onBeforeRender;
          scene.onBeforeRender = function(renderer, current, camera, ...rest) {
            original.call(this, renderer, current, camera, ...rest);
            if (camera.isPerspectiveCamera && camera.position.y > 0)
              window.filmView = () => camera.getWorldDirection(camera.position.clone()).toArray();
          };
        })""")
        page = await context.new_page()
        stage = await WATER["open_at"](page, site, "unity", key, .3)
        canvas = page.locator(stage + " canvas").first
        bounds = await canvas.bounding_box()
        x, y = bounds["x"] + bounds["width"] / 2, bounds["y"] + bounds["height"] / 2
        # Primary mouse drag rotates only the model. A single touch orbits the
        # camera, which is the view direction this shader regression exercises.
        cdp = await context.new_cdp_session(page)
        for _ in range(6):
            dx = rng.choice([-1, 1]) * rng.uniform(.12, .36) * bounds["width"]
            dy = rng.uniform(-.17, .17) * bounds["height"]
            before = await WATER["read"](page, stage)
            direction = await page.evaluate("filmView()")
            for step in range(7):
                await cdp.send("Input.dispatchTouchEvent", {
                    "type": "touchMove" if step else "touchStart",
                    "touchPoints": [{"x": x + dx * step / 6, "y": y + dy * step / 6}],
                })
            await cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
            # Check before advancing the clock: damping from the previous drag
            # can change the image even when this gesture never reached the canvas.
            assert math.dist(direction, await page.evaluate("filmView()")) > .001, (key, dx, dy, direction)
            await page.evaluate("() => {for(let i=0;i<8;i++) galleryStep(0)}")
            changed = WATER["difference"](before, await WATER["read"](page, stage)).histogram()[255]
            sampled = await page.evaluate("measureStudioHDR()")
            assert changed > 100 and sampled["invalidPixels"] == 0 and sampled["peak"] > .05, (
                key, dx, dy, changed, sampled)
    finally:
        await context.close()
    print("film-orbit [b5166fd] finite HDR at 6 generated viewing angles", flush=True)


async def pool_byte_environment(browser, site, rng):
    key = WATER["SURFACES"]["Unity water contacts"][1]
    context = await browser.new_context(viewport={"width": 900, "height": 620})
    try:
        await context.add_init_script(CAPTURE["CLOCK"])
        await context.add_init_script("""(() => {
            const proto = WebGL2RenderingContext.prototype, get = proto.getExtension;
            proto.getExtension = function(name) {
                if (/^EXT_color_buffer_(half_)?float$/i.test(name)) return null;
                return get.call(this, name);
            };
            window.__THREE_DEVTOOLS__ = new EventTarget();
            window.__THREE_DEVTOOLS__.addEventListener('observe', ({detail: scene}) => {
                if (!scene.isScene) return;
                const after = scene.onAfterRender;
                scene.onAfterRender = function(renderer, ...args) {
                    after.call(this, renderer, ...args);
                    if (this.userData.waterShowcase) window.poolScene = this;
                };
            });
        })()""")
        page = await context.new_page()
        float_warnings = []
        def collect_float_warning(message):
            if message.type == "warning" and "EXT_color_buffer_float" in message.text:
                float_warnings.append(message.text)
        page.on("console", collect_float_warning)
        stage = await WATER["open_at"](page, site, "unity", key, .82)
        before = await WATER["read"](page, stage)
        await WATER["tap"](page, stage, .41, .55)
        after = await WATER["read"](page, stage)
        assert WATER["difference"](before, after).histogram()[255] >= 30, "missing interactive water"
        result = await page.evaluate("""() => {
            const gl = document.querySelector('#stage canvas').getContext('webgl2');
            const env = window.poolScene.environment;
            return {error: gl.getError(), lost: gl.isContextLost(), cube: env?.isCubeTexture,
                filtered: env?.isPMREMTexture, levels: env?.mipmaps.length};
        }""")
        assert result["error"] == 0 and not result["lost"], result
        assert result.get("cube") and result.get("filtered") and result["levels"] > 1, result
        assert not float_warnings, float_warnings
    finally:
        await context.close()
    print("pool environment stays filtered and interactive without float color attachments", flush=True)


async def pool_lifecycle(browser, site, rng):
    key = WATER["SURFACES"]["Unity water contacts"][1]
    context = await browser.new_context(viewport={"width": 900, "height": 620}, has_touch=True)
    try:
        await context.add_init_script(CAPTURE["CLOCK"])
        page = await context.new_page()
        for _ in range(3):
            # The current pool has a raised rim. Sample the visible water
            # interior rather than the rim or floor at the old framing.
            x = rng.choice([-.06, .06]) + .5 + rng.uniform(-.008, .008)
            y = rng.uniform(.49, .52)
            age = rng.randint(3, 6)
            after = rng.randint(27, 34)
            use_touch = rng.choice([True, False])
            async def sample(touched):
                stage = await CAPTURE["open_preview"](page, site, "unity", key)
                await page.locator(stage + " canvas").first.scroll_into_view_if_needed()
                if touched:
                    await WATER["tap"](page, stage, x, y, touch=use_touch)
                frames = []
                for steps in (age, after - age):
                    # Keep the same simulated time without queuing the whole
                    # wave behind one synchronous canvas read on SwiftShader.
                    await page.evaluate("""async ([stage, n]) => {
                        const gl = document.querySelector(stage + ' canvas').getContext('webgl2');
                        for (let i = 0; i < n; i++) {
                            galleryStep(.08);
                            await galleryComposited();
                            if (gl.isContextLost()) throw Error('Lost pool WebGL context at step ' + (i + 1) + '/' + n);
                        }
                    }""", [stage, steps])
                    frames.append(await WATER["read"](page, stage))
                return frames
            idle, tapped = await sample(False), await sample(True)
            changed = [WATER["difference"](a, b).histogram()[255] for a, b in zip(idle, tapped)]
            assert changed[0] > 100 and changed[1] == 0, ("water did not spread or settle", x, y, age, after, changed)
    finally:
        await context.close()
    print("pool-lifecycle [984f5d1] GPU wave expands and then exactly matches untouched water", flush=True)


async def screen_waves(browser, site, rng):
    ctx = await browser.new_context(viewport={"width": 900, "height": 620}, has_touch=True)
    try:
        await ctx.add_init_script(CAPTURE["CLOCK"])
        page = await ctx.new_page()
        removed = set(json.loads((TOOLS.parent / "website/content/gallery-removals.json").read_text(encoding="utf8"))["removed"])
        for name, key in WATER["SCREEN_WAVES"].items():
            if "unity:"+key in removed:
                await page.goto(CAPTURE["default_url"](site,"unity",key),wait_until="domcontentloaded")
                await page.wait_for_function("new URLSearchParams(location.search).get('unlisted')==='1'")
                assert not await page.locator("#stage canvas").count(), name
                continue
            start = rng.randint(18, 110) + rng.random()
            stage = await WATER["open_at"](page, site, "unity", key, start)
            first = await WATER["read"](page, stage)
            x, y = rng.uniform(.41, .59), rng.uniform(.48, .56)
            await WATER["tap"](page, stage, x, y, touch=rng.choice([True, False]))
            mask = WATER["difference"](first, await WATER["read"](page, stage))
            px, py = int(x * mask.width), int(y * mask.height)
            assert mask.crop((px-44, py-40, px+45, py+41)).histogram()[255] >= 30, (name, start, x, y)
            # Reload to erase the manual impulse; a gallery auto-demo should still recur at this late time.
            stage = await WATER["open_at"](page, site, "unity", key, start)
            before = await WATER["read"](page, stage)
            await page.locator("#pause").evaluate("button => button.click()")
            peak = 0
            for _ in range(6):
                await page.evaluate("() => { for(let i=0; i<4; i++) galleryStep(.08); }")
                peak = max(peak, WATER["difference"](before, await WATER["read"](page, stage)).histogram()[255])
            assert peak > 100, (name, start, "auto-demo stopped", peak)
    finally:
        await ctx.close()
    print("screen-waves [390299c] generated late-time replay and localized taps passed", flush=True)


async def main(site, seed):
    async with async_playwright() as driver:
        async with await driver.chromium.launch(args=["--enable-webgl", "--enable-unsafe-swiftshader"]) as browser:
            for check in (ink_framing, hdr_properties, film_orbit, pool_byte_environment, pool_lifecycle, screen_waves):
                try:
                    await check(browser, site, random.Random(f"{seed}/{check.__name__}"))
                except Exception as exc:
                    raise AssertionError(f"{check.__name__} PROPERTY_SEED={seed}: {exc}") from exc


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site", nargs="?", default=os.getenv("PROPERTY_BASE_URL", "http://127.0.0.1:5173/GameDev-AI/"))
    asyncio.run(main(parser.parse_args().site.rstrip("/") + "/", int(os.getenv("PROPERTY_SEED", "20261209"))))
