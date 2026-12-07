"""Capture Three.js thumbs from an isolated static public build. Requires Playwright and Pillow.

Output is a review directory. Copy only approved frames to website/public/unity-thumbs.
"""

import argparse
import hashlib
import json
import threading
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from io import BytesIO
from pathlib import Path
from urllib.parse import urlparse
from PIL import Image, ImageStat
from playwright.sync_api import sync_playwright


def run(site, public, output, only=()):
    distribution = site / "GameDev-AI"
    expected = public / "unity-assets"
    if not (distribution / "unity/index.html").is_file():
        raise ValueError("Pass the parent of a built GameDev-AI directory")
    sha = lambda p: hashlib.sha256(p.read_bytes()).digest()
    for directory in (
        "scenes",
        "meshes",
        "textures",
        "particles",
        "skins",
        "animations",
    ):
        for item in (distribution / "unity-assets" / directory).glob("*"):
            if not item.is_file():
                continue
            corresponding = expected / item.relative_to(distribution / "unity-assets")
            if not corresponding.is_file() or sha(item) != sha(corresponding):
                raise RuntimeError(
                    "Build includes nonpublic or stale resource " + str(item)
                )
    if sha(expected / "index.json") != sha(distribution / "unity-assets/index.json"):
        raise ValueError("Index is not the public edition")
    index = json.loads((expected / "index.json").read_text(encoding="utf8"))
    if not any(s["withheld"] for s in index):
        raise ValueError("Expected a filtered public archive")
    cases = [s for s in index if not s["reference"] and (not only or s["id"] in only)]

    class StaticPublicHandler(SimpleHTTPRequestHandler):
        def do_GET(self):
            path = self.path.split("?")[0]
            if (
                "/references/" in path
                or "/play-references/" in path
                or ("/unity-play/" in path and not path.endswith("/index.json"))
            ):
                self.send_error(404)
                return
            return super().do_GET()

        def log_message(self, format, *args):
            pass

    host = ThreadingHTTPServer(
        ("127.0.0.1", 0), partial(StaticPublicHandler, directory=str(site))
    )
    thread = threading.Thread(target=host.serve_forever, daemon=True)
    thread.start()
    output.mkdir(exist_ok=True, parents=True)
    url = f"http://127.0.0.1:{host.server_port}/GameDev-AI/"
    report = []
    if only and (output / "review.json").exists():
        report = [
            r
            for r in json.loads((output / "review.json").read_text(encoding="utf8"))
            if r["id"] not in only
        ]
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(
                args=[
                    "--use-angle=d3d11",
                    "--enable-unsafe-swiftshader",
                    "--disable-renderer-backgrounding",
                ]
            )
            for i, item in enumerate(cases):
                id = item["id"]
                m = json.loads(
                    (expected / "scenes" / (id + ".json")).read_text(encoding="utf8")
                )
                page = browser.new_page(
                    viewport={"width": 820, "height": 580}, device_scale_factor=1
                )
                page.set_default_timeout(35000)
                page.route(
                    "**/*",
                    lambda route: (
                        route.continue_()
                        if urlparse(route.request.url).netloc == urlparse(url).netloc
                        else route.abort()
                    ),
                )
                errors = []
                page.on("pageerror", lambda e: errors.append(str(e)))
                try:
                    page.goto(url + "unity/?case=" + id, wait_until="domcontentloaded")
                    page.add_style_tag(
                        content="#stage { position: fixed !important; top: 0 !important; left: 0 !important; width: 640px !important; height: 360px !important; min-height:360px !important; max-height:360px !important; padding:0 !important; border:0 !important; z-index:1000 !important; } #stage canvas {border-radius:0 !important;}"
                    )
                    page.wait_for_function(
                        "() => document.querySelector('#stage')?.dataset.ready || document.querySelector('#stage')?.dataset.failed"
                    )
                    if page.locator("#stage").get_attribute("data-failed"):
                        raise RuntimeError(page.locator("#state").inner_text())
                    page.wait_for_timeout(850)
                    canvas = page.locator("#stage canvas").first
                    frame = Image.open(BytesIO(canvas.screenshot())).convert("RGB")
                    if frame.size != (640, 360):
                        frame = frame.resize((640, 360), Image.Resampling.LANCZOS)
                    scaled = frame.resize((64, 36))
                    stat = ImageStat.Stat(scaled)
                    quality = round(sum(stat.stddev) / 3, 2)
                    if sum(stat.stddev) > 5 and not errors:
                        frame.save(output / (id + ".jpg"), quality=89, optimize=True)
                    report.append(
                        dict(
                            id=id,
                            name=m["name"],
                            camera=m["camera"],
                            meshes=item["meshes"],
                            std=quality,
                            errors=errors,
                        )
                    )
                    print(i + 1, m["name"], quality, errors[:1], flush=True)
                except Exception as e:
                    report.append(dict(id=id, name=m["name"], errors=[str(e)[:160]]))
                    print(id, str(e)[:100], flush=True)
                finally:
                    page.close()
            browser.close()
    finally:
        host.shutdown()
        host.server_close()
        (output / "review.json").write_text(
            json.dumps(report, ensure_ascii=False, indent=1), encoding="utf8"
        )
    return report


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    for name in ["site", "public", "output"]:
        p.add_argument(name, type=Path)
    p.add_argument("--only", action="append", default=[])
    a = p.parse_args()
    run(a.site, a.public, a.output, a.only)
