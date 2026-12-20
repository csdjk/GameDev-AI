"""Audit every catalog URL in both languages with WebGL unavailable.

Exercises the real copy/share handlers and checks actual posters and links, including
canonical redirects and saved legacy exercise URLs. Interactive rendering is a separate test.
"""
import argparse
import asyncio
import json
import re
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parents[1]
# 金秋只保留为草海预设。旧分享需要在原 Unity 路径上重放参数。
AUTUMN_PRESET = "unity:98e86a5e8b2c4c54e85b1b38e49c1393"


def data(file):
    return json.loads((ROOT / file).read_text(encoding="utf-8-sig"))


def inventory():
    archive = data("website/public/unity-index.json")
    skills = sorted({"ink-slash"} | {p.parent.name for p in (ROOT / "skills").glob("*/entry.json")})
    known = (["unity:" + item["id"] for item in archive["scenes"] + archive["programs"]]
             + ["urp:" + item["id"] for item in data("website/urp/source-index.json")["items"]]
             + ["skills:" + slug for slug in skills])
    removed = set(data("website/content/gallery-removals.json")["removed"])
    known = sorted(set(known) | removed)
    hidden = set(data("website/content/gallery-curation.json")["hidden"]) | removed
    aliases = data("website/content/gallery-duplicates.json")
    packages = {}
    for slug in skills:
        if (ROOT / "skills" / slug / "SKILL.md").exists():
            own = "skills:" + slug
            keys = {own}
            replacement = aliases.get(own)
            if own in hidden and replacement and replacement not in hidden:
                keys.add(replacement)
            for key in keys:
                packages.setdefault(key, []).append(slug)
    return known, hidden, aliases, packages


