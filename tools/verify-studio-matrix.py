"""Run before and after a studio change. Freeze gallery time and compare all registered routes."""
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
parser.add_argument('phase', choices=['baseline', 'candidate'])
parser.add_argument('url')
parser.add_argument('--jobs', type=int, default=3)
parser.add_argument('--key', action='append')
parser.add_argument('--root', type=Path, default=Path('Temp/studio-matrix'))
parser.add_argument('--out', type=Path, default=Path('docs/rendering/studio'))
parser.add_argument('--extended', action='store_true', help='Record controls, resource counts, motion, orbit and range probes')
args = parser.parse_args()
assert urlsplit(args.url).hostname in ('127.0.0.1', 'localhost')
root = args.root
out = args.out
out.mkdir(exist_ok=True, parents=True)
capture = runpy.run_path('tools/capture-effect-covers.py')
keys = sorted(json.loads(Path('website/content/preview-media.json').read_text('utf8')))
hidden = set(json.loads(Path('website/content/gallery-curation.json').read_text('utf8'))['hidden'])
phase = root / args.phase
phase.mkdir(exist_ok=True, parents=True)
index = phase / 'index.json'
report = json.loads(index.read_text('utf8')) if args.key and index.exists() else {}
reference = json.loads((root / 'baseline/index.json').read_text('utf8')) if args.phase == 'candidate' else {}
setup = """
(() => {
 let seed=93716;
 Math.random=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
 const tracked=['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced','createTexture','createFramebuffer','createProgram'];
 window.submissions={};
 for(const name of tracked){
   const original=WebGL2RenderingContext.prototype[name];
   WebGL2RenderingContext.prototype[name]=function(...args){
     submissions[name]=(submissions[name]||0)+1;
     return original.apply(this,args);
   }
 }
})();
"""

extended_setup = """
window.__THREE_DEVTOOLS__=new EventTarget();
window.renderers=[];
__THREE_DEVTOOLS__.addEventListener('observe',({detail:r})=>{
 if(r.isWebGLRenderer||r.isRenderer)renderers.push(r);
});
for(const name of ['bufferData','bufferSubData','deleteProgram','deleteFramebuffer','deleteTexture']){
 const orig=WebGL2RenderingContext.prototype[name];
 WebGL2RenderingContext.prototype[name]=function(...a){
   submissions[name]=(submissions[name]||0)+1;
   if(name.startsWith('buffer')){
     const i=name==='bufferData'?1:2, src=a[i];
     if(src?.byteLength){
       const stride=src.BYTES_PER_ELEMENT||1;
       const size=a[4]?a[4]*stride:src.byteLength-(a[3]||0)*stride;
       submissions.uploadBytes=(submissions.uploadBytes||0)+size;
     }
   }
   return orig.apply(this,a);
 };
}
"""
inspect = """stage=>{
 const canvas=document.querySelector(stage+' canvas');
 const renderer=renderers.find(r=>r.domElement===canvas);
 const inputs=[...document.querySelectorAll('input,select')].filter(i=>
   /^control-|^parameter-slider-/.test(i.id)||i.closest('#controls,#fields'));
 window.testRange=inputs.find(i=>i.type==='range'&&!i.disabled&&i.min&&i.max&&i.min!==i.max);
 return {parameters:inputs.filter(i=>['range','checkbox','select-one','color'].includes(i.type))
    .map(i=>[i.id||i.name,i.type,i.value,i.min,i.max,i.checked]),
    layout:canvas.dataset.effectLayout, range:testRange?.id,route:canvas.dataset.rendererRoute,renderers:renderers.length,
    memory:renderer?.info.memory,programs:renderer?.info.programs?.length,
    scene:canvas.dataset.environmentActive, title:document.title};
}"""

