"""Capture real Three.js frames and compare them with source Unity editor frames.

Usage: python tools/verify-unity.py http://localhost:5173/GameDev-AI/ --out Temp/unity-qa
Requires Playwright (Chromium installed), Pillow, NumPy. Pass --ids for a subset.
"""
import argparse
import asyncio
import io
import json
from pathlib import Path
from urllib.parse import urlencode, urljoin
from urllib.request import urlopen

import numpy as np
from PIL import Image
from playwright.async_api import async_playwright

def compare(canvas,reference):
    def rgb(data):
        return np.asarray(Image.open(io.BytesIO(data)).convert("RGB").resize((256,144),Image.Resampling.LANCZOS)).astype(float)/255
    a,b=rgb(canvas),rgb(reference)
    m=lambda x:round(float(x),4)
    # Block-wise luminance SSIM. Both frames use the same 16:9 framing.
    def lum(image):
        return (image @ np.array([.2126,.7152,.0722])).reshape(18,8,32,8).transpose(0,2,1,3).reshape(-1,64)
    x,y=lum(a),lum(b);mx,my=x.mean(1),y.mean(1);vx,vy=x.var(1),y.var(1)
    cov=((x-mx[:,None])*(y-my[:,None])).mean(1)
    s=((2*mx*my+.01**2)*(2*cov+.03**2))/((mx**2+my**2+.01**2)*(vx+vy+.03**2))
    return {"mae":m(np.abs(a-b).mean()),"ssim":m(s.mean()),"threeStd":m(x.std()),"unityStd":m(y.std())}

async def run(args):
    base=args.site.rstrip("/")+"/";args.out.mkdir(exist_ok=True,parents=True)
    frames=args.out/"frames";frames.mkdir(exist_ok=True)
    index=json.load(urlopen(base+"unity-index.json"))
    hidden=set(json.load(urlopen(base+"gallery-curation.json"))["hidden"])
    scenes=[s for s in index["scenes"] if "unity:"+s["id"] not in hidden
            and (not args.ids or s["id"] in args.ids or s["name"] in args.ids)]
    plays={r["id"] for r in json.load(urlopen(base+"unity-play/index.json"))} if args.phase=="play" else set()
    previous=[]
    if args.resume and (args.out/"report.json").is_file():
        requested={s["id"] for s in scenes}
        previous=[r for r in json.loads((args.out/"report.json").read_text("utf8"))
                  if r["id"] in requested and r.get("phase")==args.phase and r.get("requestedView")==args.view
                  and r["drawn"] and not r["errors"] and (frames/(r["id"]+".jpg")).is_file()]
        successful={r["id"] for r in previous}
        scenes=[s for s in scenes if s["id"] not in successful]
    queue=asyncio.Queue()
    for scene in scenes:queue.put_nowait(scene)
    records=list(previous)
    total=len(previous)+len(scenes)
    async with async_playwright() as p:
        browser=await p.chromium.launch(args=["--enable-webgl","--enable-unsafe-swiftshader","--disable-background-timer-throttling"])
        async def worker():
            while not queue.empty():
                scene=queue.get_nowait();id=scene["id"];errors=[];page=await browser.new_page(viewport={"width":1040,"height":800},device_scale_factor=1)
                row={"id":id,"path":scene["path"],"phase":args.phase,"requestedView":args.view}
                def console(m):
                    if m.type=="error" and m.text not in errors:errors.append(m.text[:460])
                page.on("console",console)
                page.on("pageerror",lambda e:errors.append(str(e)[:460]))
                try:
                    query={"case":id,"collection":"unity","lang":"en","t":"0" if args.phase=="edit" else str(8/30)}
                    if args.view=="source":query["ref"]=args.phase
                    await page.goto(base+"effects/?"+urlencode(query),wait_until="domcontentloaded",timeout=60000)
                    await page.wait_for_function("document.querySelector('#stage')?.dataset.ready || document.querySelector('#stage')?.dataset.failed",timeout=90000)
                    if await page.locator("#stage").get_attribute("data-failed"):
                        raise RuntimeError(await page.locator("#state").inner_text())
                    await page.evaluate("new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)))")
                    shot=await page.locator("#stage canvas").screenshot(timeout=15000,animations="disabled")
                    Image.open(io.BytesIO(shot)).convert("RGB").save(frames/(id+".jpg"),quality=88)
                    ref=await page.locator("#reference").get_attribute("src")
                    row["runtimeNotes"]=await page.locator("#stage").get_attribute("data-notes")
                    row["behaviors"]=await page.locator("#stage").get_attribute("data-behaviors")
                    if args.phase=="play":
                        ref=urljoin(base,"unity-play/frames/"+id+".jpg") if id in plays else None
                    row["view"]=await page.locator("#stage > div[data-studio]").get_attribute("data-studio")
                    if ref and (args.phase=="play" or not await page.locator("#compare").is_hidden()):
                        if args.view=="source" and row["view"]!="source":
                            raise RuntimeError("Unity reference available but scene camera was not used")
                        response=await page.request.get(urljoin(base,ref))
                        if not response.ok or not response.headers.get("content-type","").startswith("image/"):
                            raise RuntimeError(f"Expected a Unity reference image at {ref}: HTTP {response.status}")
                        row.update(compare(shot,await response.body()))
                    row["drawn"]=True
                except Exception as exc:row.update(drawn=False,failure=str(exc)[:750])
                finally:
                    try:await page.close()
                    except Exception:pass
                row["errors"]=errors;records.append(row)
                (args.out/"report.json").write_text(json.dumps(sorted(records,key=lambda r:r["path"]),indent=2,ensure_ascii=False),"utf8")
                print(f"{len(records)}/{total} {scene['name']} draw={row['drawn']} mae={row.get('mae')} errors={len(errors)}",flush=True)
        await asyncio.gather(*(worker() for _ in range(args.jobs)))
        await browser.close()
    print(f"Drawn {sum(row['drawn'] for row in records)}/{len(records)}")
    return all(row["drawn"]and not row["errors"] for row in records)
if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--view", choices=["source","studio"], default="source", help="Use Unity scene lighting and camera, or the gallery studio")
    parser.add_argument("--resume",action="store_true");parser.add_argument("--phase",choices=["edit","play"],default="edit");parser.add_argument("site");parser.add_argument("--out",type=Path,default=Path("Temp/unity-qa"));parser.add_argument("--jobs",type=int,default=2);parser.add_argument("--ids",nargs="+")
    raise SystemExit(0 if asyncio.run(run(parser.parse_args()))else 1)