async def run(args):
    base = args.site.rstrip("/") + "/"
    known, hidden, aliases, packages = inventory()
    tasks = [(key, lang, mode) for key in sorted(known) for lang in ("zh", "en")
             for mode in (["preset"] if key == AUTUMN_PRESET
                          else ["redirect", "saved-exercise"] if key.startswith("skills:") and key in aliases and key in hidden
                          else ["redirect"] if key in hidden else ["listed"])]
    if args.keys:
        tasks = [x for x in tasks if x[0] in args.keys]
    previous = {}
    if args.resume and args.log.exists():
        for line in args.log.read_text(encoding="utf-8").splitlines():
            row = json.loads(line)
            previous[row["key"], row["lang"], row["mode"]] = row
    queue = asyncio.Queue()
    for task in tasks:
        if not previous.get(task, {}).get("ok"):
            queue.put_nowait(task)
    args.log.parent.mkdir(exist_ok=True, parents=True)
    done, failed = 0, 0
    async with async_playwright() as pw:
        browser = await pw.chromium.launch()
        with args.log.open("a" if args.resume else "w", encoding="utf-8") as log:
            async def worker():
                nonlocal done, failed
                context = await browser.new_context()
                # This bulk audit copies every prompt in both languages.
                await context.route(lambda url: url.endswith(("/api/effect-heat/copy", "/rest/v1/rpc/gallery_copy")),
                                    lambda route: route.fulfill(json={"counted": False, "week": 0, "total": 0}))
                await context.add_init_script("""const get=HTMLCanvasElement.prototype.getContext;
                  HTMLCanvasElement.prototype.getContext=function(k,...opts){return k.includes('webgl')?null:get.call(this,k,...opts)};
                  Object.defineProperty(navigator,'clipboard',{value:{writeText:async v=>{window.lastCopy=v}}});""")
                page = await context.new_page()
                errors = []
                page.on("pageerror", lambda e: errors.append(str(e)[:240]))
                while not queue.empty():
                    key, lang, mode = queue.get_nowait()
                    source, slug = key.split(":", 1)
                    target = aliases.get(key) if key in hidden and mode != "preset" else key
                    if target in hidden and mode != "preset":
                        target = None
                    row = dict(key=key, lang=lang, mode=mode, target=target)
                    errors.clear()
                    try:
                        width = 360 if lang == "zh" else 1280
                        await page.set_viewport_size({"width":width,"height":790})
                        path = slug + "/?" if source == "skills" else "effects/?collection=" + source + "&case=" + slug + "&"
                        url = base + path + "lang=" + lang
                        if mode == "saved-exercise":
                            url += "&lesson=1&paused=1&time=1.3"
                        if key in hidden:
                            url += "&studio.contrast=1.2&tag=material"
                        await page.goto(url, wait_until="domcontentloaded",timeout=45000)
                        if target is None:
                            await page.wait_for_url("**/*unlisted=1*",timeout=12000)
                            row["ok"] = True
                        else:
                            await page.wait_for_function("""()=>Boolean(document.querySelector(
                                '#stage[data-failed=true],#preview-stage[data-ready=false],#ink-share:not(:disabled)') &&
                                document.querySelector('h1'))""", polling=60,timeout=22000)
                            parsed = urlsplit(page.url)
                            q = parse_qs(parsed.query)
                            actual = (q.get("collection",["unity"])[0]+":"+q["case"][0] if q.get("case")
                                      else "skills:"+parsed.path.strip("/").split("/")[-1])
                            assert actual == target and q.get("lang")==[lang], (actual,target,q.get("lang"))
                            if key in hidden:
                                row["studioPreserved"] = q.get("studio.contrast")==["1.2"]
                                row["tagPreserved"] = q.get("tag")==["material"]
                            result=await page.evaluate(r"""async () => {
                              const sel=s=>document.querySelector(s);
                              const on=e=>!!(e && !e.hidden && e.getClientRects().length && !e.disabled);
                              const copy=sel('#copy-prompt,#ink-copy,#copy');
                              const share=sel('#share,#ink-share');
                              async function click(b) {
                                if(!on(b)) return null;
                                window.lastCopy=null; b.click();
                                for(let i=0;i<20;i++){if(window.lastCopy!==null) break; await new Promise(r=>setTimeout(r,10))}
                                return window.lastCopy;
                              }
                              const prompt=await click(copy), link=await click(share);
                              const encoded=prompt?.split(String.fromCharCode(96).repeat(3)+'json\n').pop();
                              let replay=null;
                              if(encoded && encoded!==prompt) replay=JSON.parse(encoded.split('\n')[0]);
                              const poster=sel('#poster,.unity-stage-poster');
                              let posterOK=false;
                              if(poster) {try {await poster.decode();posterOK=!!poster.naturalWidth && on(poster)}catch{}}
                              const fallback=sel('#ink-guide a[href*=".mp4"]');
                              const h=[...document.querySelectorAll('h1')].find(on);
                              return {title:h?.innerText?.trim() || '',pageLang:document.documentElement.lang,
                               replay,promptLength:(prompt||'').length,placeholder:/\{\{[\w-]+\}\}/.test(prompt||''),
                               hasCJK:/[\u4e00-\u9fff]/.test(prompt||''),share:link,
                               downloads:[...document.querySelectorAll('.effect-actions a[download]')].map(a=>a.download.replace(/\.zip$/,'')),
                               fallback:posterOK?'poster':fallback && on(fallback)?'clip':'missing',
                               overflow:Math.max(0,document.documentElement.scrollWidth-innerWidth),
                               back:!!sel('#back[href],#browse-back[href],#ink-back[href],.case-crumb a[href],.back[href]')};
                            }""")
                            parsed_share=urlsplit(result.pop("share") or "")
                            assert parsed_share.scheme in ("http","https"), "share action did not return a URL"
                            assert parsed_share.path == parsed.path, ("wrong shared path",parsed_share.path)
                            recipe = result.pop("replay", None)
                            row.update(result)
                            assert result["title"] and result["pageLang"].startswith(lang)
                            target_source,target_id=target.split(":",1)
                            shared_query=parse_qs(parsed_share.query)
                            assert result["back"], "missing gallery return link"
                            if target_source in ("unity","urp"):
                                assert shared_query.get("case")==[target_id], "shared a different effect"
                                assert shared_query.get("collection",["unity"])==[target_source], "shared a different collection"
                            expect_prompt = target_source!="skills" or (ROOT/"skills"/target_id/"prompts"/(lang+".md")).exists()
                            assert (result["promptLength"]>30) == expect_prompt and not result["placeholder"], "unavailable/unresolved prompt"
                            if expect_prompt:
                                assert recipe and recipe["version"] == 1 and recipe["key"] == target, "missing or misrouted recipe"
                                assert "site" not in recipe and "sources" not in recipe, "internal project metadata in prompt"
                                assert not urlsplit(recipe["route"]).netloc and not urlsplit(recipe["route"]).scheme
                                assert not recipe["textures"] and "tag=" not in recipe["route"], "unexpected external state"
                                if recipe.get("scene"):
                                    assert (ROOT/"website/public/unity-assets/scenes"/(recipe["scene"]+".json")).is_file(), "missing replay scene"
                                row["recipe"] = True
                            if expect_prompt and lang=="zh":
                                assert result["hasCJK"], "Chinese prompt missing"
                            assert sorted(result["downloads"]) == sorted(packages.get(target,[])), "wrong packages"
                            assert result["fallback"] != "missing", "no visible fallback"
                            assert result["overflow"]<=1, ("page horizontal overflow",result["overflow"])
                            assert not errors, errors[:2]
                            if key in hidden:
                                assert row["studioPreserved"] and row["tagPreserved"], "alias lost common studio/filter settings"
                            row["ok"]=True
                    except Exception as exc:
                        row.update(ok=False,reason=str(exc).split("Call log:")[0][:450])
                        failed+=1
                    log.write(json.dumps(row, ensure_ascii=False)+"\n")
                    log.flush()
                    done+=1
                    if done%100==0: print(f"{done} visited, {failed} findings",flush=True)
                await context.close()
            await asyncio.gather(*(worker() for _ in range(args.jobs)))
        await browser.close()
    print(f"{done} visited, {failed} findings, {len(tasks)} expected",flush=True)
    return not failed


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site")
    parser.add_argument("--jobs",type=int,default=3)
    parser.add_argument("--log",type=Path,default=ROOT/"Temp/full-audit/delivery.jsonl")
    parser.add_argument("--resume",action="store_true")
    parser.add_argument("--keys",nargs="+")
    raise SystemExit(0 if asyncio.run(run(parser.parse_args())) else 1)
