"""Regression checks for shared 2D post-processing reference images.

Run against an already running public gallery:
    python tests/integrations/post-reference-browser.py http://127.0.0.1:5173/GameDev-AI/

Requires Playwright Chromium and Pillow. Writes only diagnostic screenshots/report
under Temp. It never changes catalog curation or starts a development server.
"""
import argparse
import asyncio
import base64
import io
import json
import math
import runpy
from pathlib import Path
from urllib.parse import urlsplit

from PIL import Image, ImageOps, ImageStat
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parents[2]
STUDIO = runpy.run_path(str(ROOT / "tools/verify-studio-controls.py"))
CAPTURE = STUDIO["CAPTURE"]
REFERENCE_PATH = "/media/post-process-reference.webp"
NATIVE = (
    "vignette", "film-grain", "lens-distortion", "image-sharpening",
    "white-balance", "channel-mixer", "lift-gamma-gain", "color-curves",
    "color-grading-lut",
)
UNITY_BLUR = "2cd2b4ddf379feb4784549a9e9b97378"
UNITY_BLUR_SHADER = "b8bd3831fb1a6574d847b52b0f984ddf"
URP_BLUR = "da2a55c96690e364f84fa3974a1a4fe6"
IMAGE_CASES = [("skills", slug) for slug in NATIVE] + [
    ("unity", UNITY_BLUR), ("unity", UNITY_BLUR_SHADER), ("urp", URP_BLUR),
]
SCENE_CASES = [
    ("skills", slug) for slug in ("auto-exposure", "lens-flare", "fxaa", "msaa", "smaa")
] + [
    ("unity", "3e9364dc4a860f54da4dfe8c3a598cce"),  # Emissive Bloom scene.
    ("urp", "63196961dad9e694f855ee7003ae6361"),  # Depth-dependent HBAO.
]
PARAMETERS = {
    ("skills", "vignette"): ("#control-amount", 0, .8),
    ("skills", "image-sharpening"): ("#control-amount", 0, 1),
    ("unity", UNITY_BLUR): ('input[data-parameter="BlurRadius"]', 0, 8),
    ("urp", URP_BLUR): ("#control-strength", 0, 1),
}


def reference_url(url):
    return urlsplit(url).path.endswith(REFERENCE_PATH)


class PageAudit:
    def __init__(self, page):
        self.errors = []
        self.requests = []
        self.responses = []
        self.downloads = []
        page.on("pageerror", lambda error: self.errors.append(str(error)))
        page.on("console", lambda message: self.errors.append(message.text)
                if message.type == "error" else None)
        page.on("request", lambda request: self.requests.append(request.url)
                if reference_url(request.url) else None)
        page.on("response", self.receive)
        page.on("requestfailed", lambda request: self.errors.append(
            f"Reference request failed: {request.url}: {request.failure}")
            if reference_url(request.url) else None)

    def receive(self, response):
        if reference_url(response.url):
            self.responses.append(response)
            self.downloads.append(asyncio.create_task(self.read_response(response)))

    async def read_response(self, response):
        assert response.ok or response.status == 304, (response.url, response.status)
        if response.status == 304:
            return None  # The decoded image is supplied by the browser cache.
        body = await response.body()
        assert body, (response.url, "Empty reference response")
        return body

    async def finish(self, expected_requests):
        await asyncio.gather(*self.downloads)
        assert not self.errors, self.errors
        assert len(self.requests) == expected_requests, (
            "Expected one shared image request per image preview, none for 3D",
            expected_requests, self.requests,
        )
        assert len(self.responses) == expected_requests, self.requests
        return self.requests


async def make_context(browser, site, *, mobile=False, natural=False):
    options = {"viewport": {"width": 390, "height": 844} if mobile
               else {"width": 1152, "height": 710}, "device_scale_factor": 1}
    if mobile:
        options.update(is_mobile=True, has_touch=True)
    context = await browser.new_context(**options)
    # The mobile check keeps the real layout; INIT intentionally fixes desktop
    # captures to 640x360 for deterministic before/after pixel comparisons.
    await context.add_init_script(CAPTURE["CLOCK" if mobile or natural else "INIT"])
    if urlsplit(site).hostname in {"localhost", "127.0.0.1", "::1"}:
        # Existing local recording hook allows archived source fixtures to load.
        # This is confined to the browser context; no curation data is written.
        await context.add_init_script("window.__recordOriginalGalleryItem = true;")
    return context


