"""Check poster resolution, route warmup and first-frame handoff in an isolated Chromium.

    python tools/verify-preview-loading.py http://127.0.0.1:4173/GameDev-AI/
"""
import argparse
import json
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
WATER = "c0a98ebe50e106b4b80c9f737e91af2d"
CARD = f'#results article[data-case-id="{WATER}"] .effect-open'


def gallery(browser, site, save_data=False):
    with browser.new_context(viewport={"width": 1440, "height": 900}, reduced_motion="no-preference") as context:
        if save_data:
            context.add_init_script("Object.defineProperty(navigator,'connection',{value:{saveData:true}})")
        page = context.new_page()
        requests = []
        page.on("request", lambda req: requests.append(req.url))
        page.goto(site + "?lang=zh&q=粒子交互涟漪#catalog", wait_until="domcontentloaded")
        card = page.locator(CARD)
        expect(card).to_be_visible()
        card.scroll_into_view_if_needed()
        page.mouse.move(1, 1)
        hints = page.locator('link[rel=prefetch][href*="effect-posters"],script[type=speculationrules]')
        poster_requests = lambda: [url for url in requests if "/effect-posters/" in url]
        assert not poster_requests(), "HD posters must not be loaded by the grid"
        card.hover()
        page.mouse.move(1, 1)
        page.wait_for_timeout(650)
        assert not poster_requests() and hints.count() == 0, "Warmup during a transient hover"
        card.hover()
        page.wait_for_timeout(850)
        if save_data:
            assert not poster_requests() and hints.count() == 0
            print("Data saver suppressed speculative requests")
            return
        assert any(WATER in url for url in poster_requests()), "Missing selected poster warmup"
        assert len(set(poster_requests())) == 1
        assert any("unity-index.json" in url for url in requests)
        assert any("scenes/" + WATER + ".json" in url for url in requests)
        assert page.locator("script[type=speculationrules]").count() <= 1
        page.mouse.move(1, 1)
        expect(page.locator("script[type=speculationrules]")).to_have_count(0)
        print("Fast pass, selective warmup and cancellation passed")


def detail(browser, site, key, size, resolution, touch=False):
    collection, slug = key.split(":")
    path = slug + "/?lang=zh" if collection == "skills" else f"effects/?case={slug}&collection={collection}&lang=zh"
    with browser.new_context(viewport=dict(zip(("width", "height"), size)), is_mobile=touch, has_touch=touch) as context:
        page = context.new_page()
        errors, images = [], []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("request", lambda req: images.append(urlsplit(req.url).path) if req.resource_type == "image" else None)
        page.goto(site + path, wait_until="domcontentloaded")
        host = "#stage .viewport" if slug == "ink-slash" else "#stage" if collection == "unity" else "#preview-stage"
        stage = page.locator(host)
        img = stage.locator(".unity-stage-poster,.stage-poster")
        expect(stage).to_have_attribute("data-ready", "true", timeout=30000)
        pixels = img.evaluate("async img => {await img.decode(); return [img.naturalWidth, img.naturalHeight]}")
        assert pixels == list(resolution), (key, size, pixels)
        expect(img).to_be_hidden()
        expect(stage.locator("canvas").first).to_be_visible()
        assert len([url for url in images if "/effect-posters/" in url]) == 1, (key, images)
        assert not any(url.endswith("/effect-covers/" + collection + "/" + slug + ".webp") for url in images)
        assert not errors, (key, errors)
        print(key, size, "poster", pixels, "and live canvas OK")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site")
    site = parser.parse_args().site.rstrip("/") + "/"
    curation = json.loads((ROOT / "website/content/gallery-curation.json").read_text(encoding="utf-8-sig"))
    hidden = set(curation["hidden"])
    with sync_playwright() as playwright:
        with playwright.chromium.launch(args=["--enable-gpu", "--enable-unsafe-swiftshader"]) as browser:
            if "unity:" + WATER not in hidden:
                gallery(browser, site)
                gallery(browser, site, save_data=True)
                detail(browser, site, "unity:" + WATER, (1920, 1000), (2560, 1080))
                detail(browser, site, "unity:" + WATER, (390, 844), (720, 1280), touch=True)
            for key in ("urp:63196961dad9e694f855ee7003ae6361", "skills:color-curves", "skills:mesh-particles", "skills:ink-slash"):
                if key not in hidden:
                    detail(browser, site, key, (1280, 900), (1920, 1080))
