"""Build static locale dictionaries. No translation service is used by the website."""
from pathlib import Path
from urllib.request import Request,urlopen
from urllib.parse import urlencode
from urllib.error import HTTPError,URLError
from http.client import HTTPException
from email.utils import parsedate_to_datetime
from concurrent.futures import ThreadPoolExecutor,as_completed
from collections import Counter
from datetime import datetime,timezone
import argparse,hashlib,json,re,threading,time
ROOT=Path(__file__).resolve().parents[2]
MANIFEST=ROOT/"tools/i18n/source-manifest.json"
MESSAGES=ROOT/"website/locales/messages"
STATE=ROOT/"Temp/multilingual"
OVERRIDES=ROOT/"tools/i18n/overrides.json"
LOCALES=["ja","ko","fr","de","es","pt-BR","pl","ru","sv","fi"]
B=chr(96)
# Preserve mathematical notation as complete fragments before numeric masking.
# Single Latin letters in prose remain translatable; only explicit notation
# (radicals, superscript polynomials and Greek variables) is recognized here.
MATH_PATTERN=(
    r"(?<![A-Za-z0-9_])(?:\d+(?:\.\d+)?)?√\([A-Za-z0-9+−*/^· -]+\)"
    r"|(?<![A-Za-z0-9_])(?:\d+[+−-])?\([A-Za-z0-9+−*/^· -]+\)[²³⁴⁵⁶⁷⁸⁹]"
    r"|(?<![A-Za-z0-9_])(?:\d*[A-Za-z][²³⁴⁵⁶⁷⁸⁹])(?:\s*[+−-]\s*\d*[A-Za-z][²³⁴⁵⁶⁷⁸⁹])*"
    r"|[α-ωΑ-Ω]")
MATH_PROTECTED=re.compile(MATH_PATTERN)
PROTECTED=re.compile(
    r"(?m:^[ \t]{0,3}(?P<bt>"+B+r"{3,})[^\n]*(?:\n|$)[\s\S]*?(?:^[ \t]{0,3}(?P=bt)"+B+r"*[ \t]*(?:\n|$)|\Z))"
    r"|(?m:^[ \t]{0,3}(?P<tilde>~{3,})[^\n]*(?:\n|$)[\s\S]*?(?:^[ \t]{0,3}(?P=tilde)~*[ \t]*(?:\n|$)|\Z))"
    r"|"+B+r"[^"+B+r"\n]+"+B+
    r"|</?[A-Za-z][^>]*>|https?://[^\s<>]+|[A-Za-z]:[\\/][^\s<>]+|(?:Assets|Packages|website|skills|models|textures)/[^\s<>]+"
    r"|\{\{(?:[A-Za-z_][A-Za-z0-9_.:-]*|\d+)\}\}|\{(?:[A-Za-z_][A-Za-z0-9_.:-]*|\d+)\}|\b[A-Za-z_]\w*\((?:[^()\n]|\([^()\n]*\)){0,300}\)"
    r"|\b_[A-Za-z]\w*\b|\b(?:GameDev-AI|Three\.js|Unity|Unreal|Quinn|Shader|WebGL|GLSL|HLSL|MatCap|Matcap|RenderDoc|GitHub|Mixamo|FBX|GLB|glTF|UV\d?|PBR|HDR|LDR|LUT|TAA|FXAA|MSAA|SMAA|SSAO|HBAO|SSS|SDF|GPU|CPU|URP|RGB|RGBA|FPS|API|NDC|TBN|VAT|FFT|VFX|UI|PNG|JPEG|WebP|DXT|DDS|IP|JSON|YAML|HTML|CSS|URL)\b"
    r"|\b(?:vec[234]|mat[234]|float[234]?|int[234]?|Vector[234])\b"
    r"|\b[A-Z][A-Z0-9_]{1,}\b|\b[a-z]+[A-Z]\w*\b"
    r"|"+MATH_PATTERN+r"|\b[NVLRHTB]\s*[·×]\s*[NVLRHTB]\b|(?<![A-Za-z0-9])[+-]?\d+(?:[.,]\d+)*(?:%|°)?")
