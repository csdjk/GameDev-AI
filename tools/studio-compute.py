import json, math, sys
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

url=sys.argv[1].rstrip('/')+'/'
assert urlsplit(url).hostname in ('localhost','127.0.0.1')
out=Path(sys.argv[2] if len(sys.argv)>2 else 'docs/rendering/studio')
out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='msedge',args=['--enable-gpu'])
    page=browser.new_page()
    page.route('**/render-lab/main.ts*',lambda route:route.fulfill(content_type='text/javascript',body=''))
    page.goto(url+'render-lab/')
    errors=[]
    def message(m):
        if m.type in ['warning','error']: print(m.text[:320],flush=True)
        if m.type=='error':errors.append(m.text[:320])
    page.on('console',message)
    page.on('pageerror',lambda e:errors.append(str(e)))
    runs=[]
    for count in [4200,8000]:
        for i in range(3):
            row=page.evaluate("async n=>(await import('./particle-compute.ts')).measureBirths(n)",count)
            print(row,flush=True)
            assert row['checks']==11*count and all(math.isfinite(row[k]) for k in ['maxPositionError','maxNormalError'])
            assert row['birthMismatches']==0 and max(row['maxPositionError'],row['maxNormalError'])<1e-5,row
            runs.append(row)
    assert not errors,errors[:1]
    (out/'compute.json').write_text(json.dumps(dict(browser=browser.version,runs=runs),indent=1)+'\n','utf8')
    browser.close()
