"""Render atlas posters and 1080p MP4 clips from the live Three.js pages.

Start a production preview of the built gallery to avoid page reloads during capture.
Install Python packages playwright and Pillow, a Playwright
Chromium browser, and FFmpeg. Run python tools/capture-atlas.py --base URL.
Pass a list of slugs to regenerate selected effects.
"""
import argparse
import io
import json
import math
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory

from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
ENTRIES = {}
for entry_file in sorted((ROOT / "skills").glob("*/entry.json")):
    entry = json.loads(entry_file.read_text(encoding="utf-8-sig"))
    ENTRIES[entry["slug"]] = entry

CAPTION_TITLES = {
    "noise-dissolve": "Noise dissolve", "fresnel-rim": "Fresnel rim lighting",
    "matcap-lookdev": "MatCap look development", "flow-map": "Flow mapping",
    "triplanar-mapping": "Triplanar mapping", "thin-film": "Thin-film interference",
    "coyote-time": "Coyote time", "instanced-grass": "GPU instancing",
    "mesh-painter": "Mesh texture painting",
}
FPS, SECONDS = 24, 6
NAMES = {slug: CAPTION_TITLES.get(slug, entry["title"]["en"]) for slug, entry in ENTRIES.items()}
OUTPUT = ROOT / "website" / "public" / "media"


