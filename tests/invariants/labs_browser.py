"""Actual browser controls and actual packaged prompts. Does not send heat events."""
import io
import os
import zipfile
from urllib.parse import urljoin

from playwright.sync_api import sync_playwright

BASE = os.environ.get("INVARIANT_BASE_URL", "http://127.0.0.1:5173/GameDev-AI/").rstrip("/") + "/"

def alpha(page):
    page.goto(urljoin(BASE,"terms/alpha-clip/?lang=en"))
    page.locator("#alpha-cutoff").wait_for()
    result = page.evaluate("""() => {
      const pair = document.querySelector('.alpha-pair');
      const [src,dst] = [...pair.querySelectorAll('canvas')].map(c=>c.getContext('2d'));
      const {width:w,height:h} = src.canvas;
      const n=w*h;
      const mask=src.getImageData(0,0,w,h).data;
      const slider=document.querySelector('#alpha-cutoff');
      const set=k=>{slider.value=String(k/100);slider.dispatchEvent(new Event('input',{bubbles:true}));};
      set(0);
      const foreground=dst.getImageData(0,0,w,h).data;
      let validated=0;
      for(let step=0;step<=100;step++){
        // Coprime stride permutes all 101 supported control values, in both directions.
        const k=step*47%101;
        set(k);
        const actual=dst.getImageData(0,0,w,h).data;
        let kept=0;
        for(let i=0;i<n;i++){
          const off=4*i;
          const survive=mask[off]*100>=k*255;
          kept+=Number(survive);
          const bg=(Math.floor(i%w/12)+Math.floor(i/w/12))%2 ? 36 : 46;
          for(let c=0;c<4;c++){
            const ref=survive ? foreground[off+c] : (c===3 ? 255 : bg);
            if(actual[off+c]!==ref) throw Error(JSON.stringify({k,i,c,actual:actual[off+c],ref}));
          }
        }
        const measured=document.querySelector('[data-kept]').textContent;
        if(measured!==(kept*100/n).toFixed(1)+'%') throw Error(JSON.stringify({k,kept,measured}));
        validated+=n;
      }
      return {levels:101,pixels:n,validated};
    }""")
    print("G3: all supported alpha cutoffs, every actual RGBA output and coverage readout:", result)

def timing(page):
    page.goto(urljoin(BASE,"terms/entity-interpolation/?lang=en"))
    page.locator(".tl-control").wait_for()
    result=page.evaluate("""() => {
      const interval=document.querySelector('.tl-control'), time=document.querySelector('.tl-time');
      const rows=document.querySelectorAll('.tl-reading');
      let checked=0,boundaryFailures=0,first,example;
      const fire=el=>el.dispatchEvent(new Event('input',{bubbles:true}));
      for(let h=+interval.min;h<=+interval.max;h+=+interval.step){
        interval.value=String(h);fire(interval);
        for(let tick=0;tick<=300;tick++){
          const ms=10*tick;
          time.value=String(tick/100);fire(time);
          const latest=Math.floor(ms/h)*h;
          // Round the exact rational percentage latest/30. Independently count
          // dropped snapshots at exact packet times, excluding mere display rounding.
          const expected=Math.floor((2*latest+30)/60);
          const got=parseInt(rows[0].textContent,10);
          if(ms%h===0 && got!==expected && Math.abs(got-expected)>1){
            const item={timeMS:ms,intervalMS:h,actual:got,expected};
            first??=item;if(h===100 && ms===300)example=item;
            boundaryFailures++;
          }
          checked++;
        }
      }
      return {checked,boundaryFailures,first,example};
    }""")
    print("G4: latest-snapshot integer-millisecond boundary (UI percentage):", result)

def packaged_prompt(page):
    response=page.request.get(urljoin(BASE,"ink-slash.zip"))
    assert response.ok
    with zipfile.ZipFile(io.BytesIO(response.body())) as archive:
        prompt=archive.read("ink-slash/prompts/en.md").decode("utf8")
    page.goto(urljoin(BASE,"ink-slash/?lang=en"))
    page.locator("#ink-label-radius").wait_for(state="attached",timeout=60000)
    if not page.locator("#ink-guide-tab").is_visible():
        page.locator(".preview-panel-toggle").click()
    page.locator("#ink-guide-tab").click()
    page.locator("#ink-guide summary").click()
    live=page.locator("#ink-prompt").inner_text()
    def line(text):
        return next(l for l in text.splitlines() if "scene units" in l)
    print("B3: current published archive's default parameter line:",line(prompt))
    print("B3: default live parameter line:",line(live))
    assert line(prompt) == line(live), "Ink Slash zip defaults differ from the live preview"
    print("B3: archive and live ink parameters match")

if __name__=="__main__":
    with sync_playwright() as pw, pw.chromium.launch(args=["--enable-unsafe-swiftshader"]) as browser:
        with browser.new_context(viewport={"width":1120,"height":800},reduced_motion="reduce") as ctx:
            page=ctx.new_page()
            alpha(page)
            timing(page)
            packaged_prompt(page)
