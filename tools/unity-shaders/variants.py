"""Rebuild the default and authored keyword variants in the existing import cache."""
import argparse
import json
import os
import re
import shutil
import subprocess
from collections import defaultdict
from pathlib import Path

def requests(project, out):
    used=defaultdict(list)
    for material in (project/'Assets').rglob('*.mat'):
        source=material.read_text('utf-8-sig',errors='replace')
        ref=re.search(r'm_Shader:\s*\{[^}]*guid:\s*([a-f0-9]{32})',source)
        if not ref:continue
        legacy=re.search(r'\bm_ShaderKeywords:[ \t]*([^\r\n]*)',source)
        modern=re.search(r'\bm_ValidKeywords:\s*\n((?:[ \t]*- [^\n]+\n)+)',source)
        words=legacy[1].split() if legacy else []
        if modern:words+=re.findall(r'-\s*(\S+)',modern[1])
        used[ref[1]].append(set(words))
    items=[]
    for shader in (project/'Assets').rglob('*.shader'):
        source=shader.read_text('utf-8-sig',errors='replace')
        source=re.sub(r'//[^\n]*|/\*[\s\S]*?\*/','',source)
        groups=[]
        for tag,line in re.findall(r'^\s*#\s*pragma\s+(multi_compile(?:_local)?|shader_feature(?:_local)?)\s+([^\r\n]+)',source,re.M):
            options=line.split()
            if len(options)==1 or tag.startswith('shader_feature'):options.insert(0,'_')
            if options not in groups:groups.append(options)
        if re.search(r'(?m)^\s*#pragma\s+surface\b',source) and ['_','LIGHTMAP_ON'] not in groups:
            groups.append(['_','LIGHTMAP_ON'])
        if not groups:continue
        meta=Path(str(shader)+'.meta')
        if not meta.exists():continue
        guid=re.search(r'^guid:\s*(\w+)',meta.read_text('utf-8-sig'),re.M)[1]
        def selected(available):
            return tuple(sorted({next((s for s in g if s in available),g[0]) for g in groups}-{'_','__'}))
        base=selected(set())
        sets={base}|{selected(k) for k in used[guid]}
        for group in groups:
            for word in group:
                if word not in ('_','__'):sets.add(selected({word}))
        records=[{'key':' '.join(words),'words':list(words)} for words in sorted(sets)]
        items.append({'guid':guid,'base':' '.join(base),'variants':records})
    cfg=out/'keyword-requests.json'
    cfg.write_text(json.dumps({'items':items}),encoding='utf8')
    return cfg

def run(project,editor,work):
    staged=work/'import';out=work/'native';cfg=requests(project,out)
    shutil.copy2(Path(__file__).with_name('AtlasShaderVariants.cs'),staged/'Assets/Editor')
    env=dict(os.environ,ATLAS_SHADER_OUTPUT=str(out.resolve()),ATLAS_SHADER_REQUESTS=str(cfg.resolve()))
    subprocess.run([str(editor),'-batchmode','-nographics','-projectPath',str(staged.resolve()),'-executeMethod','AtlasShaderVariants.Export','-logFile',str((work/'variants.log').resolve()),'-quit'],env=env,check=True)
if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--project',type=Path,required=True);parser.add_argument('--editor',type=Path,required=True);parser.add_argument('--work',type=Path,required=True)
    a=parser.parse_args();run(a.project,a.editor,a.work)
