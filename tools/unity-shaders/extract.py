"""Extract native GLES3 vertex and fragment programs using the matching Unity Editor.

python extract.py --project ../LearnUnityShader --editor /path/to/Unity.exe --work Temp/shaders
The original Unity project is read only. Unity imports shader inputs into a private work folder.
"""
import argparse, json, os, shutil, subprocess
from pathlib import Path

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--project',type=Path,required=True)
parser.add_argument('--editor',type=Path,required=True)
parser.add_argument('--work',type=Path,required=True)
args=parser.parse_args()
project=args.project.resolve()
work=args.work.resolve()
if work==project or project in work.parents:
    raise SystemExit('Choose a shader work folder outside the source project.')
staged=work/'import'
output=work/'native'
for folder in ['Assets/Editor','Packages','ProjectSettings']:
    (staged/folder).mkdir(parents=True,exist_ok=True)
for src in sorted((project/'Assets').rglob('*')):
    if src.suffix.lower() not in {'.shader','.cginc','.hlsl','.glslinc','.compute'}:continue
    dest=staged/src.relative_to(project)
    dest.parent.mkdir(parents=True,exist_ok=True)
    shutil.copy2(src,dest)
    meta=Path(str(src)+'.meta')
    if meta.exists(): shutil.copy2(meta,Path(str(dest)+'.meta'))
# A few learning examples reference SRP headers even though the parent project's
# manifest uses Built-in RP. Reuse headers shipped with this exact Editor version.
bundles=args.editor.resolve().parent/'Data/Resources/PackageManager/BuiltInPackages'
for package in ['com.unity.render-pipelines.core','com.unity.render-pipelines.universal']:
    source=bundles/package
    if not source.is_dir(): continue
    target=staged/'Packages'/package
    target.mkdir(parents=True,exist_ok=True)
    manifest=json.loads((source/'package.json').read_text('utf8'))
    (target/'package.json').write_text(json.dumps({'name':package,'version':manifest['version']}),'utf8')
    for header in source.rglob('*'):
        if header.suffix.lower() not in {'.hlsl','.hlslinc','.cginc','.glslinc'}: continue
        dest=target/header.relative_to(source)
        dest.parent.mkdir(parents=True,exist_ok=True)
        shutil.copy2(header,dest)
shutil.copy2(Path(__file__).with_name('AtlasShaderExport.cs'),staged/'Assets/Editor')
shutil.copy2(project/'ProjectSettings/ProjectVersion.txt',staged/'ProjectSettings')
(staged/'Packages/manifest.json').write_text(json.dumps({'dependencies':{}}),'utf8')
output.mkdir(parents=True,exist_ok=True)
env=dict(os.environ,ATLAS_SHADER_OUTPUT=str(output))
cmd=[str(args.editor),'-batchmode','-nographics','-projectPath',str(staged),'-executeMethod','AtlasShaderExport.Export','-logFile',str(work/'extract.log'),'-quit']
subprocess.run(cmd,env=env,check=True)
import sys
sys.dont_write_bytecode = True
from variants import run as export_variants
export_variants(project,args.editor,work)
