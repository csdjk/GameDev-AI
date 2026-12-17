"""Compare the submitted canvas after rendering. Opaque RGBA8, no UI or rescaling."""
import base64, io, json, sys
from pathlib import Path
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
url=sys.argv[1]
out=Path('docs/rendering/results')
out.mkdir(parents=True,exist_ok=True)
errors=[]
def save(name,data):
    (out/(name+'.json')).write_text(json.dumps(data,indent=1,ensure_ascii=False)+'\n',encoding='utf-8')
def capture(page,state):
    data=page.evaluate("""s=>{
      Object.assign(lab.state,lab.defaults,s);
      const source=lab.device.renderer.domElement;
      const copy=document.createElement('canvas');copy.width=source.width;copy.height=source.height;
      lab.draw();copy.getContext('2d').drawImage(source,0,0);
      return copy.toDataURL().split(',')[1];
    }""",state)
    return np.array(Image.open(io.BytesIO(base64.b64decode(data))).convert('RGBA'))
def compare(a,b,path=None):
    delta=np.abs(a.astype(np.int16)-b)
    if path: Image.fromarray((delta[:,:,:3]*8).clip(0,255).astype(np.uint8)).save(out/path)
    h,w=a.shape[:2]
    roi=delta[h//4:3*h//4,w//3:2*w//3,:3]
    return [round(100*(1-delta.mean()/255),5),round(100*(1-roi.mean()/255),5),int(delta.max()),int((delta.max(axis=2)>12).sum())]
def prepare(p,route,id,w=960,h=540):
    result=p.evaluate('([r,id,w,h])=>lab.load(r,id,w,h)',[route,id,w,h])
    assert result['route']==route,result
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='msedge',args=['--enable-gpu'])
    pages=[]
    for r in 'ABC':
        p=browser.new_page(viewport=dict(width=1440,height=900),device_scale_factor=1)
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.on('console',lambda m:errors.append(m.text[:500]) if m.type=='error' and '404' not in m.text else None)
        p.goto(url+'?route='+r)
        p.evaluate('async()=>await lab.ready')
        pages.append(p)
    results={}
    states={'default':{},'left':{'angle':-1.05,'time':.5},'right':{'angle':1.35,'time':8.5},'min':{'amount':0},'max':{'amount':1},'depth':{'depth':True},'direct':{'post':False,'reflection':False},'noMirror':{'reflection':False}}
    for id in ['stage','fresnel','dissolve','particles','rainbow']:
        for w,h in [(960,540),(1920,1080)]:
            for p,r in zip(pages,'ABC'):prepare(p,r,id,w,h)
            for tag,state in states.items():
                key=f'{id}-{w}-{tag}'
                keep=w==960 and (tag=='default' or id=='stage' and tag=='depth' or id=='particles' and tag=='direct')
                images=[capture(p,state) for p in pages]
                assert all(np.std(a[:,:,:3])>1 for a in images),key
                if keep:
                    for a,r in zip(images,'ABC'):Image.fromarray(a).save(out/(key+'-'+r+'.png'))
                results[key]={'AA':compare(images[0],capture(pages[0],state))}
                for a,r in zip(images[1:],'BC'):
                    results[key][r]=compare(images[0],a,key+'-diff-'+r+'.png' if keep else None)
            for tag in ['default','depth']:
                key=f'{id}-{w}-{tag}'
                for p,r in zip(pages[1:],'BC'):
                    explicit=capture(p,states[tag])
                    graph=capture(p,dict(states[tag],graph=True))
                    results[key][r+'-graph-vs-quad']=compare(explicit,graph)
            save('visual',results)
            print(id,w,min((v[r][0],k,r,v[r][1]) for k,v in results.items() if k.startswith(id) for r in 'BC'),flush=True)
    for p,r in zip(pages,'ABC'):prepare(p,r,'rainbow')
    cycle=[]
    for i in range(201):
        a,b,c=[capture(p,{'time':i/20}) for p in pages]
        cycle.append([i/20,compare(a,b),compare(a,c)])
    save('cycle',cycle)
    save('visual-errors',errors)
    browser.close()
    if errors:raise RuntimeError(errors[:2])
