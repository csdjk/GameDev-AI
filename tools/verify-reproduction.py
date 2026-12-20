"""Exercise the real copy and download buttons on a trusted local GameDev-AI build.

Run from the repository root with its npm dependencies installed. Temporary replay
projects resolve Vite from this tree but get their own sources, data and server.
"""
import argparse
import hashlib
import json
import subprocess
import tempfile
from contextlib import contextmanager
from io import BytesIO
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import urlopen
from zipfile import ZipFile

from PIL import Image, ImageChops, ImageStat
from playwright.sync_api import sync_playwright, expect


POOL = "effects/?collection=unity&case=c0a98ebe50e106b4b80c9f737e91af2d&t=.42&lang=zh"
POST_REFERENCE = "color-curves/?lang=en&paused=1&time=0&studio.referenceImage=game-01"
SAMPLES = [
    POOL,
    "vfx-portal/?lang=zh&focus=0,0,0&orbit=-1.442,0.657,-7.226&studio.environment=rain-night&studio.stageBrightness=0.55&paused=1&time=.42",
    "effects/?collection=urp&case=665b84ea3fd46bd4caae9d4f3b7e3024&lang=en&paused=1&time=.42",
    "ink-slash/?lang=zh&t=2.24",
    "film-grain/?lang=en&paused=1&time=.42",
    "effects/?collection=urp&case=401f0a5809e790340a852c9f1388956e&lang=en&paused=1&time=.42",
    POST_REFERENCE,
    "effects/?collection=urp&case=370fb8acb23259f4caa5be1688c09c93&lang=zh&studio.surfacePreset=sample-1&roughnessBias=0.13&strength=0.42",
    "mesh-particles/?lang=zh&paused=1&time=1.4&count=4200",
    "rainbow-black-hole/?lang=zh&backend=webgl2&paused=1&time=3.5&size=1.1",
]
READY = "#stage[data-ready=true] canvas,#preview-stage[data-ready=true] canvas,#ink-effect-parameters [data-texture-slot]"


def open_page(page, url):
    page.goto(url, wait_until="domcontentloaded")
    page.locator(READY).first.wait_for(state="attached", timeout=45000)
    page.mouse.move(0, 0)
    page.wait_for_timeout(600)


def copy(page):
    page.evaluate("window.lastCopy=null;document.querySelector('#copy,#ink-copy,#copy-prompt').click()")
    page.wait_for_function("!!window.lastCopy")
    text = page.evaluate("window.lastCopy")
    fence = chr(96) * 3
    data = json.loads(text.rsplit(fence + "json\n", 1)[1].split("\n" + fence)[0])
    assert "secret-test-token" not in text
    assert data["version"] == 1 and data.get("parameters") is not None, data["key"]
    assert "sources" not in data and "site" not in data
    assert not any(s in text for s in ("localhost", "127.0.0.1", "reproduce/source.zip", "recipe.json", "npm ci", "replacements/"))
    assert not urlsplit(data["route"]).netloc and not urlsplit(data["route"]).scheme
    return text, data


def frame(page):
    page.wait_for_timeout(800)
    canvas = page.locator(".preview-workspace canvas").first
    return Image.open(BytesIO(canvas.screenshot())).convert("RGB")


@contextmanager
def running(root):
    # Execute only the same starter and Vite config as the local checkout.
    for name in ["vite.config.js", "tools/replay.mjs"]:
        assert (root / name).read_bytes() == Path(name).read_bytes(), "Rebuild before testing " + name
    child = subprocess.Popen(["node", "tools/replay.mjs"], cwd=root, stdout=subprocess.PIPE,
                             stderr=subprocess.STDOUT, encoding="utf-8", errors="replace")
    lines = []
    try:
        for line in child.stdout:
            if line.startswith("http://127.0.0.1:"):
                yield line.strip()
                return
            lines.append(line)
        raise RuntimeError("".join(lines[-40:]))
    finally:
        child.terminate()
        child.wait(timeout=15)
        child.stdout.close()


def unpack(archive, root):
    with ZipFile(archive) as z:
        for f in z.namelist():
            assert (root / f).resolve().is_relative_to(root) and not Path(f).name.startswith(".")
        z.extractall(root)


def check_files(root, recipe):
    if (root / "prompt.md").exists():
        exported = json.loads((root / "recipe.json").read_text(encoding="utf-8"))
        sources = exported.pop("sources")
        for index, image in enumerate(exported["textures"]):
            name = image.pop("name")
            assert name.startswith(str(index) + ".") and image.pop("path") == "replacements/" + name
            image.pop("type")
        if "model" in exported:
            assert exported["model"] == {"path": "replacements/model.bin", "format": "gd-mesh-v1"}
            exported["model"] = "custom"
        assert exported == recipe
        assert sources and all((root / name).is_file() for name in sources), (recipe["key"], sources)
    plan = json.loads((root / "replay-assets.json").read_text(encoding="utf-8"))
    for name in plan["scenes"].get(recipe.get("scene"), []):
        assert hashlib.sha256((root / "website/public" / name).read_bytes()).hexdigest() == plan["digests"][name]


def replay(ctx, root, recipe, reference=None):
    with running(root) as url:
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("response", lambda r: errors.append((r.status, r.url)) if r.status >= 400 else None)

        def local(route):
            req = route.request
            if req.method == "POST":
                return route.fulfill(status=204)
            if req.url.startswith("http") and urlsplit(req.url).netloc != urlsplit(url).netloc:
                errors.append(req.url)
                return route.abort()
            return route.continue_()

        try:
            page.route("**/*", local)
            open_page(page, url)
            _, restored = copy(page)
            for key in ["key", "scene", "textures", "studio", "parameters", "model"]:
                assert restored.get(key) == recipe.get(key), (recipe["key"], key, str(restored.get(key))[:250])
            check_files(root, recipe)
            if reference:
                after = frame(page)
                assert after.size == reference.size
                delta = ImageStat.Stat(ImageChops.difference(after, reference)).mean
                print("  RGB mean absolute difference", delta, flush=True)
                assert max(delta) < 1
            assert not errors, errors[:4]
        finally:
            page.close()


