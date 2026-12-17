"""Capture real detail canvases on the same animation tick, including WebGPU."""
import argparse
from detail_patterns import patterns
import base64
import io
import json
import runpy
from pathlib import Path
from urllib.parse import urlsplit

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument('base')
parser.add_argument('--out',type=Path,default=Path('docs/rendering/detail/routes'))
parser.add_argument('--patterns', action='store_true')
args = parser.parse_args()
assert urlsplit(args.base).hostname in ('localhost','127.0.0.1')
args.out.mkdir(exist_ok=True,parents=True)
capture = runpy.run_path('tools/capture-effect-covers.py')
seed = 'let seed=93716;Math.random=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;'
pbr = 'effects/?case=370fb8acb23259f4caa5be1688c09c93&collection=urp&lang=zh'
poses = {
    'gold': '',
    'blue': '&studio.surfacePreset=sample-1&strength=1&roughnessBias=-0.3&orbit=3,2,4',
    'ivory': '&studio.surfacePreset=sample-2&strength=0&roughnessBias=0.6&studio.model=cube&orbit=-3,3,4',
    'quinn': '&studio.model=quinn&strength=0.4&time=0.6&paused=1',
    'grade': '&studio.grid=65&studio.stageBrightness=0.5&toneHighlights=-0.3&toneShadows=0.2&studio.exposure=0.5',
}
if args.patterns:
    poses = {}
    for k,path in patterns.items():
        base = path+'&lang=zh'
        controls = {'hex':['&patternScale=0.25','&patternScale=3'],
                    'bands':['&surfaceLight=0.1','&surfaceLight=2'],
                    'dither':['&ditherStep=1','&ditherStep=8']}[k]
        poses[k] = base
        poses[k+'-min'] = base+'&strength=0&studio.model=cube&orbit=-3,3,4'+controls[0]
        poses[k+'-max'] = base+'&strength='+('5' if k=='dither' else '1')+'&orbit=3,2,4'+controls[1]
        poses[k+'-quinn'] = base+'&studio.model=quinn&paused=1&time=0.6'
else:
    poses = {k:pbr+v for k,v in poses.items()}
ready = """()=>{galleryStep(0);return document.documentElement.dataset.previewReady==='true'}"""
shot = """async()=> {
  await galleryComposited();
  document.dispatchEvent(new Event('studiolightchange'));
  galleryStep(1/60);
  const canvas=document.querySelector('#preview-stage[data-ready=true] canvas');
  return {route:canvas.dataset.rendererRoute,model:canvas.dataset.previewModel,src:canvas.toDataURL().split(',')[1]};
}"""

def compare(a,b):
    d = np.abs(a.astype(np.int16)-b)
    def similarity(x):return round(float(100*(1-x.mean()/255)),6)
    return dict(whole=similarity(d),center=similarity(d[135:405,320:640,:3]),
                floor=similarity(d[360:,:,:3]),
                tile=min(similarity(d[y:y+135,x:x+240,:3]) for y in range(0,540,135) for x in range(0,960,240)),over12=int((d.max(axis=2)>12).sum())),d

def run(browser):
    ctx = browser.new_context(viewport={'width':960,'height':540},device_scale_factor=1)
    ctx.add_init_script(capture['capture_layout'](960,540)+seed)
    page=ctx.new_page()
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)[:450]))
    page.on('console',lambda m:errors.append(m.text[:450]) if m.type=='error' else None)
    report={}
    for name,query in poses.items():
        for route in 'ABC':
            page.goto(args.base.rstrip('/')+'/'+query+'&pipeline='+route)
            page.wait_for_function(ready,polling=50,timeout=25000)
            result=page.evaluate(shot)
            if result['route']!=route or errors:
                raise RuntimeError((name,route,result['route'],errors,page.url))
            rgba=np.array(Image.open(io.BytesIO(base64.b64decode(result['src']))).convert('RGBA'))
            assert rgba.shape==(540,960,4) and rgba[:,:,:3].std()>5,(name,route,rgba.shape,rgba.std())
            if route=='A':reference=rgba
            data,delta=compare(reference,rgba)
            data['model']=result.get('model')
            print(name,route,data,flush=True)
            report[name+'-'+route]=data
            if args.patterns or name=='gold' or route=='C' or min(data['whole'],data['center'],data['floor'])<98:
                Image.fromarray(rgba).save(args.out/f'{name}-{route}.png')
                if route!='A':
                    Image.fromarray((8*delta[:,:,:3]).clip(0,255).astype('uint8')).save(args.out/f'{name}-{route}-diff.png')
    ctx.close()
    (args.out/'scores.json').write_text(json.dumps(report,indent=2)+'\n','utf8')
    failed=[k for k,v in report.items() if min(v['whole'],v['center'],v['floor'],v['tile'])<98]
    if failed:raise SystemExit('Review required: '+str(failed))

with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='msedge',args=['--enable-gpu'])
    try: run(browser)
    finally: browser.close()
