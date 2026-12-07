"""Render every LearnURP case through the shared WebGL2 studio in a Vite dev server."""
import argparse
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("site", help="Vite development URL with base path")
args = parser.parse_args()
base = args.site.rstrip("/") + "/"

with sync_playwright() as pw:
    browser = pw.chromium.launch(args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    page = browser.new_page()
    fixture = base + "__learnurp_draw__.html"
    page.route(fixture, lambda route: route.fulfill(content_type="text/html", body="<!doctype html><title>WebGL verification</title>"))
    page.goto(fixture)
    page.evaluate("""async base => {
      const source = await (await fetch(base+'urp/effects.ts')).text();
      const engine = source.match(/import \\* as T from "([^"]+)"/)[1];
      const T = await import(engine);
      const {createStudio,createStudioCamera} = await import(base+'catalog/studio.ts');
      const {createUrpEffect} = await import(base+'urp/effects.ts');
      const {urpEntries} = await import(base+'urp/catalog.ts');
      const renderer = new T.WebGLRenderer({preserveDrawingBuffer:true, antialias:false, stencil:true});
      renderer.setPixelRatio(1); renderer.setSize(96,72);
      const gl = renderer.getContext();
      let itemId, issues=[];
      renderer.debug.onShaderError = (gl,p,vs,fs) => issues.push([itemId, gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs), gl.getProgramInfoLog(p)]);
      const scene = new T.Scene(), camera = createStudioCamera();
      camera.aspect=96/72;camera.position.set(2.3,1.25,3.1);camera.lookAt(0,0,0);camera.updateProjectionMatrix();camera.updateMatrixWorld();
      const studio=createStudio(renderer,scene,camera,'qa'); studio.resize(96,72);
      window.verify = i => {
        let item=urpEntries[i], demo; itemId=item.id; issues=[];
        try {
          demo=createUrpEffect({scene,camera,renderer,setPostEffect:studio.setPostEffect},item);
          studio.attachSubject([demo.orbitAnchor]);
          for (let frame=0; frame<(item.kernel==='taa'?3:1); frame++) {
            demo.set({strength:.71,speed:1});demo.update(.37+frame*.016);
            studio.render();
          }
          const pixel=new Uint8Array(4);
          gl.readPixels(48,36,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
          const err=gl.getError();if(err!==gl.NO_ERROR)issues.push([item.id,"GL error",err]);
        } catch(err) { issues.push([item.id, item.title.en, String(err),err.stack]); }
        finally { if(demo) demo.dispose(); }
        return issues;
      };
      window.caseCount=urpEntries.length;
    }""", base)
    failures=[]
    n=page.evaluate("caseCount")
    for start in range(0,n,8):
        cases=page.evaluate("r=>Array.from({length:r[1]-r[0]},(_,i)=>verify(r[0]+i)).flat()", [start,min(start+8,n)])
        failures.extend(cases)
        print(f"Drawn {min(start+8,n)}/{n}; failures {len(failures)}", flush=True)
        if cases: print(str(cases)[:3500],flush=True)
    browser.close()
    raise SystemExit(bool(failures))