async def raw_frame(page, stage):
    await page.evaluate("async () => { galleryStep(0); await galleryComposited(); galleryStep(0); }")
    data = await page.locator(stage + " canvas").first.evaluate(
        "canvas => canvas.toDataURL('image/png').split(',')[1]")
    return Image.open(io.BytesIO(base64.b64decode(data))).convert("RGB")


async def compare_original(page, stage):
    button = page.locator("#compare-original")
    assert await button.count() == 1, "Missing original/effect comparison"
    effect = await STUDIO["frame"](page, stage)
    # INIT's fixed canvas may overlap the toolbar, so invoke the real control
    # event without relying on desktop screenshot-only positioning.
    await button.evaluate("button => button.click()")
    assert await button.get_attribute("aria-pressed") == "true"
    slider = page.locator("#image-comparison .image-comparison-handle")
    assert await slider.is_visible()
    await slider.press("Home")
    assert await slider.get_attribute("aria-valuenow") == "0"
    STUDIO["require_same"](effect, await STUDIO["frame"](page, stage),
                           "Comparison at 0% original")
    await slider.press("End")
    assert await slider.get_attribute("aria-valuenow") == "100"
    original = await STUDIO["frame"](page, stage)
    changed = STUDIO["visibly_changed"](effect, original)
    assert changed > 100, ("Original comparison does not bypass the effect", changed)
    await slider.press("Escape")
    assert await button.get_attribute("aria-pressed") == "false"
    STUDIO["require_same"](effect, await STUDIO["frame"](page, stage),
                           "Closing comparison restores the effect")
    return changed


async def parameter_change(page, stage, selector, low, high):
    field = page.locator(selector).first
    assert await field.count() == 1, ("Missing effect parameter", selector)
    await STUDIO["edit"](field, low)
    baseline = await STUDIO["frame"](page, stage)
    await STUDIO["edit"](field, high)
    changed = STUDIO["visibly_changed"](baseline, await STUDIO["frame"](page, stage))
    assert changed > 100, (selector, "Parameter has no visible effect", changed)
    await STUDIO["edit"](field, low)
    STUDIO["require_same"](baseline, await STUDIO["frame"](page, stage),
                           selector + " restored")
    await STUDIO["edit"](field, high)
    return changed


async def check_case(context, site, collection, key, image_input, output):
    page = await context.new_page()
    audit = PageAudit(page)
    name = collection + "-" + key
    try:
        stage = await STUDIO["open_fixed_scene"](page, site, collection, key)
        canvas = page.locator(stage + " canvas").first
        mode = await canvas.get_attribute("data-preview-input")
        assert (mode == "image") == image_input, (name, "Unexpected preview input", mode)
        frame = await STUDIO["frame"](page, stage)
        assert max(ImageStat.Stat(frame).stddev) > 2, (name, "Blank preview")
        row = {"collection": collection, "id": key, "input": mode or "scene"}
        if image_input:
            assert await canvas.get_attribute("data-preview-image-fit") == "cover", name
            assert await page.locator("#compare-original").count() == 1, name
        if (collection, key) in PARAMETERS:
            row["changedPixels"] = await parameter_change(
                page, stage, *PARAMETERS[(collection, key)])
            row["comparisonPixels"] = await compare_original(page, stage)
            (await STUDIO["frame"](page, stage)).save(output / (name + ".png"))
        row["referenceRequests"] = await audit.finish(1 if image_input else 0)
        print("PASS " + name, flush=True)
        return row
    except Exception:
        await page.screenshot(path=str(output / (name + "-failure.png")))
        raise
    finally:
        await page.close()


def correlation(first, second):
    # Spatial correlation tolerates the display pipeline's tone/color mapping
    # while detecting a stretched, flipped or incorrectly cropped source.
    a = first.convert("L").resize((96, 96), Image.Resampling.LANCZOS).tobytes()
    b = second.convert("L").resize((96, 96), Image.Resampling.LANCZOS).tobytes()
    ma, mb = sum(a) / len(a), sum(b) / len(b)
    numerator = sum((x - ma) * (y - mb) for x, y in zip(a, b))
    denominator = math.sqrt(sum((x - ma) ** 2 for x in a) * sum((y - mb) ** 2 for y in b))
    return numerator / denominator if denominator else 0


