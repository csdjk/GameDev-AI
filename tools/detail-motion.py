"""Compare live multi-step camera paths, diagnostic views and input costs against the frozen build."""
import asyncio, base64, io, json, runpy, sys
from pathlib import Path
from urllib.parse import urlsplit
import numpy as np
from PIL import Image
from playwright.async_api import async_playwright

sites=[url.rstrip('/')+'/' for url in sys.argv[1:3]]
assert len(sites)==2 and all(urlsplit(url).hostname in ('127.0.0.1','localhost') for url in sites)
out=Path(sys.argv[3] if len(sys.argv)>3 else 'docs/rendering/detail/motion')
out.mkdir(parents=True,exist_ok=True)
capture=runpy.run_path('tools/capture-effect-covers.py')
cases={
 'sspr':'urp:a62cebadf619f404ba9cb38b4f852d03',
 'ssr':'urp:d266159a58a21cd47bc749136d9ecc91',
 'wet':'urp:401f0a5809e790340a852c9f1388956e',
 'water':'urp:1c63621284afaba4ebbec15e954feaa9',
 'fur':'urp:0a3479cbfb9b42679f099f9e2d773bb1',
 'grass':'urp:ad1a8d08174bcef4ebabbf60cfe8f8b3',
 'fresnel':'unity:a1c244f88fd444c4c95f1b786eba11f7',
 'dissolve':'unity:b0c777880bfef7648945b2a35b7d7f4e',
}
probe="""
let seed=93716;Math.random=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
window.cost={draws:0,sub:0,buffer:0};
for(const name of ['drawArrays','drawElements','drawElementsInstanced','drawArraysInstanced','bufferData','bufferSubData']){
 const orig=WebGL2RenderingContext.prototype[name];
 WebGL2RenderingContext.prototype[name]=function(...a){
   if(name==='bufferData')cost.buffer+=a[1]?.byteLength??0;
   else if(name==='bufferSubData')cost.sub+=(a[4]||a[2].length-(a[3]||0))*a[2].BYTES_PER_ELEMENT;
   else cost.draws++;
   return orig.apply(this,a)
 };
}
"""
draw="""async ([stage,name,i])=>{
 const canvas=document.querySelector(stage+' canvas');
 const control=(suffix,value)=>{
   const el=document.querySelector('[data-key="'+name+suffix+'"]');
   if(!el)throw Error(name+suffix);
   el.value=value;
   for(const type of ['input','change'])el.dispatchEvent(new Event(type,{bubbles:true}));
 };
 if(name==='sspr'||name==='ssr'){
   if(i===1)control('View','rawCoverage');
   if(i===2)control('Quality','low');
   if(i===3)control('Quality','ultra');
   if(i===4)control('View','coverage');
   if(i===5)control('View','composite');
 }
 document.dispatchEvent(new Event('studiolightchange'));
 for(let j=0;j<8;j++)galleryStep(1/60);
 const result={...cost,image:canvas.toDataURL().split(',')[1]};
 window.cost={draws:0,sub:0,buffer:0};
 return result;
}"""
async def run(browser,name,key,base):
    ctx=await browser.new_context(viewport={'width':960,'height':540},device_scale_factor=1)
    await ctx.add_init_script(capture['capture_layout'](960,540)+probe)
    page=await ctx.new_page()
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda m:errors.append(m.text[:250]) if m.type=='error' else None)
    family,k=key.split(':')
    href=capture['default_url'](base,family,k)
    if name=='fur':href+='&studio.model=quinn'
    stage=await capture['open_preview'](page,base,family,k,href)
    result=[]
    if name=='grass':await page.keyboard.down('w')
    for i in range(12):
        if i in [1,4,6] and name in ('wet','water'):await page.mouse.click(452+8*i,320)
        if i in (2,7,10) and name not in ('sspr','ssr'):
            await page.mouse.move(460,295)
            await page.mouse.down(button='right' if name=='grass' else 'left')
            await page.mouse.move(490+7*i,312,steps=4)
            await page.mouse.up(button='right' if name=='grass' else 'left')
        data=await page.evaluate(draw,[stage,name,i])
        pixels=np.array(Image.open(io.BytesIO(base64.b64decode(data.pop('image')))).convert('RGBA'))
        assert pixels.shape==(540,960,4) and pixels[:,:,:3].std()>1 and data['draws']>0,(name,i,errors,data)
        result.append((pixels,data))
    await ctx.close()
    if errors:raise RuntimeError((name,errors[:2]))
    return result

async def main():
    report={}
    async with async_playwright() as pw:
        browser=await pw.chromium.launch(channel='msedge',args=['--enable-gpu'])
        for name,key in cases.items():
            if len(sys.argv)>4 and name not in sys.argv[4:]:continue
            rows=[]
            before,after=[await run(browser,name,key,url) for url in sites]
            for i,((a,old),(b,new)) in enumerate(zip(before,after)):
                d=np.abs(a.astype(np.int16)-b)
                score=lambda x:round(float(100*(1-x.mean()/255)),6)
                rows.append(dict(step=i,whole=score(d),center=score(d[135:405,320:640,:3]),
                                 floor=score(d[360:,:,:3]),max=int(d.max()),before=old,after=new))
            worst=min(rows,key=lambda r:min(r['whole'],r['center'],r['floor']))
            index=worst['step']
            a=before[index][0];b=after[index][0]
            if worst['max']>12:
                for tag,img in [('before',a),('after',b),('diff',(8*np.abs(a[:,:,:3].astype(np.int16)-b[:,:,:3])).clip(0,255).astype('uint8'))]:
                    Image.fromarray(img).save(out/f'{name}-{tag}.png')
            print(name,worst,flush=True)
            report[name]=rows
            (out/'motion.json').write_text(json.dumps(report,indent=1)+'\n','utf8')
        await browser.close()
    assert all(min(r['whole'],r['center'],r['floor'])>=98 for rows in report.values() for r in rows)
asyncio.run(main())
