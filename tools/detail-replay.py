"""Download the desktop pilots and compare their portable WebGL replays."""
import json
from detail_patterns import patterns
import runpy
import sys
import tempfile
from pathlib import Path
from urllib.parse import urlsplit

from PIL import ImageChops, ImageStat
from playwright.sync_api import expect, sync_playwright

kit = runpy.run_path('tools/verify-reproduction.py')
site = sys.argv[1].rstrip('/') + '/'
assert urlsplit(site).hostname in ('localhost', '127.0.0.1')
out = Path(sys.argv[2] if len(sys.argv)>2 else 'docs/rendering/detail/replay')
out.mkdir(parents=True, exist_ok=True)
paths = {
    **{k:v+'&strength=0.42' for k,v in patterns.items()},
    'pbr': 'effects/?collection=urp&case=370fb8acb23259f4caa5be1688c09c93&studio.surfacePreset=sample-1&strength=0.42',
    'particles': 'mesh-particles/?count=4200',
}

def score(image):
    return round(100 * (1 - sum(ImageStat.Stat(image).mean) / (3 * 255)), 6)

def exercise(ctx, root, case, route):
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.route(lambda url: url.endswith(('/api/effect-heat/copy', '/rest/v1/rpc/gallery_copy')),
               lambda r: r.fulfill(json={'counted':False,'week':0,'total':0}))
    kit['open_page'](page, site + paths[case] + '&lang=zh&paused=1&time=1.4&studio.key=0.85&studio.fill=0.75&pipeline=' + route)
    expect(page.locator('#demo-canvas')).to_have_attribute('data-renderer-route', route)
    text, recipe = kit['copy'](page)
    assert 'pipeline=' not in recipe['route']
    before = kit['frame'](page)
    with page.expect_download(timeout=90000) as download:
        page.locator('.replay-download button').first.evaluate('b=>b.click()')
    kit['unpack'](download.value.path(), root)
    assert (root/'prompt.md').read_text('utf8') == text.replace('\r\n', '\n')
    kit['check_files'](root, recipe)
    page.close()
    with kit['running'](root) as url:
        page = ctx.new_page()
        page.on('pageerror', lambda e: errors.append(str(e)))
        def local(r):
            req = r.request
            if req.method == 'POST':
                return r.fulfill(status=204)
            if req.url.startswith('http') and urlsplit(req.url).netloc != urlsplit(url).netloc:
                errors.append(req.url)
                return r.abort()
            return r.continue_()
        page.route('**/*', local)
        kit['open_page'](page, url)
        expect(page.locator('#demo-canvas')).to_have_attribute('data-renderer-route', 'A')
        _, restored = kit['copy'](page)
        for key in ('key','scene','parameters','model','textures'):
            assert recipe.get(key) == restored.get(key), (key, recipe.get(key), restored.get(key))
        settings = restored['studioConfig']['values'].copy()
        rig = {s['id']:s for s in json.loads(settings.pop('studio.lights'))}
        original = recipe['studioConfig']['values'].copy()
        for light, power in [('key',2.14),('fill',1.12)]:
            multiplier = float(original.pop('studio.'+light))
            assert rig[light]['enabled'] and abs(rig[light]['intensity']-multiplier*power)<1e-5
        assert settings == original, (settings, original)
        # The original studio has extra controls. All pilot settings must survive.
        for key, value in recipe['studio'].items():
            if key in ('key','fill'):
                # A maps both multipliers onto the editable light rig.
                expect(page.locator('[data-studio-light="'+key+'"]')).to_have_count(1)
                assert recipe['studioConfig']['values']['studio.'+key] == value
            else:
                assert restored['studio'].get(key) == value, (key,value,restored['studio'].get(key))
        after = kit['frame'](page)
        page.close()
    assert before.size == after.size and not errors, errors
    assert min(max(ImageStat.Stat(img).stddev) for img in [before,after]) > 5
    delta = ImageChops.difference(before, after)
    w,h = before.size
    label = case + '-' + route
    values = dict(size=before.size, whole=score(delta), center=score(delta.crop((w//3,h//4,2*w//3,3*h//4))))
    print(label, values, flush=True)
    if route=='C' or min(values['whole'],values['center'])<98:
        before.save(out/(label+'.png'))
        after.save(out/(label+'-replay.png'))
        delta.point(lambda v: min(255, v*8)).save(out/(label+'-diff.png'))
    assert min(values['whole'], values['center']) >= 98
    return values

temp = Path('Temp').resolve()
temp.mkdir(exist_ok=True)
with sync_playwright() as pw, tempfile.TemporaryDirectory(dir=temp) as directory:
    browser = pw.chromium.launch(channel='msedge', args=['--enable-gpu'])
    ctx = browser.new_context(viewport={'width':1280,'height':840},device_scale_factor=1,accept_downloads=True)
    ctx.add_init_script("Object.defineProperty(navigator,'clipboard',{value:{writeText:async v=>window.lastCopy=v}})")
    results = {k+'-'+r:exercise(ctx, Path(directory)/(k+r), k,r) for k in paths for r in 'BC'}
    (out/'scores.json').write_text(json.dumps(results,indent=2)+'\n','utf8')
    browser.close()
