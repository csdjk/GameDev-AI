"""Compare production createStudio and the candidate Three.js node graph via local Vite."""
import argparse, base64, io, json
from pathlib import Path
from urllib.parse import urlsplit

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

cases = ['stage','fresnel','dissolve','particles','rainbow','pbr']
parser = argparse.ArgumentParser()
parser.add_argument('url')
parser.add_argument('cases',nargs='*')
parser.add_argument('--out',type=Path,default=Path('docs/rendering/studio/nodes'))
args = parser.parse_args()
if not set(args.cases) <= set(cases):
    parser.error('unknown case')
url=args.url.rstrip('/')+'/'
assert urlsplit(url).hostname in ('localhost','127.0.0.1')
out=args.out
out.mkdir(parents=True,exist_ok=True)
report={}
repeat={}
errors=[]
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='msedge',args=['--enable-gpu'])
    page=browser.new_page(viewport=dict(width=960,height=540),device_scale_factor=1)
    page.on('pageerror',lambda e:errors.append(str(e)[:300]))
    def log(m):
        if m.type=='warning': print(m.text[:190],flush=True)
        if m.type=='error' or 'not supported' in m.text:
            print(m.text[:350],flush=True)
            errors.append(m.text[:350])
    page.on('console',log)
    page.goto(url+'render-lab/?studio=1')
    page.evaluate("async()=>{await lab.ready;if(!lab.integration)throw Error('Missing project studio')}")
    for case in args.cases or cases:
        results={}
        for route in 'ABC':
            page.evaluate("""async ([r,id])=>{
              Object.assign(lab.state,lab.defaults);
              await lab.load(r,id,960,540,false);
              if(lab.device.route!==r)throw Error('unexpected fallback');
            }""",[route,case])
            page.evaluate("()=>lab.draw()")
            results[route]=[]
            for i,state in enumerate([[3.5,.22,.5],[1.2,-.88,.05],[8.8,1.15,.95]]):
                encoded=page.evaluate("""async values=>{
                  const copy=document.createElement('canvas');copy.width=960;copy.height=540;
                  [lab.state.time,lab.state.angle,lab.state.amount]=values;
                  const sample=async()=>{
                    await new Promise(requestAnimationFrame);
                    lab.draw();
                    copy.getContext('2d').drawImage(document.querySelector('canvas'),0,0);
                    return copy.toDataURL().split(',')[1];
                  };
                  return [await sample(),await sample(),await sample()];
                }""",state)
                first,second,arr=[np.asarray(Image.open(io.BytesIO(base64.b64decode(data))).convert('RGBA')) for data in encoded]
                def score(a):return round(float(100*(1-a.mean()/255)),5)
                repeat[f'{case}-{route}-{i}']=[score(np.abs(image.astype(np.int16)-arr)) for image in (first,second)]
                if min(repeat[f'{case}-{route}-{i}'])<99.99: print('transition',case,route,i,repeat[f'{case}-{route}-{i}'],flush=True)
                assert arr[:,:,:3].std()>2,(route,case,i,errors)
                if i==0:Image.fromarray(arr).save(out/f'{case}-{route}.png')
                results[route].append(arr)
                if route!='A':
                    d=np.abs(results['A'][i].astype(np.int16)-arr)
                    if i==0:Image.fromarray((8*d[:,:,:3]).clip(0,255).astype('uint8')).save(out/f'{case}-diff-{route}.png')
                    report[f'{case}-{route}-{i}']=dict(state=state,score=score(d),center=score(d[135:405,320:640,:3]),
                        floor=score(d[360:,:,:3]),over12=int((d.max(axis=2)>12).sum()))
            page.evaluate('()=>lab.release()')
            print(case,route,report.get(f'{case}-{route}-0'),flush=True)
        (out/'scores.json').write_text(json.dumps(dict(data=report,repeat=repeat,errors=errors),indent=1)+'\n','utf8')
    browser.close()
    assert not errors,errors[:2]
    assert min(v[-1] for v in repeat.values())>=99.99, 'unstable repeated draw'
    assert min(min(v[k] for k in ['score','center','floor']) for v in report.values())>=98, 'review visual differences'
