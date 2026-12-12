"""Extract public product wording without changing the English/Chinese sources."""
from pathlib import Path
import ast, hashlib, html, json, re
ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/"tools/i18n/source-manifest.json"
CJK=re.compile(r"[\u3400-\u9fff]")
B=chr(96)
QUOTE=r'(?:"(?:\\.|[^"\\])*"|\'(?:\\.|[^\'\\])*\'|'+B+r'(?:\\.|[^'+B+r'\\])*'+B+r')'
records={}
def decode(s):
    try:
        if s[0]=='"': return json.loads(s)
        if s[0]=="'": return ast.literal_eval(s)
        raw=s[1:-1]
        result=[];start=0;index=0
        while True:
            at=raw.find(chr(36)+"{",start)
            if at<0:return "".join(result)+raw[start:]
            result.append(raw[start:at]);pos=at+2;depth=1;quote=None;escaped=False
            while pos<len(raw) and depth:
                char=raw[pos]
                if quote:
                    if escaped:escaped=False
                    elif char==chr(92):escaped=True
                    elif char==quote:quote=None
                elif char in ("'",'"',B):quote=char
                elif char=="{":depth+=1
                elif char=="}":depth-=1
                pos+=1
            if depth:return None
            result.append("{"+str(index)+"}");index+=1;start=pos
    except (ValueError,SyntaxError): return None
def strip_fenced_code(source):
    output=[];fence=None;length=0
    for line in source.splitlines(keepends=True):
        marker=re.match(r"^\s{0,3}(["+B+r"~]{3,})",line)
        if fence:
            if marker and marker[1][0]==fence and len(marker[1])>=length:
                fence=None;output.append("\n")
        elif marker and len(set(marker[1]))==1:
            fence=marker[1][0];length=len(marker[1]);output.append("\n")
        else:output.append(line)
    return "".join(output)

def add(text,file,kind,line=0):
    if not isinstance(text,str):return
    text=text.strip()
    if not text or not re.search(r"[A-Za-z]",text):return
    if re.fullmatch(r"(?:https?://\S+|[a-f0-9]{24,}|[A-Za-z]:[\\/].*|(?:Assets|website|skills|Packages)/\S+)",text):return
    if re.search(r"(?:^#version|<script\b|<style\b|void\s+main\s*\(|\buniform\s+(?:float|vec\d|sampler)|\bfunction\s+\w+\s*\(|\bclass\s+\w+\s*\{)",text):return
    relative=file.relative_to(ROOT).as_posix()
    row=records.setdefault(text,{"en":text,"sourceHash":hashlib.sha256(text.encode()).hexdigest(),"sources":[]})
    source={"file":relative,"kind":kind}
    if line:source["line"]=line
    if source not in row["sources"]:row["sources"].append(source)
def take(value,file,kind):
    if isinstance(value,str):add(value,file,kind)
    elif isinstance(value,list):
        for part in value:take(part,file,kind)
    elif isinstance(value,dict):
        for part in value.values():take(part,file,kind)
def json_walk(value,file):
    if isinstance(value,dict):
        if "en" in value and "zh" in value:
            take(value["en"],file,"bilingual-json")
        else:
            for part in value.values():json_walk(part,file)
    elif isinstance(value,list):
        for part in value:json_walk(part,file)
def main():
    jsons=[p for p in (ROOT/"website/content").glob("*.json") if not p.name.startswith("gallery-")]
    jsons += [ROOT/p for p in ["website/urp/recipes.json","website/urp/explanations.json","website/urp/source-index.json","website/unity/character-explanations.json"]]
    jsons += list((ROOT/"skills").glob("*/entry.json"))
    for file in jsons:
        json_walk(json.loads(file.read_text(encoding="utf-8-sig")),file)
    files=list((ROOT/"website").rglob("*.ts"))+list((ROOT/"skills").glob("*/src/*.ts"))
    files=[p for p in files if "public" not in p.parts and "locales" not in p.parts and not p.name.endswith(".d.ts")]
    for file in files:
        src=file.read_text(encoding="utf-8-sig")
        for match in re.finditer(r"\ben\s*:\s*("+QUOTE+")",src,re.S):
            add(decode(match[1]),file,"bilingual-ts",src.count("\n",0,match.start())+1)
        for match in re.finditer("("+QUOTE+r")\s*,\s*("+QUOTE+")",src,re.S):
            en,zh=decode(match[1]),decode(match[2])
            if en is not None and zh is not None and not CJK.search(en) and CJK.search(zh):
                add(en,file,"paired-ts",src.count("\n",0,match.start())+1)
        for match in re.finditer(r"\b(?:t|translate|message)\s*\(\s*("+QUOTE+")",src,re.S):
            add(decode(match[1]),file,"translation-call",src.count("\n",0,match.start())+1)
    html_files=[p for p in (ROOT/"website").rglob("*.html") if "public" not in p.parts]+files
    for file in html_files:
        src=file.read_text(encoding="utf-8-sig")
        for match in re.finditer(r"""data-t\s*=\s*(["'])(.*?)\1""",src,re.S):
            wording=html.unescape(match[2]).split("|",1)[0]
            add(wording,file,"data-t-html",src.count("\n",0,match.start())+1)
    for file in (ROOT/"skills").glob("*/prompts/en.md"):
        src=strip_fenced_code(file.read_text(encoding="utf-8-sig"))
        for paragraph in re.split(r"\n\s*\n",src):
            add(paragraph,file,"markdown-paragraph")
            for line in paragraph.splitlines():
                add(line,file,"markdown-line")
                add(re.sub(r"^\s*(?:#{1,6}\s+|[-*+]\s+|\d+[.)]\s+)","",line),file,"markdown-body")
    runtime_seed=ROOT/"tools/i18n/runtime-strings.json"
    if runtime_seed.exists():
        for value in json.loads(runtime_seed.read_text(encoding="utf-8")).get("strings",[]):
            add(value,runtime_seed,"runtime-gallery")
    rows=sorted(records.values(),key=lambda row:row["en"])
    manifest={"schema":1,"localeKeys":["ja","ko","fr","de","es","pt-BR","pl","ru","sv","fi"],
              "count":len(rows),"englishChars":sum(len(x["en"]) for x in rows),
              "englishWords":sum(len(x["en"].split()) for x in rows),
              "description":"Static product wording only; dynamic expressions use named message templates. Source files and strings remain unchanged.",
              "entries":rows}
    OUT.parent.mkdir(parents=True,exist_ok=True)
    OUT.write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print(json.dumps({k:v for k,v in manifest.items() if k!="entries"},ensure_ascii=False))
if __name__=="__main__":main()
