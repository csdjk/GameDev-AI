"""Compare a long playback, pause, drag and all enabled slider endpoints per published case."""
import argparse
import asyncio
import base64
import io
import json
import runpy
from pathlib import Path
from urllib.parse import urlsplit

import numpy as np
from PIL import Image
from playwright.async_api import async_playwright

parser = argparse.ArgumentParser()
parser.add_argument("baseline")
parser.add_argument("candidate")
parser.add_argument("--key", action="append")
parser.add_argument("--jobs", type=int, default=2)
parser.add_argument("--resume", action="store_true")
parser.add_argument("--root", type=Path, default=Path("Temp/standard-sequence"))
parser.add_argument("--out", type=Path, default=Path("docs/rendering/standard"))
args = parser.parse_args()
sites = [url.rstrip("/") + "/" for url in (args.baseline, args.candidate)]
assert all(urlsplit(url).hostname in ("localhost", "127.0.0.1") for url in sites)
capture = runpy.run_path("tools/capture-effect-covers.py")
rows = json.loads(Path("docs/rendering/dependencies.json").read_text("utf8"))["rows"]
keys = [r["key"] for r in rows if r["listing"] == "public"]
gallery = json.loads((args.out / "gallery.json").read_text("utf8"))
# A turntable at .16 rad/s needs 39.27s. The authored mirror uses
# sin(.56*t). Also sample the faster dissolution and flipbook cycles.
seconds = [0, 1, 2, 3, 4, 6, 8, 10, 12, 20, 30, 40]
setup = """
let seed=93716;
Math.random=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
window.__THREE_DEVTOOLS__=new EventTarget();
window.checkedViews=0;
__THREE_DEVTOOLS__.addEventListener("observe",({detail:r})=>{
  if(!r.isWebGLRenderer)return;
  const render=r.render;
  r.render=function(scene,camera){
    if(camera.isPerspectiveCamera){
      checkedViews++;
      if(!(camera.near>0 && camera.far>camera.near)
          || !camera.projectionMatrix.elements.every(Number.isFinite)
          || !camera.matrixWorld.elements.every(Number.isFinite))throw Error("Invalid camera");
    }
    return render.apply(this,arguments);
  };
});
"""
prepare = """selector=>{
  const canvas=document.querySelector(selector+' canvas');
  if(!canvas || canvas.width!==960 || canvas.height!==540
      || (canvas.dataset.rendererRoute||'A')!=='A')throw Error('Unexpected canvas');
  window.frame=steps=>{
    for(let i=0;i<steps;i++)galleryStep(.05);
    if(canvas.getContext('webgl2').isContextLost())throw Error('Context lost');
    return canvas.toDataURL().split(',')[1];
  };
  const pause=document.querySelector('#pause');
  window.playing=()=>{
    if(!pause||pause.hidden||pause.disabled)return null;
    return pause.getAttribute('aria-pressed')!=='true';
  };
  if(playing()===false)pause.click();
  return playing();
}"""
pause_check = """()=>{
  const pause=document.querySelector('#pause');
  if(playing()===null)return null;
  if(!playing())pause.click();
  galleryStep(.05);
  pause.click();
  for(let i=0;i<8;i++)galleryStep(.05);
  const held=!playing();
  pause.click();
  galleryStep(.05);
  return held&&playing();
}"""
change = """([id,kind,original])=>{
  const slider=document.getElementById(id);
  if(!slider || slider.disabled || slider.type!=='range')return null;
  const start=slider.value;
  slider.value=kind==='restore'?original:slider[kind];
  for(const type of ['input','change'])slider.dispatchEvent(new Event(type,{bubbles:true}));
  if(kind==='restore'){galleryStep(.05);return slider.value}
  return [start,slider.value,frame(3)];
}"""


