"""Resolve Shader.Find calls in scripts actually referenced by each Unity scene."""
import argparse
import json
import re
from collections import defaultdict
from pathlib import Path

# Match comments only outside ordinary C# string literals.
LEX = re.compile(r'"(?:\\.|[^"\\])*"|//[^\n]*|/\*[\s\S]*?\*/')
FIND = re.compile(r'\b(?:UnityEngine\s*\.\s*)?Shader\s*\.\s*Find\s*\(\s*("(?:\\.|[^"\\])*"|[A-Za-z_]\w*(?:\.\w+)*)\s*\)')
FIELD = re.compile(r'\bstring\s+(\w+)\s*=\s*("(?:\\.|[^"\\])*")\s*;')

def quoted(token):
    try:return json.loads(token)
    except ValueError:return token[1:-1]

def script_calls(source):
    source=LEX.sub(lambda m:m.group() if m.group().startswith('"') else '\n'*m.group().count('\n'),source)
    literals={key:quoted(value) for key,value in FIELD.findall(source)}
    for match in FIND.finditer(source):
        token=match[1]
        name=quoted(token) if token.startswith('"') else literals.get(token)
        yield token,name,source.count('\n',0,match.start())+1

def resolve_script_links(project,scenes,programs):
    by_name=defaultdict(list)
    for program in programs:
        if program['kind']=='shader':by_name[program['shaderName']].append(program)
    cached={}
    additions=[]
    unresolved=[]
    for scene in scenes:
        known=set(scene['programs'])
        for script in scene['scripts']:
            path=script['path']
            if path not in cached:
                cached[path]=list(script_calls((project/path).read_text('utf-8-sig',errors='replace')))
            for token,name,line in cached[path]:
                candidates=by_name.get(name,[])
                if len(candidates)>1:
                    referenced=[p for p in candidates if p['id'] in known]
                    candidates=referenced if len(referenced)==1 else candidates
                record={'scene':scene['id'],'script':path,'line':line,'expression':token,'shaderName':name}
                if len(candidates)!=1:
                    record['reason']='nonliteral' if name is None else 'ambiguous' if candidates else 'built-in or external'
                    unresolved.append(record)
                    continue
                program=candidates[0]
                if program['id'] not in known:
                    additions.append(dict(record,shader=program['id']))
                    known.add(program['id'])
    return {'links':additions,'unresolved':unresolved}

def extend_script_links(project,scenes,programs):
    report=resolve_script_links(project,scenes,programs)
    scene_map={s['id']:s for s in scenes}
    program_map={p['id']:p for p in programs}
    for link in report['links']:
        scene=scene_map[link['scene']];program=program_map[link['shader']]
        scene['programs'].append(program['id'])
        if scene['id'] not in program['scenes']:program['scenes'].append(scene['id'])
    for s in scenes:s['programs'].sort(key=lambda key:program_map[key]['path'])
    for p in programs:p['scenes'].sort(key=lambda key:scene_map[key]['path'])
    return report

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('project',type=Path)
    parser.add_argument('--index',type=Path,default=Path('website/public/unity-index.json'))
    parser.add_argument('--out',type=Path,required=True)
    args=parser.parse_args()
    data=json.loads(args.index.read_text('utf8'))
    report=resolve_script_links(args.project,data['scenes'],data['programs'])
    args.out.parent.mkdir(parents=True,exist_ok=True)
    args.out.write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8')
    print(len(report['links']),'additional project shader links across',len({v['scene'] for v in report['links']}),'scenes')