def verify(site):
    site = site.rstrip("/") + "/"
    assert urlsplit(site).hostname in ("127.0.0.1", "localhost"), "Use a trusted local build"
    temp = Path("Temp").resolve()
    temp.mkdir(exist_ok=True)
    with sync_playwright() as pw, tempfile.TemporaryDirectory(dir=temp) as directory:
        root = Path(directory)
        browser = pw.chromium.launch(args=["--enable-unsafe-swiftshader"])
        ctx = browser.new_context(viewport={"width": 1280, "height": 840}, accept_downloads=True)
        ctx.add_init_script("Object.defineProperty(navigator,'clipboard',{value:{writeText:async v=>window.lastCopy=v}})")
        page = ctx.new_page()
        page.route(lambda url: url.endswith(("/api/effect-heat/copy", "/rest/v1/rpc/gallery_copy")),
                   lambda r: r.fulfill(json={"counted": False, "week": 0, "total": 0}))
        shared = root / "source.zip"
        for i, route in enumerate(SAMPLES):
            open_page(page, site + route + "&token=secret-test-token")
            text, recipe = copy(page)
            if recipe["key"] == "skills:vfx-portal":
                assert "相机位置 (-1.442, 0.657, -7.226)" in text and "注视点 (0, 0, 0)" in text
                assert "初始暂停" in text and "0.42 s" in text and "LatheGeometry" in text
                assert recipe["studio"]["stageBrightness"] == "0.55" and "rain-night" in recipe["route"]
            project = root / ("kit-" + str(i))
            with page.expect_download(timeout=90000) as download:
                page.locator(".replay-download button").first.evaluate("button => button.click()")
            unpack(download.value.path(), project)
            assert (project / "prompt.md").read_text(encoding="utf-8") == text.replace("\r\n", "\n")
            assert not recipe["textures"]
            print("Standalone prompt and offline kit", recipe["key"], flush=True)
            replay(ctx, project, recipe, frame(page) if not i else None)
            if not i:
                # The previous format can still hydrate its scene from an explicit origin.
                with urlopen(site + "reproduce/source.zip", timeout=60) as response:
                    shared.write_bytes(response.read())
                legacy = root / "legacy"
                unpack(shared, legacy)
                (legacy / "recipe.json").write_text(json.dumps({**recipe, "site": site}), encoding="utf-8")
                replay(ctx, legacy, recipe)
        open_page(page, site + POOL)
        page.locator(".preview-panel-toggle").click()
        field = page.locator("#properties input[type=number]").first
        field.fill("0.75")
        field.press("Enter")
        row = page.locator('[data-texture-slot="_NormalTex"]').first
        image = BytesIO()
        Image.new("RGB", (32, 32), "#6a5eef").save(image, "PNG")
        row.locator("input[type=file]").set_input_files(
            {"name": "local-normal.png", "mimeType": "image/png", "buffer": image.getvalue()})
        expect(row).to_contain_text("local-normal.png")
        page.locator(".preview-panel-toggle").click()
        page.mouse.move(0, 0)
        before = frame(page)
        text, recipe = copy(page)
        assert "edit=" in recipe["route"] and len(recipe["textures"]) == 1
        assert "local-normal.png" not in text
        # Reveal the auto-hiding viewport toolbar by entering the stage over the floor.
        stage = page.locator("#stage").bounding_box()
        page.mouse.move(stage["x"] + 35, stage["y"] + 45)
        with page.expect_download(timeout=90000) as download:
            page.locator(".replay-quick").first.click()
        project = root / "custom"
        unpack(download.value.path(), project)
        assert (project / "prompt.md").read_text(encoding="utf-8") == text.replace("\r\n", "\n")
        assert (project / "website/public/replacements/0.png").read_bytes() == image.getvalue()
        check_files(project, recipe)
        print("Local texture and edited material", flush=True)
        replay(ctx, project, recipe, before)
        # A screen image isn't a material map. Only the selected input may
        # enter the kit, and it must survive a complete offline restart.
        open_page(page, site + POST_REFERENCE)
        picker = page.locator(".post-image-picker")
        canvas = page.locator("canvas[data-preview-input=image]")
        expect(canvas).to_have_attribute("data-preview-image-id", "game-01")
        original = Path("website/public/media/post-inputs/game-04-thumb.webp").read_bytes()
        picker.locator("input[type=file]").set_input_files(
            {"name": "personal-photo.webp", "mimeType": "image/webp", "buffer": original})
        expect(canvas).to_have_attribute("data-preview-image-id", "local")
        quick = page.locator(".replay-quick").first
        expect(quick).not_to_have_attribute("hidden", "")
        text, recipe = copy(page)
        assert "personal-photo" not in text
        assert [i["id"] for i in recipe["textures"]] == ["input:referenceImage"]
        before = frame(page)
        with page.expect_download(timeout=90000) as download:
            quick.evaluate("button => button.click()")
        project = root / "reference"
        unpack(download.value.path(), project)
        assert (project / "website/public/replacements/0.webp").read_bytes() == original
        replay(ctx, project, recipe, before)
        picker.locator('[data-image-id="default"]').click()
        expect(canvas).to_have_attribute("data-preview-image-id", "default")
        assert not copy(page)[1]["textures"]
        print("Built-in and local post-processing references", flush=True)
        browser.close()
        print("All replay checks passed", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("site")
    verify(parser.parse_args().site)
