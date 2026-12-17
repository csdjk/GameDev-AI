"""Replay the animated gallery emitter. Compare original and candidate without time jumps."""
import io,base64,sys,json
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
from PIL import Image
import numpy as np

out=Path(sys.argv[3] if len(sys.argv)>3 else 'docs/rendering/studio/particles')
route=sys.argv[4] if len(sys.argv)>4 else 'A'
assert route in ('A','B','C')
out.mkdir(exist_ok=True,parents=True)
errors=[]
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='msedge',args=['--enable-gpu'])
    pages=[]
    for url in sys.argv[1:3]:
        assert urlsplit(url).hostname in ('localhost','127.0.0.1')
        page=browser.new_page(viewport=dict(width=960,height=540),device_scale_factor=1)
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('console',lambda m:errors.append(m.text[:200]) if m.type=='error' or 'Shader Error' in m.text or 'GL_INVALID' in m.text else None)
        page.add_init_script("""
        window.upload=0;
        const original=WebGL2RenderingContext.prototype.bufferSubData;
        WebGL2RenderingContext.prototype.bufferSubData=function(target,offset,data,start=0,length){
          upload+=(length||data.length-start)*data.BYTES_PER_ELEMENT;
          return original.apply(this,arguments)
        };
        """)
        page.goto(url.rstrip('/')+'/mesh-particles/?lang=zh&capture=1&paused=1&time=0&compare=0&pipeline='+('A' if not pages else route))
        page.wait_for_function("typeof window.__atlasCapture==='function' && document.documentElement.dataset.previewReady==='true'",timeout=60000)
        if pages and route!='A':
            assert page.locator('#demo-canvas').get_attribute('data-renderer-route')==route, (page.url,errors[:2])
        pages.append(page)
    scores=[]
    assert len(pages)==2
    states={0:{'count':4200,'trails':True},81:{'count':400,'lifetime':.3,'spread':0,'showMesh':False},
            101:{'count':8000,'lifetime':4,'spread':2,'speed':2,'showMesh':True},145:{'trails':False},
            165:{'trails':True,'speed':0},175:{'speed':1,'count':4200,'lifetime':1.8,'spread':.8}}
    for i in range(int(sys.argv[5]) if len(sys.argv)>5 else 201):
        frames=[];uploads=[]
        for page in pages:
            encoded,n=page.evaluate("""async ([i,p])=>{
             window.upload=0;
             await __atlasCapture(i/20,p);
             return [document.querySelector('#demo-canvas').toDataURL().split(',')[1],upload];
            }""",[i,states.get(i)])
            frames.append(np.asarray(Image.open(io.BytesIO(base64.b64decode(encoded))).convert("RGBA")))
            uploads.append(n)
        a,b=frames
        assert a.shape==(540,960,4) and a[:,:,:3].std()>2
        d=np.abs(a.astype(np.int16)-b)
        scores.append([i,round(100*(1-d.mean()/255),6),round(100*(1-d[135:405,320:640,:3].mean()/255),6),
                       int(d.max()),int((d.max(axis=2)>12).sum()),*uploads])
        if errors: raise RuntimeError(errors[:3])
        if i in [1,48,137]:
            for tag,img in [('before',a),('after',b),('diff',(8*d[:,:,:3]).clip(0,255).astype('uint8'))]:
                Image.fromarray(img).save(out/f'{i}-{tag}.png')
        if i%40==0:print(scores[-1],flush=True)
    (out/'cycle.json').write_text(json.dumps(dict(states=states,scores=scores,errors=errors),indent=1)+'\n','utf8')
    assert not errors and min(min(s[1:3]) for s in scores)>=98
    browser.close()
