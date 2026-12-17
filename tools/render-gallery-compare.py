"""Compare the live gallery with a separately served baseline on the same device."""
import base64, io,json,sys
from pathlib import Path
from playwright.sync_api import sync_playwright
import numpy as np
from PIL import Image
dest=Path(sys.argv[3] if len(sys.argv)>3 else "docs/rendering/results")
dest.mkdir(parents=True,exist_ok=True)
with sync_playwright() as pw:
    b=pw.chromium.launch(channel="msedge",args=["--enable-gpu"])
    pages=[]
    errors=[]
    for base in sys.argv[1:3]:
        page=b.new_page(viewport={'width':960,'height':540},device_scale_factor=1)
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(base.rstrip('/')+'/rainbow-black-hole/?lang=zh&capture=1&paused=1&backend=webgl2&time=0')
        page.wait_for_function("typeof window.__atlasCapture==='function' && document.documentElement.dataset.previewReady==='true'",timeout=90000)
        print(page.evaluate("()=>[location.href,document.querySelector('#demo-canvas')?.width,document.querySelector('#demo-canvas')?.height]"),flush=True)
        pages.append(page)
    def capture(page,t,size):
        data=page.evaluate("""async ([t,size])=>{
        await window.__atlasCapture(t,{size});
        return document.querySelector('#demo-canvas').toDataURL().split(',')[1];
        }""",[t,size])
        return np.asarray(Image.open(io.BytesIO(base64.b64decode(data))).convert("RGBA"))
    scores=[]
    for i,(t,size) in enumerate([(i/20,1) for i in range(201)]+[(t,size) for size in (.25,2) for t in (.56,3.5,8.74,9.2)]):
        a,c=[capture(page,t,size) for page in pages]
        assert np.std(a[:,:,:3])>1
        d=np.abs(a.astype(np.int16)-c)
        scores.append([t,size,round(100*(1-d.mean()/255),6),int(d.max()),int((d.max(axis=2)>12).sum())])
        if i in [70,175]:
            for name,arr in [('before',a),('after',c),('diff',(8*d[:,:,:3]).clip(0,255).astype(np.uint8))]:
                Image.fromarray(arr).save(dest/f'gallery-{i}-{name}.png')
        if i%25==0:print(i,scores[-1],flush=True)
    (dest/'gallery.json').write_text(json.dumps(dict(scores=scores,errors=errors),indent=1)+'\n')
    print(min(row[2] for row in scores),errors[:2])
    assert not errors and min(row[2] for row in scores)>=98
    b.close()
