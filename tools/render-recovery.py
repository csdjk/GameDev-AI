"""Run on a trusted local server with real GPU acceleration enabled."""
import json, sys
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
base=sys.argv[1].rstrip('/')+'/'
lab=base+'render-lab/'
out=Path(sys.argv[2] if len(sys.argv)>2 else 'docs/rendering/results')
out.mkdir(parents=True,exist_ok=True)
results={}
errors=[]
def checkpoint(label,data):
    results[label]=data
    print(label,str(data)[:220],flush=True)
    (out/'recovery.json').write_text(json.dumps(results,ensure_ascii=False,indent=1)+'\n',encoding='utf-8')
def ready(p):
    p.wait_for_function("document.documentElement.dataset.previewReady==='true'",timeout=90000)
def observe(p):
    p.on('pageerror',lambda e:errors.append(str(e)))
with sync_playwright() as pw:
    b=pw.chromium.launch(channel='msedge',args=['--enable-gpu'])
    p=b.new_page(viewport=dict(width=1440,height=900))
    observe(p)
    p.goto(lab)
    p.evaluate('async()=>await lab.ready')
    for r in 'ABC':
        stats=p.evaluate("""async route=>{
          const ids=['stage','fresnel','dissolve','particles','rainbow'];
          await lab.load(route,'rainbow');
          const renderer=lab.device.renderer;
          const samples=[];
          for(let i=0;i<100;i++){
            const loaded=await lab.load(route,ids[i%5]);
            if(!loaded||renderer!==lab.device.renderer||document.querySelectorAll('canvas').length!==1)throw Error('renderer reuse');
            if(i%10===9){const m=renderer.info.memory;samples.push([i+1,m.geometries,m.textures,m.total??null])}
          }
          lab.pass.resize(390,844);lab.draw();
          const size=[renderer.domElement.width,renderer.domElement.height];
          lab.pass.resize(960,540);lab.draw();return {samples,size};
        }""",r)
        assert stats['size']==[390,844]
        checkpoint('switch-'+r,stats)
    p.screenshot(path=str(out/'lab-desktop.png'))
    p.evaluate("""()=>{lab.state.amount=.32;lab.device.renderer.onDeviceLost({api:'WebGPU',reason:'unknown',message:'QA injected callback'})}""")
    p.wait_for_function("lab.device?.route==='A' && document.querySelector('#status').textContent.includes('回退')")
    assert p.evaluate("lab.state.amount===.32")
    checkpoint('C-loss-callback','A')
    for route in ['A','B']:
        p.evaluate("route=>lab.load(route,'rainbow')",route)
        p.evaluate("""()=>{window.old=lab.device;window.ext=old.renderer.getContext().getExtension('WEBGL_lose_context');ext.loseContext()}""")
        if route=='A':
            p.wait_for_function("document.querySelector('#status').textContent.includes('等待恢复')")
            p.evaluate('ext.restoreContext()')
        p.wait_for_function("lab.device!==old && lab.device?.route==='A' && document.querySelector('#status').textContent.includes('WebGLRenderer')")
        checkpoint(route+'-real-context-loss','A')
    p.close()
    p=b.new_page()
    observe(p)
    p.add_init_script("Object.defineProperty(navigator,'gpu',{value:undefined})")
    p.goto(lab+'?route=C')
    p.evaluate('async()=>await lab.ready')
    assert p.evaluate("lab.device.route==='A' && document.querySelector('#status').textContent.includes('回退')")
    p.goto(lab+'?route=auto')
    p.evaluate('async()=>await lab.ready')
    assert p.evaluate("lab.device.route==='B'")
    checkpoint('no-WebGPU',{'C':'A','auto':'B'})
    p.close()
    for w,h in [(320,568),(375,667),(390,844)]:
        p=b.new_page(viewport=dict(width=w,height=h),device_scale_factor=1,is_mobile=True,has_touch=True,reduced_motion='reduce')
        observe(p)
        p.goto(lab+'?route=auto&case=rainbow')
        p.evaluate('async()=>await lab.ready')
        assert p.evaluate("lab.device.route==='A' && document.documentElement.scrollWidth<=innerWidth")
        if w==320:p.screenshot(path=str(out/'lab-mobile.png'),full_page=True)
        checkpoint(str(w)+'x'+str(h),'A')
        p.close()
    p=b.new_page(viewport=dict(width=1440,height=900))
    observe(p)
    p.goto(base+'rainbow-black-hole/?lang=zh&size=1.1&paused=1&time=3.5&backend=webgpu')
    ready(p)
    p.wait_for_function("document.querySelector('#demo-canvas').dataset.blackHoleBackend==='webgpu'")
    p.locator('.preview-performance-toggle').click()
    expect(p.locator('[data-metric=backend]')).to_have_text('GL2 + WebGPU')
    p.screenshot(path=str(out/'gallery-panel.png'))
    p.locator('.preview-performance-toggle').click()
    p.locator('.preview-panel-toggle').click()
    slider=p.locator('#control-size')
    expect(slider).to_have_value('1.1')
    slider.press('ArrowRight')
    expect(slider).to_have_value('1.11')
    p.keyboard.press('Control+z')
    expect(slider).to_have_value('1.1')
    slider.press('ArrowRight')
    p.locator('.parameter-reset').click()
    expect(slider).to_have_value('1')
    p.reload()
    ready(p)
    expect(slider).to_have_value('1')
    checkpoint('gallery','legacy URL, backend panel, keyboard undo, reset and reload')
    p.evaluate("""()=>{window.ext=document.querySelector('#demo-canvas').getContext('webgl2').getExtension('WEBGL_lose_context');ext.loseContext()}""")
    p.wait_for_function("document.querySelector('#demo-canvas').getContext('webgl2').isContextLost()")
    p.evaluate("ext.restoreContext()")
    p.wait_for_function("!document.querySelector('#demo-canvas').getContext('webgl2').isContextLost()")
    p.locator('#control-size').evaluate("e=>{e.value='1.2';e.dispatchEvent(new Event('input',{bubbles:true}))}")
    p.evaluate("()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))")
    p.screenshot(path=str(out/'gallery-restored.png'))
    checkpoint('gallery-context-restored',True)
    checkpoint('pageErrors',errors)
    b.close()
    assert not errors,errors