async def check_mobile(browser, site, output):
    context = await make_context(browser, site, mobile=True)
    page = await context.new_page()
    audit = PageAudit(page)
    rows = []
    try:
        stage = await STUDIO["open_fixed_scene"](page, site, "skills", "vignette")
        canvas = page.locator(stage + " canvas").first
        assert await canvas.get_attribute("data-preview-input") == "image"
        assert len(audit.responses) == 1, audit.requests
        source = Image.open(io.BytesIO(await audit.downloads[0])).convert("RGB")
        assert source.size == (1920, 1080), source.size
        # The player intentionally hides idle controls; wake it like a phone user.
        await canvas.tap()
        await page.locator("#compare-original").tap()
        slider = page.locator("#image-comparison .image-comparison-handle")
        await slider.press("End")
        for square in (False, True):
            if square:
                # Exercise a square preview inside the phone layout so a 16:9
                # texture incorrectly stretched to the viewport cannot pass.
                await page.locator(stage).evaluate("""stage => {
                    stage.style.setProperty('height', stage.clientWidth + 'px', 'important');
                    stage.style.setProperty('aspect-ratio', '1 / 1', 'important');
                }""")
                await page.evaluate("window.dispatchEvent(new Event('resize'))")
                await page.evaluate("galleryComposited()")
            image = await raw_frame(page, stage)
            box = await canvas.bounding_box()
            assert box and abs((box["width"] / box["height"]) / (image.width / image.height) - 1) < .02, (
                "CSS stretches the rendered canvas", box, image.size)
            expected = ImageOps.fit(source, image.size, method=Image.Resampling.LANCZOS,
                                    centering=(.5, .5))
            label = "phone-square" if square else "phone"
            image.save(output / (label + "-original.png"))
            expected.save(output / (label + "-expected.png"))
            cover_score = correlation(image, expected)
            stretch_score = correlation(image, source.resize(image.size, Image.Resampling.LANCZOS))
            assert cover_score > .94, ("Original does not match centered cover", cover_score)
            if square:
                assert abs(image.width / image.height - 1) < .04, image.size
                assert cover_score > stretch_score + .03, (
                    "Source appears stretched rather than cropped", cover_score, stretch_score)
            overflow = await page.evaluate("document.documentElement.scrollWidth - innerWidth")
            assert overflow <= 1, ("Phone horizontal overflow", overflow)
            rows.append({"layout": label, "canvas": image.size,
                         "coverCorrelation": round(cover_score, 5),
                         "stretchCorrelation": round(stretch_score, 5)})
        await audit.finish(1)
        print("PASS phone layout and square resize preserve image proportions", flush=True)
        return rows
    except Exception:
        await page.screenshot(path=str(output / "phone-failure.png"), full_page=True)
        raise
    finally:
        await context.close()


async def run(site, output):
    output.mkdir(parents=True, exist_ok=True)
    report = {"images": [], "scenes": []}
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(
            args=["--enable-webgl", "--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"])
        try:
            context = await make_context(browser, site)
            for collection, key in IMAGE_CASES:
                report["images"].append(await check_case(
                    context, site, collection, key, True, output))
            for collection, key in SCENE_CASES:
                report["scenes"].append(await check_case(
                    context, site, collection, key, False, output))
            await context.close()
            navigation = await make_context(browser, site, natural=True)
            page = await navigation.new_page()
            audit = PageAudit(page)
            try:
                await STUDIO["verify_color_studies"](page, site)
                await audit.finish(4)
                report["colorStudies"] = "bypass, neutral parameters and curve editing passed"
            except Exception:
                await page.screenshot(path=str(output / "color-studies-failure.png"), full_page=True)
                raise
            finally:
                await navigation.close()
            report["mobile"] = await check_mobile(browser, site, output)
        finally:
            await browser.close()
    urls = {url for row in report["images"] for url in row["referenceRequests"]}
    assert len(urls) == 1, ("Previews should use the same reference asset", sorted(urls))
    report["referenceAsset"] = next(iter(urls))
    (output / "browser.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"PASS {len(IMAGE_CASES)} image previews, {len(SCENE_CASES)} preserved scenes, "
          "four reversible controls, original comparison, color studies and phone proportions", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site", nargs="?", default="http://127.0.0.1:5173/GameDev-AI/")
    parser.add_argument("--output", type=Path, default=ROOT / "Temp/post-reference/browser")
    args = parser.parse_args()
    asyncio.run(run(args.site.rstrip("/") + "/", args.output))