async def take(ctx, key, base, folder):
    page = await ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)[:180]))
    page.on("console", lambda m: errors.append(m.text[:180]) if m.type == "error" and
            ("Shader Error" in m.text or "GL_INVALID" in m.text) else None)
    frames = {}
    def save(label, encoded):
        if not encoded:
            raise ValueError("Empty canvas")
        file = folder / (label + ".png")
        file.write_bytes(base64.b64decode(encoded))
        frames[label] = file

    try:
        stage = await capture["open_preview"](page, base, *key.split(":"))
        running = await page.evaluate(prepare, stage)
        last = 0
        for second in seconds:
            save("t-" + str(second), await page.evaluate("n=>frame(n)", (second-last)*20))
            last = second
        paused = await page.evaluate(pause_check)
        if paused is False:
            raise ValueError("Pause or resume failed")
        for i, (x, y) in enumerate([(315, 199), (657, 345)]):
            await page.mouse.move(480, 270)
            await page.mouse.down()
            await page.mouse.move(x, y, steps=6)
            await page.mouse.up()
            save("drag-" + str(i), await page.evaluate("frame(6)"))
        ranges = {}
        for i, (name, kind, *_) in enumerate(gallery[key]["parameters"]):
            if kind != "range":
                continue
            low = await page.evaluate(change, [name, "min", None])
            if low is None:
                ranges[name] = None
                continue
            save(f"range-{i}-min", low[2])
            high = await page.evaluate(change, [name, "max", None])
            if not high:
                raise ValueError("Control disappeared after minimum: " + name)
            save(f"range-{i}-max", high[2])
            restored = await page.evaluate(change, [name, "restore", low[0]])
            ranges[name] = [low[1], high[1], restored]
        views = await page.evaluate("checkedViews")
        if errors:
            raise ValueError(errors[:2])
        return frames, dict(running=running, pauseResume=paused, ranges=ranges, views=views)
    finally:
        await page.close()


def compare(folder, left, right):
    worst = {name: 100 for name in ("whole", "subject", "floor", "tile")}
    scores = {}
    for label, file in left.items():
        a, b = file.read_bytes(), right[label].read_bytes()
        if a == b:
            continue
        before, after = (np.asarray(Image.open(io.BytesIO(raw)).convert("RGB"), np.int16)
                         for raw in (a, b))
        delta = np.abs(after - before)
        h, w = delta.shape[:2]
        def score(d):
            return round(100 * (1 - d.mean() / 255), 6)
        parts = dict(whole=score(delta), subject=score(delta[h//4:3*h//4, w//3:2*w//3]),
                     floor=score(delta[2*h//3:]),
                     tile=min(score(delta[i*h//4:(i+1)*h//4, j*w//4:(j+1)*w//4])
                              for i in range(4) for j in range(4)))
        for name, value in parts.items():
            worst[name] = min(worst[name], value)
        scores[label] = parts
        Image.fromarray((8*delta).clip(0,255).astype("uint8")).save(folder/(label+"-diff.png"))
    return dict(frames=len(left), minimum=worst, differences=scores)


async def main():
    dest = args.out / "sequences.json"
    report = json.loads(dest.read_text("utf8")) if (args.resume or args.key) and dest.exists() else {}
    queue = list(args.key or keys)
    assert all(k in keys for k in queue)
    if args.resume:
        queue = [key for key in queue if key not in report or report[key].get("errors")]
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(channel="msedge", args=["--enable-gpu"])

        async def worker():
            ctx = await browser.new_context(viewport={"width":960,"height":540}, device_scale_factor=1)
            await ctx.add_init_script(capture["capture_layout"](960,540) + setup)
            while queue:
                key = queue.pop(0)
                folder = args.root / key.replace(":", "-")
                for name in ("baseline", "candidate"):
                    (folder / name).mkdir(parents=True, exist_ok=True)
                try:
                    left, ref = await take(ctx, key, sites[0], folder/"baseline")
                    right, data = await take(ctx, key, sites[1], folder/"candidate")
                    if left.keys() != right.keys() or any(data[k] != ref[k] for k in ("ranges","running","pauseResume")):
                        raise ValueError("Playback or input mismatch")
                    result = await asyncio.to_thread(compare, folder, left, right)
                    result.update(data, baselineViews=ref["views"])
                    if min(result["minimum"].values()) < 98:
                        result["errors"] = ["Review image differences"]
                except Exception as e:
                    result = {"errors":[str(e).splitlines()[0][:260]]}
                report[key] = result
                print(len(report),key,result.get("minimum"),result.get("errors",""),flush=True)
                dest.write_text(json.dumps(report, sort_keys=True, indent=1)+"\n","utf8")
            await ctx.close()
        await asyncio.gather(*(worker() for _ in range(args.jobs)))
        await browser.close()
    bad = [k for k, v in report.items() if v.get("errors")]
    if bad:
        raise SystemExit(f"Review {len(bad)} sequences")

asyncio.run(main())
