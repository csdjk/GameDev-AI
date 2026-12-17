"""Check real gallery entries against the reference server using the gallery capture clock."""
import asyncio,base64,io,json,runpy,sys
from pathlib import Path
from PIL import Image
import numpy as np
from playwright.async_api import async_playwright
helper=runpy.run_path('tools/capture-effect-covers.py')
out=Path(sys.argv[3] if len(sys.argv)>3 else 'docs/rendering/results')
out.mkdir(exist_ok=True,parents=True)
entries={
    'fresnel':('unity','a1c244f88fd444c4c95f1b786eba11f7'),
    'dissolve':('unity','b0c777880bfef7648945b2a35b7d7f4e'),
    'particles':('skills','mesh-particles'),
    'stage':('urp','370fb8acb23259f4caa5be1688c09c93'),
    'post':('urp','18868216aa4d9524784df7ef8823a887'),
    'ssr':('urp','d266159a58a21cd47bc749136d9ecc91'),
    'sspr':('urp','a62cebadf619f404ba9cb38b4f852d03'),
}
async def main():
    report={}
    errors=[]
    async with async_playwright() as pw:
        browser=await pw.chromium.launch(channel='msedge',args=['--enable-gpu'])
        ctx=await browser.new_context(viewport=dict(width=960,height=540),device_scale_factor=1)
        await ctx.add_init_script(helper['capture_layout'](960,540))
        for name,(family,key) in entries.items():
            frames=[]
            for base in sys.argv[1:3]:
                page=await ctx.new_page()
                page.on('pageerror',lambda e:errors.append(str(e)))
                try:
                    stage=await helper['open_preview'](page,base.rstrip('/')+'/',family,key)
                    data=await page.evaluate("""selector=>{
                     for(let i=0;i<30;i++)galleryStep(1/60);
                     return document.querySelector(selector+' canvas').toDataURL().split(',')[1]
                    }""",stage)
                    pixels=np.asarray(Image.open(io.BytesIO(base64.b64decode(data))).convert('RGBA'))
                    assert pixels[:,:,:3].std()>1
                    frames.append(pixels)
                finally:await page.close()
            a,b=frames
            d=np.abs(a.astype(np.int16)-b)
            for tag,arr in [('before',a),('after',b),('diff',(d[:,:,:3]*8).clip(0,255).astype(np.uint8))]:
                Image.fromarray(arr).save(out/f'gallery-{name}-{tag}.png')
            report[name]=dict(key=family+':'+key,size=list(a.shape),score=100*(1-d.mean()/255),max=int(d.max()),pixels=int((d.max(axis=2)>12).sum()))
            print(name,report[name],flush=True)
            (out/'gallery-smoke.json').write_text(json.dumps(dict(results=report,errors=errors),indent=1)+'\n')
        await browser.close()
    assert not errors and min(v['score'] for v in report.values())>=98
asyncio.run(main())
