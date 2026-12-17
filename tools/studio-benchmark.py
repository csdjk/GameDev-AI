"""Measure real gallery screens. Supply the same local production server for each build."""
import argparse
import asyncio
import json
import runpy
from pathlib import Path
from urllib.parse import urlsplit
from playwright.async_api import async_playwright

parser=argparse.ArgumentParser()
parser.add_argument('phase',choices=['baseline','candidate'])
parser.add_argument('url')
parser.add_argument('--case',action='append')
parser.add_argument('--gallery',action='store_true',help='Exercise all public keys eligible for this backend')
parser.add_argument('--resume',action='store_true',help='Skip complete rounds from this same frozen build')
parser.add_argument('--route',choices=['A','B','C'],default='A')
parser.add_argument('--frames',type=int,default=600)
parser.add_argument('--out',type=Path,default=Path('docs/rendering/studio'))
args=parser.parse_args()
assert urlsplit(args.url).hostname in ('localhost','127.0.0.1')
capture=runpy.run_path('tools/capture-effect-covers.py')
cases={'studio':'urp:370fb8acb23259f4caa5be1688c09c93',
       'ghost':'unity:84c859f4fb8689d448bd9285430aaca4',
       'fresnel':'unity:a1c244f88fd444c4c95f1b786eba11f7',
       'dissolve':'unity:b0c777880bfef7648945b2a35b7d7f4e',
       'sspr':'urp:a62cebadf619f404ba9cb38b4f852d03','ssr':'urp:d266159a58a21cd47bc749136d9ecc91',
       'grass':'urp:ad1a8d08174bcef4ebabbf60cfe8f8b3','fur':'urp:0a3479cbfb9b42679f099f9e2d773bb1',
       'wet':'urp:401f0a5809e790340a852c9f1388956e',
       'hex':'urp:eb3abc17cec24d04f89f46b1732968cf','bands':'urp:311d4afec92843c40b741fde59fb965d',
       'dither':'urp:609e5b049b26f504782c421a77a64493','particles':'skills:mesh-particles','rainbow':'skills:rainbow-black-hole'}
if args.gallery:
    catalog=json.loads(Path('docs/rendering/dependencies.json').read_text('utf8'))['rows']
    cases={r['key']:r['key'] for r in catalog if r['listing']=='public' and
           (args.route=='A' or args.route in r['desktopOptIn'])}
setup="""
window.wall=performance.now.bind(performance);
window.nextFrame=(()=>{const raf=requestAnimationFrame.bind(window);return ()=>new Promise(raf)})();
window.__THREE_DEVTOOLS__=new EventTarget();
window.renderers=[];
__THREE_DEVTOOLS__.addEventListener('observe',({detail:r})=>{
 if(r.isWebGLRenderer||r.isRenderer)renderers.push(r);
});
for(const name of ['bufferData','bufferSubData']){
 const orig=WebGL2RenderingContext.prototype[name];
 WebGL2RenderingContext.prototype[name]=function(...a){
   const src=a[name==='bufferData'?1:2];
   if(src?.byteLength){
     const stride=src.BYTES_PER_ELEMENT||1;
     stats.upload+=a[4]?a[4]*stride:src.byteLength-(a[3]||0)*stride;
   }
   return orig.apply(this,a);
 };
}
window.stats={upload:0,draws:0,triangles:0,compile:0,programs:0};
for(const name of ['drawArrays','drawElements','drawElementsInstanced','drawArraysInstanced','compileShader','linkProgram']){
 const orig=WebGL2RenderingContext.prototype[name];
 WebGL2RenderingContext.prototype[name]=function(...a){
   if(!name.startsWith('draw')){
     const start=wall();const ret=orig.apply(this,a);stats.compile+=wall()-start;
     if(name==='linkProgram')stats.programs++;
     return ret;
   }
   stats.draws++;
   if(a[0]===this.TRIANGLES)stats.triangles+=a[name.includes('Elements')?1:2]/3*(name.endsWith('Instanced')?a.at(-1):1);
   return orig.apply(this,a);
 };
}
"""
gpu_setup="""
const write=GPUQueue.prototype.writeBuffer;
GPUQueue.prototype.writeBuffer=function(buffer,offset,src,start=0,length){
 const stride=src.BYTES_PER_ELEMENT||1;
 stats.upload+=length===undefined?src.byteLength-start*stride:length*stride;
 return write.apply(this,arguments);
};
const pipelines=new WeakMap(),primitives=new WeakMap();
for(const key of ['createRenderPipeline','createRenderPipelineAsync']){
 const create=GPUDevice.prototype[key];
 GPUDevice.prototype[key]=function(desc){
   const start=wall(),p=create.call(this,desc);
   stats.compile+=wall()-start;stats.programs++;
   function remember(pipeline){pipelines.set(pipeline,desc.primitive?.topology||'triangle-list')}
   if(key.endsWith('Async'))p.then(remember);else remember(p);
   return p;
 };
}
const proto=GPURenderPassEncoder.prototype,select=proto.setPipeline;
proto.setPipeline=function(pipeline){
 primitives.set(this,pipelines.get(pipeline));return select.call(this,pipeline)
};
for(const key of ['draw','drawIndexed']){
 const draw=proto[key];
 proto[key]=function(...args){
   stats.draws++;
   if(primitives.get(this)==='triangle-list')stats.triangles+=args[0]*(args[1]??1)/3;
   return draw.apply(this,args);
 };
}
"""
measure="""async ([stage,n,route])=>{
 const canvas=document.querySelector(stage+' canvas');
 if(route!==(canvas.dataset.rendererRoute||'A'))throw Error('Wrong backend '+canvas.dataset.rendererRoute);
 const gl=route==='C'?null:canvas.getContext('webgl2');
 const ext=gl?.getExtension('EXT_disjoint_timer_query_webgl2'),info=gl?.getExtension('WEBGL_debug_renderer_info');
 function summary(v){v.sort((a,b)=>a-b);return v.length?[.5,.95,.99].map(p=>+v[Math.ceil(v.length*p)-1].toFixed(4)):null}
 function draw(){document.dispatchEvent(new Event('studiolightchange'));galleryStep(1/60)}
 for(let i=0;i<60;i++){await nextFrame();draw()}
 const uploads=[],cpu=[],interval=[],gpu=[],calls=[],triangles=[],pending=[];
 let previous=await nextFrame(),disjoint=false;
 function read(){
   if(!ext)return;
   if(gl.getParameter(ext.GPU_DISJOINT_EXT))disjoint=true;
   while(pending.length&&gl.getQueryParameter(pending[0],gl.QUERY_RESULT_AVAILABLE)){
     const q=pending.shift();gpu.push(gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6);gl.deleteQuery(q);
   }
 }
 for(let i=0;i<n;i++){
    const now=await nextFrame();interval.push(now-previous);previous=now;
    stats.upload=stats.draws=stats.triangles=0;
    const start=wall();draw();cpu.push(wall()-start);
    uploads.push(stats.upload);calls.push(stats.draws);triangles.push(stats.triangles);
 }
 // Separate GPU sample to keep timer queries out of the CPU interval.
 if(ext)for(let i=0;i<60;i++){
    await nextFrame();read();
    const q=gl.createQuery();gl.beginQuery(ext.TIME_ELAPSED_EXT,q);draw();gl.endQuery(ext.TIME_ELAPSED_EXT);pending.push(q);
 }
 for(let i=0;i<120&&pending.length;i++){await nextFrame();read()}
 for(const q of pending)gl.deleteQuery(q);
 if(!calls.every(Boolean)||gl?.isContextLost())throw Error('invalid redraw '+calls.filter(x=>!x).length);
 const r=renderers.find(r=>r.domElement===canvas);
 return {bufferUploadBytes:summary(uploads),memory:r?.info.memory??null,size:[canvas.width,canvas.height],device:info?gl.getParameter(info.UNMASKED_RENDERER_WEBGL):null,route,
 cpu:summary(cpu),interval:summary(interval),gpu:disjoint?null:summary(gpu),gpuSamples:disjoint?0:gpu.length,
 calls:summary(calls),triangles:summary(triangles),heap:performance.memory?.usedJSHeapSize};
}"""

