"""Explicit focus must escape an extreme hair displacement without changing normal or shared poses."""
import base64
import json
from pathlib import Path
import runpy
import sys
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

capture = runpy.run_path("tools/capture-effect-covers.py")
site = sys.argv[1].rstrip("/")+"/"
assert urlsplit(site).hostname in ("127.0.0.1","localhost")
root = Path(sys.argv[2]) if len(sys.argv)>2 else Path("docs/rendering/standard/indexed")
root.mkdir(exist_ok=True,parents=True)
key = "0270bc8d0e81d5343813977030af90e4"
setup = """
let seed=93716;
Math.random=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>window.link=text}});
window.__THREE_DEVTOOLS__=new EventTarget();
__THREE_DEVTOOLS__.addEventListener('observe',({detail:r})=>{
 if(!r.isWebGLRenderer)return;
 const render=r.render;
 r.render=function(scene,camera){
   if(scene.userData?.unityTime!=null&&camera.isPerspectiveCamera)window.testCamera=camera;
   return render.apply(this,arguments);
 };
});
"""
probe = """action=>{
 const slider=document.getElementById("parameter-slider-1");
 if(action==="max"){
   slider.value=slider.max;
   for(const name of ["input","change"])slider.dispatchEvent(new Event(name,{bubbles:true}));
 }else if(action==="focus")document.getElementById("focus-subject").click();
 for(let i=0;i<6;i++)galleryStep(1/60);
 const canvas=document.querySelector('#stage canvas');
 return {length:slider.value,position:testCamera.position.toArray(),far:testCamera.far,
    image:canvas.toDataURL().split(',')[1]};
}"""


def check(page, width, action):
    result = page.evaluate(probe, action)
    (root / f"hair-{width}-{action}.png").write_bytes(base64.b64decode(result.pop("image")))
    return result


def load(page, url):
    page.goto(url, wait_until="domcontentloaded")
    page.wait_for_function("""()=>{galleryStep(0);return document.documentElement.dataset.previewReady==="true"
        && window.testCamera && document.querySelector("#stage canvas").dataset.environmentState!=="loading"}""",
        polling=60,timeout=75000)


def distance(a,b):
    return sum((x-y)**2 for x,y in zip(a["position"],b["position"]))**.5


result = {}
with sync_playwright() as pw, pw.chromium.launch(channel="msedge",args=["--enable-gpu"]) as browser:
    for width,height in [(960,540),(390,844)]:
        page=browser.new_page(viewport={"width":width,"height":height}, device_scale_factor=1)
        page.add_init_script(capture["capture_layout"](width,height)+setup)
        load(page,capture["default_url"](site,"unity",key)+"&t=.42")
        row={}
        for action in ("start","max","focus"):
            row[action]=check(page,width,action)
        assert distance(row["start"],row["max"])<1e-4, row
        assert distance(row["max"],row["focus"])>20, row
        page.evaluate("document.getElementById('share').click()")
        page.wait_for_function("!!window.link")
        link=page.evaluate("link")
        assert urlsplit(link).netloc==urlsplit(site).netloc
        load(page,link)
        row["reopen"]=check(page,width,"reopen")
        print(width,row,flush=True)
        assert row["max"]["length"]==row["reopen"]["length"]=="20"
        assert distance(row["reopen"],row["focus"])<.02, row
        result[width]=row
        page.close()
(root/"focus.json").write_text(json.dumps(result,indent=2)+"\n","utf8")
