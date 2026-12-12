"""Download every offered Skill ZIP and build and run its own example from those bytes."""
import argparse
import asyncio
import functools
import hashlib
import io
import json
import re
import runpy
import shutil
import subprocess
import threading
import zipfile
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.request import urlopen

from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parents[1]
CLOCK = runpy.run_path(str(ROOT/"tools/capture-effect-covers.py"))["CLOCK"]


class QuietServer(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


async def check_parameter_history(page, slug):
    reset = page.locator('button[data-history-action="reset"]')
    assert await reset.is_visible() and await reset.is_disabled()
    assert not await page.locator('[data-history-action="undo"],[data-history-action="redo"]').count()
    fields = page.locator("#settings input,#settings select,#controls input,#controls select")
    if slug == "ink-slash":
        async def read():
            return await page.locator('#presets [aria-pressed="true"]').inner_text()
        initial = await read()
        await page.locator("#presets button").nth(1).click()
    else:
        field = fields.first
        async def read():
            return await field.evaluate("e=>e.type==='checkbox'?e.checked:e.value")
        initial = await read()
        await field.evaluate("""e=>{
          if(e.tagName==='SELECT')e.selectedIndex=(e.selectedIndex+1)%e.options.length;
          else if(e.type==='checkbox'){e.click();return}
          else e.value=e.type==='color'?'#37bc5d':(e.value===e.min?e.max:e.min);
          e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));
        }""")
    edited = await read()
    assert edited != initial and await reset.is_enabled()
    await page.keyboard.press("Control+z")
    assert await read()==initial, "Undo should restore the model and control"
    await page.keyboard.press("Control+Shift+z")
    assert await read()==edited
    before = await page.evaluate("window.activeCamera.position.toArray()")
    await reset.click()
    assert await read()==initial and await reset.is_disabled()
    assert await page.evaluate("window.activeCamera.position.toArray()")==before, "Reset moved the camera"
    await page.keyboard.press("Control+z")
    assert await read()==edited, "Reset should be undoable"
    await reset.click()


async def check(page, url, slug):
    errors=[]
    def error(e): errors.append(str(e)[:250])
    def http(reply):
        if reply.status >= 400: errors.append(str(reply.status) + " " + reply.url)
    page.on("pageerror",error)
    page.on("response",http)
    try:
        await page.goto(url,wait_until="domcontentloaded")
        await page.wait_for_function("""()=>{galleryStep(.04);return window.activeCamera && document.querySelector('#focus-subject')?.onclick}""",polling=50,timeout=30000)
        canvas=page.locator("canvas").first
        await canvas.scroll_into_view_if_needed()
        await page.evaluate("""async()=>{for(let i=0;i<34;i++){galleryStep(.035); if(i%8===0)await galleryComposited()}}""")
        async def pose():
            return await page.evaluate("()=>{galleryStep(0);const c=window.activeCamera;return c.position.toArray().concat(c.quaternion.toArray())}")
        rect=await canvas.bounding_box()
        x=rect["x"]+rect["width"]*.48
        y=rect["y"]+rect["height"]*.55
        await page.locator("#focus-subject").evaluate("e=>e.click()")
        first=await pose()
        for btn in ("middle","right"):
            await page.mouse.move(x,y)
            await page.mouse.down(button=btn)
            await page.mouse.move(x+56,y+25,steps=5)
            await page.mouse.up(button=btn)
            moved=await pose()
            assert max(abs(a-b) for a,b in zip(first[:3],moved[:3]))>.006, "pan " + btn
            await page.locator("#focus-subject").evaluate("e=>e.click()")
            restored=await pose()
            assert max(abs(a-b) for a,b in zip(first,restored))<.0001,"refocus " + btn
        await page.mouse.move(x,y)
        await page.mouse.wheel(0,-140)
        await page.wait_for_timeout(80)
        zoom=await pose()
        assert max(abs(a-b) for a,b in zip(first[:3],zoom[:3]))>.005,"wheel"
        await check_parameter_history(page,slug)
        rows=await page.evaluate("""()=>{
            const result=[];
            for(const el of document.querySelectorAll('#settings input,#settings select,#controls input,#controls select')){
              const label=el.closest('label')?.querySelector('span')?.textContent?.trim() || el.id;
              const old=el.type==='checkbox'?el.checked:el.value;
              if(el.type==='checkbox')el.click();
              else{
                if(el.tagName==='SELECT')el.selectedIndex=(el.selectedIndex+1)%el.options.length;
                else if(el.type==='color')el.value=old==='#cb2872'?'#31abef':'#cb2872';
                else el.value=String(+old>(+el.min + +el.max)/2?el.min:el.max);
                el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));
              }
              galleryStep(.016);
              const edited=el.type==='checkbox'?el.checked:el.value;
              if(el.type==='checkbox')el.click();else {el.value=old;el.dispatchEvent(new Event('input',{bubbles:true}));}
              result.push({label,changed:old!==edited});
            }
            return result;
        }""")
        assert all(r["changed"] for r in rows), rows
        if slug=="ink-slash":
            presets=page.locator("#presets button")
            assert await presets.count()>=3
            for i in range(await presets.count()):
                await presets.nth(i).click()
                await page.evaluate("galleryStep(.05)")
        else:
            controls=json.loads((ROOT/"skills"/slug/"entry.json").read_text(encoding="utf-8"))["controls"]
            assert len(rows)==len(controls),(len(rows),len(controls))
        if await page.locator("#reset").count():
            await page.locator("#reset").click()
        focus=page.locator("#focus-subject")
        old=await focus.get_attribute("aria-label")
        assert old and await focus.get_attribute("title")==old, "Missing focus button description"
        assert await focus.locator('svg[aria-hidden="true"]').count()==1, "Missing focus icon"
        if await page.locator("#language").count():
            await page.locator("#language").click()
            new=await focus.get_attribute("aria-label")
            assert new and new!=old and new==await focus.get_attribute("title"), "Focus description did not switch languages"
        assert not errors,errors
        return rows
    finally:
        page.remove_listener("pageerror",error)
        page.remove_listener("response",http)


async def run(args):
    args.out.mkdir(parents=True,exist_ok=True)
    sites=args.out/"package-sites";sites.mkdir(exist_ok=True)
    server=ThreadingHTTPServer(("127.0.0.1",0),functools.partial(QuietServer,directory=sites))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    npm=shutil.which("npm.cmd") or shutil.which("npm")
    failures=0
    try:
        async with async_playwright() as pw:
            browser=await pw.chromium.launch(args=["--enable-webgl","--enable-unsafe-swiftshader"])
            ctx=await browser.new_context(viewport={"width":920,"height":740},locale="zh-CN")
            await ctx.add_init_script(CLOCK)
            await ctx.add_init_script("""window.__THREE_DEVTOOLS__=new EventTarget();
            window.__THREE_DEVTOOLS__.addEventListener('observe',e=>{
                const r=e.detail;if(!r.isWebGLRenderer)return;
                const render=r.render.bind(r);r.render=(s,c)=>{
                    if(c.isPerspectiveCamera)window.activeCamera=c;return render(s,c);
                };
            });""")
            with (args.out/"packages.jsonl").open("w",encoding="utf-8") as log:
                for spec in sorted((ROOT/"skills").glob("*/SKILL.md")):
                    slug=spec.parent.name
                    row={"key":"skills:"+slug}
                    page=await ctx.new_page()
                    try:
                        content=urlopen(args.site.rstrip("/")+"/"+slug+".zip",timeout=30).read()
                        row["sha256"]=hashlib.sha256(content).hexdigest()
                        with zipfile.ZipFile(io.BytesIO(content)) as package:
                            assert package.testzip() is None
                            names=package.namelist()
                            for member in names:
                                path=Path(member)
                                assert not path.is_absolute() and ".." not in path.parts and path.parts[0]==slug
                            for file in ("SKILL.md","LICENSE","package.json","examples/index.html","prompts/en.md","prompts/zh.md"):
                                raw=package.read(slug+"/"+file)
                                assert raw and not (file.startswith("prompts/") and re.search(rb"\{\{[\w-]+\}\}",raw)),file
                            package.extractall(args.out/"extracted")
                        row["files"]=len(names)
                        source=args.out/"extracted"/slug
                        build=subprocess.run([npm,"run","build"],cwd=source,capture_output=True,timeout=100)
                        assert build.returncode==0,build.stderr.decode("utf-8",errors="replace")[-800:]
                        dist=source/"examples/dist"
                        shutil.copytree(dist,sites/slug,dirs_exist_ok=True)
                        row["controls"]=await check(page,"http://127.0.0.1:"+str(server.server_port)+"/"+slug+"/",slug)
                        row["ok"]=True
                    except Exception as exc:
                        failures+=1
                        row.update(ok=False,reason=str(exc)[:700])
                    finally:
                        await page.close()
                    log.write(json.dumps(row,ensure_ascii=False)+"\n");log.flush()
                    print(slug,row["ok"],row.get("reason",""),flush=True)
            await browser.close()
    finally:
        server.shutdown()
        server.server_close()
    return not failures


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site")
    parser.add_argument("--out",type=Path,default=ROOT/"Temp/full-audit")
    raise SystemExit(0 if asyncio.run(run(parser.parse_args())) else 1)
