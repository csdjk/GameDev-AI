"""Exercise production detail controls, loss recovery and explicit compatibility paths."""
import json
from detail_patterns import patterns
import sys
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

base = sys.argv[1].rstrip('/')+'/'
assert urlsplit(base).hostname in ('localhost','127.0.0.1')
out = Path(sys.argv[2] if len(sys.argv)>2 else 'docs/rendering/detail/interaction')
out.mkdir(exist_ok=True,parents=True)
pbr = 'effects/?collection=urp&case=370fb8acb23259f4caa5be1688c09c93&lang=zh'
particles = 'mesh-particles/?lang=zh'
results = []
errors = []

def observe(page):
    page.on('pageerror', lambda e: errors.append(str(e)[:400]))
    page.on('console', lambda m: errors.append(m.text[:400]) if m.type=='error' else None)
    page.set_default_timeout(15000)

def ready(page,route):
    page.wait_for_function("document.documentElement.dataset.previewReady==='true'")
    canvas = page.locator('#preview-stage[data-ready=true] canvas')
    expect(canvas).to_have_count(1)
    expect(canvas).to_have_attribute('data-renderer-route',route)
    return canvas

def report(page,case):
    data = page.locator('#demo-canvas').evaluate("""e=>({...e.dataset,
        size:[e.width,e.height],canvas:document.querySelectorAll('#preview-stage canvas').length,
        overflow:document.documentElement.scrollWidth-innerWidth})""")
    assert data['canvas']==1 and data['overflow']<=1,(case,data)
    assert not errors,errors[:3]
    print(case,data['rendererRoute'],flush=True)
    results.append(dict(case=case,**data))

def exercise(page,route,path,control,value,name=None):
    page.goto(base+path+'&pipeline='+route+'&paused=1&time=1.35&'+control+'='+value)
    canvas=ready(page,route)
    page.locator('.preview-performance-toggle').click()
    expect(page.locator('[data-metric=backend]')).to_have_text('WebGL2 · TSL' if route=='B' else 'WebGPU · TSL')
    page.wait_for_function("Number(document.querySelector('#preview-performance').dataset.drawCalls)>0")
    label=(name or ('pbr' if path==pbr else 'particles'))+'-'+route
    page.screenshot(path=str(out/(label+'.png')))
    page.locator('.preview-performance-toggle').click()
    page.locator('.preview-panel-toggle').click()
    slider=page.locator('#control-'+control)
    expect(slider).to_have_value(value)
    slider.press('ArrowRight')
    expect(slider).not_to_have_value(value)
    page.keyboard.press('Control+z')
    expect(slider).to_have_value(value)
    slider.press('ArrowRight')
    page.locator('.parameter-reset').first.click()
    reset=slider.input_value()
    assert reset!=value
    page.reload()
    canvas=ready(page,route)
    expect(slider).to_have_value(reset)
    report(page,label+' undo, reset, reload')
    page.evaluate("window.firstCanvas=document.querySelector('#demo-canvas')")
    if path==pbr:
        for i in range(30):
            page.evaluate("""async i=>{
                const e=document.querySelector('select[data-surface-preset]');
                e.value='sample-'+(i%3);e.dispatchEvent(new Event('change',{bubbles:true}));
                await new Promise(requestAnimationFrame)
            }""",i)
        assert 'studio.surfacePreset=sample-2' in page.url,page.url
        report(page,label+' 30 swatches')
    for model in ['cube','quinn','sphere','quinn','cube','quinn']:
        page.evaluate("""id=>{
            const e=document.querySelector('#studio-model');
            e.value=id;e.dispatchEvent(new Event('change',{bubbles:true}))
        }""",model)
        expect(canvas).to_have_attribute('data-preview-model',model)
        page.evaluate("()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
        ready(page,route)
    assert page.evaluate("firstCanvas===document.querySelector('#demo-canvas')")
    page.set_viewport_size(dict(width=1152,height=768))
    page.wait_for_function("document.querySelector('#demo-canvas').width<=1152")
    report(page,label+' 6 models, resize, canvas retained')
    page.set_viewport_size(dict(width=1440,height=900))
    if path==pbr:
        if route=='B':
            canvas.evaluate("c=>c.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()")
        else:
            page.evaluate("window.simulateDeviceLoss()")
        page.wait_for_function("!new URL(location.href).searchParams.has('pipeline')")
        canvas=ready(page,'A')
        expect(canvas).to_have_attribute('data-preview-model','quinn')
        assert 'studio.surfacePreset=sample-2' in page.url,page.url
        report(page,label+' restored to A')

with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='msedge',args=['--enable-gpu'])
    page=browser.new_page(viewport=dict(width=1440,height=900),device_scale_factor=1)
    observe(page)
    # Substitute only the device-lost notification. Keep all rendering on the actual device.
    page.add_init_script("""if(window.GPUAdapter){
      const request=GPUAdapter.prototype.requestDevice;
      GPUAdapter.prototype.requestDevice=async function(...args){
        const device=await request.apply(this,args);
        const loss=new Promise(resolve=>window.simulateDeviceLoss=()=>resolve({reason:'unknown',message:'test injection'}));
        Object.defineProperty(device,'lost',{value:Promise.race([device.lost,loss])});
        return device;
      }
    }""")
    for route in ['B','C']:
        exercise(page,route,pbr,'strength','0.32')
        exercise(page,route,particles,'count','2000')
        for name,path in patterns.items():
            exercise(page,route,path+'&lang=zh','strength','0.32',name)
    page.goto(base+pbr+'&pipeline=C&studio.environment=rain-night')
    ready(page,'A')
    report(page,'custom environment')
    page.add_init_script("Object.defineProperty(navigator,'gpu',{value:undefined})")
    page.goto(base+particles+'&pipeline=C')
    ready(page,'A')
    report(page,'WebGPU unavailable')
    page.close()
    for w,h in [(320,568),(375,667),(390,844)]:
        page=browser.new_page(viewport={'width':w,'height':h},device_scale_factor=1,is_mobile=True,has_touch=True,
                              reduced_motion='reduce',color_scheme='dark' if w==320 else 'light')
        observe(page)
        page.goto(base+pbr+'&pipeline=C')
        ready(page,'A')
        report(page,'touch '+str(w))
        page.screenshot(path=str(out/f'touch-{w}.png'))
        page.close()
    browser.close()
(out/'checks.json').write_text(json.dumps(results,ensure_ascii=False,indent=2)+'\n','utf8')