SLOT=re.compile(r"⟪\s*P?\s*(\d+)\s*⟫",re.I)
QUOTED_SLOT=re.compile(r"""[„“”«»"‘’']\s*(P\s*\d+)\s*[„“”«»"‘’']""",re.I)
MARK=re.compile(r"(?:\[\s*){2,}(\d+)(?:\s*\]){2,}")
LOCK=threading.Lock(); RATE=threading.Lock(); NEXT=0.; STOP=threading.Event()
def atomic(path,data):
    path.parent.mkdir(parents=True,exist_ok=True)
    temp=path.with_suffix(path.suffix+".tmp")
    temp.write_text(json.dumps(data,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    temp.replace(path)
def protect(text):
    saved=[]
    def sub(m):
        saved.append(m.group());return "⟪P"+str(len(saved)-1).zfill(3)+"⟫"
    return PROTECTED.sub(sub,text),saved
def restore(text,saved):
    # Some locales use local quotation marks around the same explicit slot id.
    # IDs are still required exactly once; missing/duplicate slots remain errors.
    text=QUOTED_SLOT.sub(lambda m:"⟪"+m.group(1)+"⟫",text)
    found=[int(m.group(1)) for m in SLOT.finditer(text)]
    if Counter(found)!=Counter(range(len(saved))):
        raise ValueError("Protected-token count changed")
    return SLOT.sub(lambda m:saved[int(m.group(1))],text).strip()
def valid(source,target):
    if not isinstance(target,str) or not target.strip():return False
    for token in {m.group() for m in PROTECTED.finditer(source)}:
        expected=source.count(token);actual=target.count(token)
        # Written numbers such as "three" legitimately become digits in CJK.
        # The restore step already checks every original numeric slot once.
        if re.fullmatch(r"[+-]?\d+(?:[.,]\d+)*(?:%|°)?",token):
            if actual<expected:return False
        elif actual!=expected:return False
    return True
def quality_issues(source,target):
    if not isinstance(target,str):return ["non-string"]
    issues=[]
    for token in {m.group() for m in MATH_PROTECTED.finditer(source)}:
        if source.count(token)!=target.count(token):
            issues.append("altered-math-notation")
            break
    if target.strip()==source.strip():
        prose=SLOT.sub("",protect(source)[0])
        if len(re.findall(r"[A-Za-z]{2,}",prose))>=10:issues.append("unchanged-prose")
    if "\n" not in source and "\r" not in source and ("\n" in target or "\r" in target):
        issues.append("unexpected-newline")
    if re.match(r"^\s*[\]］]",target) and not re.match(r"^\s*[\]］]",source):
        issues.append("leading-close-bracket")
    if re.search(r"[\[［]\s*$",target) and not re.search(r"[\[［]\s*$",source):
        issues.append("trailing-open-bracket")
    residue=r"⟪|⟫|\bP\d{3,}\b|(?:\[\s*){2,}\d+(?:\s*\]){2,}"
    if re.search(residue,target) and not re.search(residue,source):
        issues.append("marker-residue")
    return issues

def request(text,locale,interval):
    global NEXT
    if STOP.is_set():raise RuntimeError("Translation stopped after a quota/authentication failure")
    q=urlencode({"client":"gtx","sl":"en","tl":"pt" if locale=="pt-BR" else locale,"dt":"t","q":text})
    url="https://translate.googleapis.com/translate_a/single?"+q
    for attempt in range(3):
        with RATE:
            delay=max(0,NEXT-time.monotonic());NEXT=max(time.monotonic(),NEXT)+interval
        if delay:time.sleep(delay)
        try:
            with urlopen(Request(url,headers={"User-Agent":"GameDev-AI localization build"}),timeout=25) as response:
                data=json.load(response)
            return "".join(row[0] for row in data[0] if row and isinstance(row[0],str))
        except HTTPError as error:
            if error.code in (401,403):
                STOP.set();raise RuntimeError("Translation service rejected access; no bypass attempted") from error
            if error.code==429:
                retry=error.headers.get("Retry-After","30")
                try:pause=max(1,float(retry))
                except ValueError:
                    try:pause=max(1,(parsedate_to_datetime(retry)-datetime.now(timezone.utc)).total_seconds())
                    except (TypeError,ValueError):pause=30
                with RATE:NEXT=max(NEXT,time.monotonic()+pause)
                if attempt==2:STOP.set();raise RuntimeError("Translation quota exhausted; cache saved") from error
                time.sleep(pause)
            elif error.code>=500 and attempt<2:time.sleep(2**(attempt+1))
            else:raise
        except (URLError,TimeoutError,ConnectionError,HTTPException):
            if attempt==2:raise
            time.sleep(2**(attempt+1))
    raise RuntimeError("No translation result")
def encode(items):
    saved=[];parts=[]
    for i,source in enumerate(items):
        masked,tokens=protect(source)
        saved.append(tokens);parts.append("[["+str(i).zfill(4)+"]]\n"+masked)
    return "\n".join(parts),saved
def translate_segments(source,locale,interval):
    masked,tokens=protect(source)
    # Dense parameter lists can confuse a provider's placeholder handling.
    # Retry ordinary sentence/list clauses, preserving separators locally.
    pieces=re.split(r"(\n+|,\s+|;\s+|[.!?]\s+)",masked)
    if len(pieces)<3:raise ValueError("No smaller prose clauses available")
    restored=[SLOT.sub(lambda m:tokens[int(m.group(1))],piece) for piece in pieces]
    needed=list(dict.fromkeys(restored[i] for i in range(0,len(pieces),2)
        if re.search(r"[A-Za-z]",SLOT.sub("",pieces[i]))))
    translations=translate_batch(needed,locale,interval,allow_split=False) if needed else {}
    if any(piece not in translations for piece in needed):raise ValueError("Clause translation incomplete")
    target="".join(translations.get(piece,piece) if i%2==0 else piece for i,piece in enumerate(restored))
    if not valid(source,target):raise ValueError("Clause translation altered protected content")
    if quality_issues(source,target):raise ValueError("Clause translation has invalid formatting")
    return target

def translate_batch(items,locale,interval,allow_split=True):
    text,saved=encode(items)
    result=request(text,locale,interval)
    markers=list(MARK.finditer(result))
    if [int(m.group(1)) for m in markers]!=list(range(len(items))):
        if len(items)==1:raise ValueError("Translation service changed item boundary")
        return {k:v for half in (items[:len(items)//2],items[len(items)//2:]) for k,v in translate_batch(half,locale,interval,allow_split).items()}
    answer={}
    for i,source in enumerate(items):
        value=result[markers[i].end():markers[i+1].start() if i+1<len(markers) else len(result)].strip()
        try:
            target=restore(value,saved[i])
            if not valid(source,target):raise ValueError("Protected content differs")
            if quality_issues(source,target):raise ValueError("Translation formatting invalid")
            answer[source]=target
        except ValueError as error:
            if len(items)==1:
                if allow_split:
                    try:
                        answer[source]=translate_segments(source,locale,interval)
                        continue
                    except ValueError:pass
                with (STATE/"protected-errors.jsonl").open("a",encoding="utf-8") as stream:
                    stream.write(json.dumps({"locale":locale,"source":source,"maskedTranslation":value,"protected":saved[i],"error":str(error)},ensure_ascii=False)+"\n")
                raise
            try:answer.update(translate_batch([source],locale,interval,allow_split))
            except ValueError:pass
    return answer
def batches(keys):
    current=[]
    for key in keys:
        candidate=current+[key];text,_=encode(candidate)
        if current and (len(text)>3800 or len(urlencode({"q":text}))>7200):
            yield current;current=[]
        current.append(key)
    if current:yield current
def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--locales",nargs="+",default=LOCALES,choices=LOCALES)
    parser.add_argument("--workers",type=int,default=2)
    parser.add_argument("--interval",type=float,default=.7)
    parser.add_argument("--limit-batches",type=int)
    parser.add_argument("--validate-only",action="store_true")
    args=parser.parse_args()
    manifest=json.loads(MANIFEST.read_text(encoding="utf-8"))
    manifest_hash=hashlib.sha256(MANIFEST.read_bytes()).hexdigest()
    keys=[row["en"] for row in manifest["entries"]]
    overrides=json.loads(OVERRIDES.read_text(encoding="utf-8"))["entries"]
    STATE.mkdir(parents=True,exist_ok=True);MESSAGES.mkdir(parents=True,exist_ok=True)
    dictionaries={};recovered=0
    rejected=STATE/"protected-errors.jsonl"
    saved_responses=[]
    if rejected.exists():
        for line in rejected.read_text(encoding="utf-8").splitlines():
            try:saved_responses.append(json.loads(line))
            except json.JSONDecodeError:continue
    keyset=set(keys)
    for locale in LOCALES:
        path=MESSAGES/(locale+".json")
        data=json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
        for key,values in overrides.items():
            if locale in values:data[key]=values[locale]
        for key in keys:
            masked,_=protect(key)
            if (key not in overrides or locale not in overrides[key]) and not re.search(r"[A-Za-z]",SLOT.sub("",masked)):data[key]=key
        # A stricter marker decoder can recover already cached, complete replies
        # after a locale punctuation compatibility fix without another request.
        for cached in saved_responses:
            source=cached.get("source")
            if cached.get("locale")!=locale or source not in keyset or source in data:continue
            try:target=restore(cached["maskedTranslation"],cached["protected"])
            except (KeyError,ValueError):continue
            if valid(source,target) and not quality_issues(source,target):data[source]=target;recovered+=1
        dictionaries[locale]=data
        atomic(path,dict(sorted(data.items())))
    def coverage():
        rows={}
        for locale,data in dictionaries.items():
            missing=[key for key in keys if key not in data]
            invalid=[key for key in keys if key in data and (key not in overrides or locale not in overrides[key]) and not valid(key,data[key])]
            formatting=[key for key in keys if key in data and quality_issues(key,data[key])]
            rows[locale]={"translated":len(keys)-len(missing),"required":len(keys),"missing":missing,"invalidProtectedContent":invalid,"invalidFormatting":formatting,"reviewedOverrides":sum(k in keys and locale in values for k,values in overrides.items()),"dictionaryEntries":len(data)}
        report={"schema":1,"sourceManifestSha256":manifest_hash,"generatedAt":datetime.now(timezone.utc).isoformat(),"provider":"Build-assisted translation with reviewed game-development term overrides; runtime is fully local.","locales":rows}
        atomic(ROOT/"tools/i18n/coverage.json",report)
        atomic(STATE/"translation-progress.json",{"completedBatches":completed,"failedBatches":failed,"locales":{k:{x:v[x] for x in ["translated","required","dictionaryEntries"]} for k,v in rows.items()}})
        return rows
    jobsByLocale=[]
    for locale in args.locales:
        missing=[key for key in keys if key not in dictionaries[locale] or quality_issues(key,dictionaries[locale][key]) or ((key not in overrides or locale not in overrides[key]) and not valid(key,dictionaries[locale][key]))]
        jobsByLocale.append([(locale,batch) for batch in batches(missing)])
    jobs=[group[i] for i in range(max((len(x) for x in jobsByLocale),default=0)) for group in jobsByLocale if i<len(group)]
    if args.limit_batches:jobs=jobs[:args.limit_batches]
    completed=failed=0
    summary=coverage()
    print(json.dumps({"sourceStrings":len(keys),"sourceWords":manifest["englishWords"],"pendingBatches":len(jobs),"recoveredCachedResponses":recovered,"workers":args.workers,"interval":args.interval,"maxRawChars":max(map(len,keys),default=0)},ensure_ascii=False),flush=True)
    if args.validate_only:
        print(json.dumps({k:{x:v[x] if x=="translated" else len(v[x]) for x in ["translated","missing","invalidProtectedContent","invalidFormatting"]} for k,v in summary.items()}),flush=True)
        if any(v["missing"] or v["invalidProtectedContent"] or v["invalidFormatting"] for k,v in summary.items() if k in args.locales):raise SystemExit(1)
        return
    def work(job):
        locale,items=job
        answer=translate_batch(items,locale,max(.5,args.interval))
        with LOCK:
            dictionaries[locale].update(answer)
            atomic(MESSAGES/(locale+".json"),dict(sorted(dictionaries[locale].items())))
            with (STATE/"translation-cache.jsonl").open("a",encoding="utf-8") as stream:
                for en,value in answer.items():stream.write(json.dumps({"locale":locale,"sourceHash":hashlib.sha256(en.encode()).hexdigest(),"en":en,"value":value},ensure_ascii=False)+"\n")
        return locale,len(items)
    with ThreadPoolExecutor(max_workers=max(1,min(2,args.workers))) as pool:
        pending={pool.submit(work,job):job for job in jobs}
        for future in as_completed(pending):
            try:
                locale,count=future.result();completed+=1
                if completed%10==0 or completed==len(jobs):
                    with LOCK:coverage()
                    print(json.dumps({"completedBatches":completed,"totalBatches":len(jobs),"locale":locale,"items":count},ensure_ascii=False),flush=True)
            except Exception as error:
                failed+=1;locale,items=pending[future]
                with (STATE/"translation-errors.jsonl").open("a",encoding="utf-8") as stream:
                    stream.write(json.dumps({"locale":locale,"keys":items,"error":str(error)},ensure_ascii=False)+"\n")
                print(json.dumps({"error":str(error),"locale":locale,"itemCount":len(items)},ensure_ascii=False),flush=True)
                if STOP.is_set():
                    for job in pending:job.cancel()
                    break
    with LOCK:summary=coverage()
    remaining=sum(len(v["missing"])+len(v["invalidProtectedContent"])+len(v["invalidFormatting"]) for k,v in summary.items() if k in args.locales)
    print(json.dumps({"completedBatches":completed,"failedBatches":failed,"remainingSelected":remaining}),flush=True)
    if failed or (remaining and not args.limit_batches):raise SystemExit(1)
if __name__=="__main__":main()
