"""Smoke-test every material factory against a running Vite development server.

This catches draw-time driver errors such as a successfully linked empty fragment output.
"""
import argparse
import json
from pathlib import Path
from playwright.sync_api import sync_playwright
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('site',help='Vite development URL, including the project base path')
args=parser.parse_args()
base=args.site.rstrip('/')+'/'
ids=list(json.loads(Path('website/unity/shaders/index.json').read_text('utf8')))
with sync_playwright() as pw:
 b=pw.chromium.launch(args=['--use-angle=swiftshader','--enable-unsafe-swiftshader'])
 p=b.new_page(); p.goto(base)
 errors=[]
 p.on('pageerror',lambda m:errors.append(str(m)))
 p.on('console',lambda m:errors.append(m.text[:800]) if m.type=='error' else None)
 p.evaluate("""async base=>{
 window.T=await import((await (await fetch(base+'unity/shaders.ts')).text()).match(/import \\* as T from "([^"]+)"/)[1]);
 window.S=await import(base+'unity/shaders.ts');
 window.r=new T.WebGLRenderer({antialias:false,stencil:true,preserveDrawingBuffer:true});r.setSize(48,48);
 window.gl=r.getContext();window.scene=new T.Scene();window.cam=new T.PerspectiveCamera(45,1,.1,100);
 cam.position.z=3;cam.updateMatrixWorld();window.mesh=new T.Mesh(new T.SphereGeometry(1,8,6));
 scene.add(mesh);window.light=new T.DirectionalLight(0xffffff,1);light.position.set(1,2,3);scene.add(light);
 }""",base)
 failed=[];complete=0;diagnostics=[]
 for i in range(0,len(ids),12):
  result=p.evaluate("""async ids=>{const out=[];for(const id of ids){
   try{const m=await S.createUnityShaderMaterial({shaderGuid:id});if(!m)throw Error('Missing material');
   mesh.material=m;const a=await S.installUnityPasses(scene,new Map());a.update(cam,r);
   r.render(scene,cam);const pixel=new Uint8Array(4);gl.readPixels(24,24,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
   const error=gl.getError();if(error)out.push([id,error]);a.dispose();m.dispose();
   }catch(e){out.push([id,String(e)])}
  }return out;}""",ids[i:i+12]);failed+=result;complete+=len(ids[i:i+12])
  if errors:
   diagnostics.extend(errors);print('console',errors[:3],flush=True);errors=[]
  if complete%60==0: print('drawn',complete,flush=True)
 print('drawn',complete,'GL errors',failed,'browser errors',len(diagnostics),flush=True);b.close()
 if failed or diagnostics or not complete:raise SystemExit(1)