async def main():
    dest=args.out if args.frames==600 else Path('Temp')
    dest.mkdir(exist_ok=True,parents=True)
    prefix='gallery-' if args.gallery else ''
    file=dest/(prefix+args.phase+('' if args.route=='A' else '-'+args.route)+'-timings.json')
    report=json.loads(file.read_text('utf8')) if (args.case or args.resume) and file.exists() else {}
    if args.gallery and args.resume:
        # A full run may follow a pilot run of the very same immutable build.
        pilots=dest/file.name.removeprefix("gallery-")
        if pilots.exists():
            for row in json.loads(pilots.read_text("utf8")).values():
                if row["frames"]==args.frames and row["key"] in cases and len(row["runs"])==3:
                    report[row["key"]]=row
    async with async_playwright() as pw:
        browser=await pw.chromium.launch(channel='msedge',args=['--enable-gpu'])
        for name in args.case or cases:
            case=cases[name]
            if args.resume and len(report.get(name,{}).get('runs',[]))==3:continue
            row=report[name]=dict(key=case,browser=browser.version,frames=args.frames,pacing='raf',cold=[],warm=[],runs=[])
            for sample in range(3):
                ctx=await browser.new_context(viewport={'width':960,'height':540},device_scale_factor=1)
                await ctx.add_init_script(setup+(gpu_setup if args.route=='C' else '')+capture['capture_layout'](960,540)+
                    'let seed=93716;Math.random=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;')
                page=await ctx.new_page()
                for kind in ['cold','warm']:
                    base=args.url.rstrip('/')+'/'
                    href=capture['default_url'](base,*case.split(':'))+'&pipeline='+args.route if args.route!='A' else None
                    stage=await capture['open_preview'](page,base,*case.split(':'),href=href)
                    actual = await page.locator(stage+' canvas').first.get_attribute('data-renderer-route')
                    # Older WebGL-only builds have no route marker. Never infer B or C.
                    assert (actual or 'A') == args.route, (case, args.route, actual)
                    row[kind].append(await page.evaluate('()=>({ready:wall(),compileSubmit:stats.compile,programs:stats.programs})'))
                row['runs'].append(await page.evaluate(measure,[stage,args.frames,args.route]))
                print(name,sample,row['runs'][-1],flush=True)
                await ctx.close()
            file.write_text(json.dumps(report,indent=2)+'\n','utf8')
        await browser.close()

asyncio.run(main())