def settings(slug, t):
    wave = (1 - math.cos(t * math.tau / SECONDS)) / 2
    if slug == "noise-dissolve":
        edge = round(.12 + .78 * wave, 2)
        return {"threshold": edge}, f"Cutoff   {edge:.2f}"
    if slug == "fresnel-rim":
        power = round(1 + 5 * wave, 1)
        return {"power": power}, f"Rim exponent   {power:.1f}"
    if slug == "matcap-lookdev":
        finish = ["clay", "chrome", "jade"][min(2, int(t // 2))]
        return {"finish": finish, "showMap": True}, finish.capitalize() + " lookup"
    if slug == "flow-map":
        vectors = 2.1 <= t < 3.45
        return {"view": "vectors" if vectors else "surface"}, "Direction field" if vectors else "Flowing surface"
    if slug == "triplanar-mapping":
        mode = ["uv", "weights", "triplanar"][min(2, int(t // 2))]
        return {"mode": mode}, {"uv": "UV projection", "weights": "Axis weights", "triplanar": "Three-axis projection"}[mode]
    if slug == "thin-film":
        thickness = round((240 + 650 * wave) / 5) * 5
        return {"thickness": thickness}, f"Film thickness   {thickness} nm"
    if slug == "coyote-time":
        window = 0 if t < 3 else 120
        return {"graceMs": window, "delayMs": 80}, f"Grace   {window} ms  /  Press delay   80 ms"
    if slug == "instanced-grass":
        mode = "separate" if 1.55 < t < 3.8 else "instanced"
        return {"mode": mode, "count": 800}, "800 blades  /  " + ("individual meshes" if mode == "separate" else "instanced mesh")
    if slug == "mesh-painter":
        return {"color": "#0c918b" if t > 3.2 else "#e45a44", "radius": 10}, "Surface hit  →  UV texture"
    # Use declared controls for new entries. A custom sequence can add gestures.
    for control in ENTRIES[slug]["controls"]:
        kind, key, label = control["type"], control["key"], control["label"]["en"]
        if kind == "range":
            low, high, step = control["min"], control["max"], control["step"]
            value = min(high, max(low, low + round((.15 + .70 * wave) * (high-low) / step) * step))
            return {key: round(value, 6)}, f"{label}   {value:g}"
        if kind == "select" and control["options"]:
            options = control["options"]
            selected = options[min(len(options)-1, int(t * len(options) / SECONDS))]
            return {key: selected["value"]}, label + "  /  " + selected["label"]["en"]
        if kind == "toggle":
            value = t >= SECONDS / 2
            return {key: value}, label + ("  /  On" if value else "  /  Off")
    return {}, ENTRIES[slug]["title"]["en"]


def font(size):
    for name in ("C:/Windows/Fonts/segoeuib.ttf", "DejaVuSans.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            pass
    return ImageFont.load_default()


def assert_subject(image, slug):
    sample = image.convert("RGB").resize((100, 56))
    background = sample.getpixel((2, 2))
    visible = sum(max(abs(a-b) for a,b in zip(pixel, background)) > 18 for pixel in (sample.getpixel((x,y)) for y in range(sample.height) for x in range(sample.width)))
    if visible < 95:
        raise ValueError(f"{slug}: the rendered subject is missing from the frame")


def label_frame(data, title, caption, fonts, verify_subject=False):
    frame = Image.open(io.BytesIO(data)).convert("RGB")
    if verify_subject:
        assert_subject(frame, title)
    overlay = Image.new("RGBA", frame.size)
    draw = ImageDraw.Draw(overlay)
    x, y = 42, 37
    right = max(draw.textlength(title, font=fonts[0]), draw.textlength(caption, font=fonts[1]))
    draw.rounded_rectangle((x-13, y-12, x+right+18, y+77), radius=10, fill=(13,19,27,216))
    draw.text((x,y),title, font=fonts[0],fill="white")
    draw.text((x,y+44),caption,font=fonts[1],fill=(201,222,216))
    frame.paste(overlay, mask=overlay.getchannel("A"))
    return frame.tobytes()


def capture(slug, base, posters_only):
    OUTPUT.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw, TemporaryDirectory() as staging:
        browser = pw.chromium.launch(args=["--enable-webgl", "--enable-unsafe-swiftshader"])
        page = browser.new_page(viewport={"width":1280, "height":720},device_scale_factor=1.5,locale="en-US")
        page.goto(base.rstrip("/") + "/" + slug + "/?capture=1&lang=en",wait_until="domcontentloaded")
        stage = page.locator("#preview-stage")
        page.wait_for_function("typeof window.__atlasCapture === 'function' && document.querySelector('#preview-stage')?.dataset.ready === 'true'",timeout=45000)
        page.add_style_tag(content="#preview-stage{position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;max-width:none!important;max-height:none!important;padding:0!important;border:0!important;border-radius:0!important}")
        page.wait_for_timeout(150)
        def seek(t, p):
            page.evaluate("([t,p]) => window.__atlasCapture(t,p)", [t,p])
        def draw_stroke(span):
            x,y=span
            page.mouse.move(x-100,y);page.mouse.down()
            for i in range(36):
                page.mouse.move(x-100+i*5.6,y+math.sin(i/35*math.tau)*27)
            page.mouse.up()
        poster_params = {"noise-dissolve":{"threshold":.46},"fresnel-rim":{"power":2.1},
                         "matcap-lookdev":{"finish":"chrome","showMap":True},
                         "mesh-painter":{"radius":12,"color":"#ec684f"}}.get(slug,{})
        if slug == "coyote-time":
            for i in range(46): seek(i/30, {"graceMs":120})
        if slug == "mesh-painter":
            seek(0,poster_params)
            draw_stroke((640,365))
        seek(1.52,poster_params)
        target = Path(staging) / (slug+".jpg")
        for attempt in range(3):
            page.evaluate("() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))")
            seek(1.52, poster_params)
            stage.screenshot(path=target,type="jpeg",quality=92)
            with Image.open(target) as im:
                if im.size != (1920,1080): raise ValueError(f"{slug} unexpected image size {im.size}")
                try:
                    assert_subject(im, slug)
                    break
                except ValueError:
                    if attempt == 2: raise
        (OUTPUT/(slug+".jpg")).write_bytes(target.read_bytes())
        if posters_only:
            browser.close()
            return
        if slug in ("mesh-painter","coyote-time"):
            page.reload(wait_until="domcontentloaded")
            page.wait_for_function("typeof window.__atlasCapture==='function' && document.querySelector('#preview-stage')?.dataset.ready === 'true'")
            page.add_style_tag(content="#preview-stage{position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;max-width:none!important;max-height:none!important;padding:0!important;border:0!important;border-radius:0!important}")
        fonts=(font(32),font(22))
        movie=Path(staging)/(slug+".mp4")
        encoder=subprocess.Popen(["ffmpeg","-loglevel","error","-y","-f","rawvideo","-pix_fmt","rgb24","-s","1920x1080","-r",str(FPS),"-i","pipe:0","-an","-c:v","libx264","-threads","3","-preset","veryfast","-crf","19","-pix_fmt","yuv420p","-movflags","+faststart",str(movie)],stdin=subprocess.PIPE)
        try:
            for i in range(FPS*SECONDS):
                t=i/FPS
                p,caption=settings(slug,t)
                seek(t,p)
                if slug=="mesh-painter":
                    j=i%72
                    if j==2: page.mouse.move(555,350+(i//72)*39);page.mouse.down()
                    if 2<=j<=56: page.mouse.move(555+(j-2)*3,350+(i//72)*39+22*math.sin((j-2)/54*math.tau))
                    if j==56:page.mouse.up()
                    seek(t,p)
                if slug == "instanced-grass":
                    calls = page.locator("#metrics").text_content() or ""
                    if "scene draw calls" in calls:
                        caption += "  /  " + calls.split("·")[0].strip()
                raw=stage.screenshot(type="jpeg",quality=90)
                encoder.stdin.write(label_frame(raw,NAMES[slug],caption,fonts,verify_subject=i in (12, 112)))
            encoder.stdin.close()
            if encoder.wait()!=0:raise RuntimeError("FFmpeg failed for "+slug)
        finally:
            if encoder.poll() is None:encoder.kill();encoder.wait()
            browser.close()
        (OUTPUT/(slug+".mp4")).write_bytes(movie.read_bytes())
        print(slug, "captured", flush=True)


if __name__ == "__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base",default="http://127.0.0.1:5173/GameDev-AI/")
    parser.add_argument("--jobs",type=int,default=2)
    parser.add_argument("--posters-only",action="store_true")
    parser.add_argument("slugs",nargs="*")
    args=parser.parse_args()
    selected=args.slugs or list(NAMES)
    if any(slug not in NAMES for slug in selected):parser.error("Unknown effect slug")
    with ThreadPoolExecutor(max_workers=max(1,args.jobs)) as pool:
        list(pool.map(lambda slug:capture(slug,args.base,args.posters_only),selected))