def compare(file, content):
    (phase/file).write_bytes(content)
    if args.phase!='candidate':return {}
    before=np.asarray(Image.open(root/'baseline'/file).convert('RGB'),dtype=np.int16)
    after=np.asarray(Image.open(phase/file).convert('RGB'),dtype=np.int16)
    delta=np.abs(after-before)
    h,w=delta.shape[:2]
    def score(d):return round(100*(1-d.mean()/255),6)
    diff=root/'diff'
    diff.mkdir(exist_ok=True)
    Image.fromarray((delta*8).clip(0,255).astype('uint8')).save(diff/file,compress_level=1)
    regions=[delta[i*h//4:(i+1)*h//4,j*w//4:(j+1)*w//4] for i in range(4) for j in range(4)]
    return {'rgb':score(delta),'floor':score(delta[2*h//3:]),'tile':min(map(score,regions)),
            'subject':score(delta[h//4:3*h//4,w//3:2*w//3]),'peak':int(delta.max())}

async def probes(page,stage,file,content):
    results={'start':compare(file,content)}
    for name in ('motion','orbit','min','max'):
        if name=='orbit':
            await page.mouse.move(450,260)
            await page.mouse.down()
            await page.mouse.move(575,303,steps=4)
            await page.mouse.up()
        frame=await page.evaluate("""([stage,name])=>{
          if(name==='min'||name==='max'){
            if(!testRange?.isConnected)return null;
            testRange.value=testRange[name];
            for(const type of ['input','change'])testRange.dispatchEvent(new Event(type,{bubbles:true}));
          }
          for(let i=0;i<(name==='motion'?18:4);i++)galleryStep(1/30);
          return document.querySelector(stage+' canvas').toDataURL().split(',')[1];
        }""",[stage,name])
        if frame:results[name]=compare(name+'-'+file,base64.b64decode(frame))
    return results

async def check(ctx, key):
    family, name = key.split(':')
    errors = []
    page = await ctx.new_page()
    page.on('pageerror', lambda e: errors.append(str(e)[:250]))
    page.on('console', lambda m: errors.append(m.text[:250]) if m.type == 'error' and ('Shader Error' in m.text or 'GL_INVALID' in m.text) else None)
    try:
        # Hidden Unity lessons can still play through their legacy direct links.
        if family == 'skills' and key in hidden:
            await page.goto(capture['default_url'](args.url.rstrip('/')+'/', family, name))
            await page.wait_for_url('**/*unlisted=1*#catalog', timeout=8000)
            if errors: raise ValueError(errors)
            if args.phase=='candidate' and reference.get(key,{}).get('redirect')!='unlisted':
                raise ValueError('New redirect for an existing route')
            return {'redirect': 'unlisted'}
        stage = await capture['open_preview'](page, args.url.rstrip('/') + '/', family, name)
        data = await page.evaluate("""selector=>{
          const canvas=document.querySelector(selector+' canvas');
          const initial={...submissions};
          window.submissions={};
          for(let i=0;i<5;i++)galleryStep(1/60);
          return {width:canvas.width,height:canvas.height,initial,step:submissions,
            pipeline:canvas.dataset.blackHoleBackend||canvas.dataset.previewRuntime,
            image:canvas.toDataURL().split(',')[1]};
        }""",stage)
        file = key.replace(':','-')+'.png'
        content = base64.b64decode(data.pop('image'))
        (phase/file).write_bytes(content)
        pixels = np.array(Image.open(io.BytesIO(content)).convert('RGBA'))
        data['std']=round(float(pixels[:,:,:3].std()),3)
        if args.extended:
            data.update(await page.evaluate(inspect,stage))
            data['frames']=await probes(page,stage,file,content)
            if args.phase=='candidate':
                if data.get('parameters')!=reference[key].get('parameters'):errors.append('Control defaults changed')
                if data['frames'].keys()!=reference[key]['frames'].keys():errors.append('Probe count changed')
                data['minimum']=min(v[k] for v in data['frames'].values() for k in ('rgb','floor','tile','subject'))
        if errors: data['errors']=errors[:3]
        if args.phase=='candidate':
            before = np.array(Image.open(root/'baseline'/file).convert('RGBA'))
            if pixels.shape != before.shape: raise ValueError(f'size changed {before.shape} -> {pixels.shape}')
            delta = np.abs(before.astype(np.int16)-pixels)
            h,w=delta.shape[:2]
            data['score']=round(100*(1-delta.mean()/255),6)
            data['center']=round(100*(1-delta[h//4:3*h//4,w//3:2*w//3,:3].mean()/255),6)
            data['over12']=int((delta.max(axis=2)>12).sum())
            data['max']=int(delta.max())
            data['before']=reference[key]['step']
            if min(data['score'],data['center'])<98 or data['over12']:
                review=out/'review'
                review.mkdir(parents=True,exist_ok=True)
                Image.fromarray(before).save(review/('before-'+file))
                Image.fromarray(pixels).save(review/('after-'+file))
                Image.fromarray((8*delta[:,:,:3]).clip(0,255).astype('uint8')).save(review/('diff-'+file))
        return data
    finally:
        await page.close()

async def main():
    queue = list(args.key or keys)
    assert all(k in keys for k in queue)
    async with async_playwright() as pw:
        browser=await pw.chromium.launch(channel='msedge', args=['--enable-gpu'])
        async def worker():
            ctx=await browser.new_context(viewport={'width':960,'height':540},device_scale_factor=1)
            await ctx.add_init_script(capture['capture_layout'](960,540)+setup+(extended_setup if args.extended else ""))
            while queue:
                key=queue.pop(0)
                try:
                    result=await check(ctx,key)
                except Exception as exc:
                    result={'errors':[str(exc).splitlines()[0][:300]]}
                report[key]=result
                print(len(report),key,result.get('score',''),result.get('center',''),result.get('errors',''),flush=True)
                index.write_text(json.dumps(report,sort_keys=True,indent=1)+'\n','utf8')
            await ctx.close()
        await asyncio.gather(*(worker() for _ in range(args.jobs)))
        await browser.close()
    if args.phase=='candidate' and set(report)==set(keys):
        (out/'gallery.json').write_text(index.read_text('utf8'),'utf8')
    bad=[k for k,v in report.items() if v.get('errors') or min(v.get('score',100),v.get('center',100),v.get('minimum',100))<98]
    if bad:raise SystemExit(f'Review required: {bad}')

asyncio.run(main())
