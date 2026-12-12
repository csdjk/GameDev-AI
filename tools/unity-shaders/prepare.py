"""Prepare browser programs from Unity's GLES3 compiler. Passes stay in source order."""
import argparse
import hashlib
import json
import re
from pathlib import Path
import sys
sys.dont_write_bytecode = True
from topology import vertex_shader
from storage import adapt_buffers
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from gallery_prune import ROOT, retained_shader_descriptors

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--project', type=Path, required=True)
parser.add_argument('--work', type=Path, required=True)
parser.add_argument('--out', type=Path, default=Path('website/unity/shaders'))
parser.add_argument('--gallery-root', type=Path,
                    help='Apply this gallery retirement registry; automatic only for the bundled gallery output')
args = parser.parse_args()
native = args.work / 'native'
out = args.out
(out / 'programs').mkdir(parents=True, exist_ok=True)

def blocks(source, kind):
    """Find complete balanced ShaderLab blocks. Programs were reduced to markers first."""
    pattern = re.compile(r'\b' + kind + r'\s*\{', re.I)
    matches = []
    pos = 0
    while found := pattern.search(source, pos):
        start, end = found.span()
        depth = 1
        while end < len(source) and depth:
            depth += (source[end] == '{') - (source[end] == '}')
            end += 1
        matches.append((start, end, source[found.end():end - 1]))
        pos = end
    return matches

def strip_blocks(source, ranges):
    for start, end, _ in reversed(ranges):
        source = source[:start] + ' ' + source[end:]
    return source

def render_state(source):
    value = r'(?:\[\w+\]|\w+)'
    state = {}
    for field in ('Cull', 'ZWrite', 'ZTest', 'ColorMask', 'BlendOp'):
        values = re.findall(r'\b' + field + r'\s+(' + value + r')', source, re.I)
        if values:
            state[field] = values[-1]
    blending = re.findall(r'\bBlend\s+(' + value + r')(?:[ \t]+(' + value + r'))?(?:[ \t]*,[ \t]*(' + value + r')[ \t]+(' + value + r'))?', source, re.I)
    if blending:
        state['Blend'] = ' '.join(filter(None, blending[-1]))
    stencil = blocks(source, 'Stencil')
    if stencil:
        for name, entry in re.findall(r'\b(Ref|ReadMask|WriteMask|Comp|Pass|Fail|ZFail)\s+(' + value + r')', stencil[-1][2], re.I):
            state['stencil' + name.lower()] = entry
    return state

def extract_structure(source):
    source = re.sub(r'//[^\r\n]*|/\*[\s\S]*?\*/', '', source)
    programs = []
    def marker(match):
        programs.append(match.group())
        return f' PROGRAM_{len(programs)-1} '
    reduced = re.sub(r'\b(?:CGPROGRAM|CGINCLUDE|HLSLPROGRAM|HLSLINCLUDE|GLSLPROGRAM)\b[\s\S]*?\b(?:ENDCG|ENDHLSL|ENDGLSL)\b', marker, source, flags=re.I)
    subs = blocks(reduced, 'SubShader')
    sub = subs[0][2] if subs else ''
    passes = blocks(sub, 'Pass')
    # Unity counts UsePass entries in SubShader.GetPass as well.
    passes += [(m.start(),m.end(),'') for m in re.finditer(r'\bUsePass\s+"[^"]+"',sub,re.I)]
    captures = blocks(sub,'GrabPass')
    passes += [(a,b,'ATLAS_GRAB') for a,b,_ in captures]
    passes.sort()
    capture_by_index = {}
    for a,b,text in captures:
        name = re.search(r'"([^"]+)"',text)
        capture_by_index[next(i for i,t in enumerate(passes) if t[0]==a)] = name[1] if name else '_GrabTexture'
    outer = strip_blocks(sub, passes)
    inherited = render_state(outer)
    grab = bool(re.search(r'\bGrabPass\b', sub, re.I))
    def get_source(text):
        return '\n'.join(programs[int(index)] for index in re.findall(r'\bPROGRAM_(\d+)', text))
    return [(dict(inherited, **render_state(part)), get_source(part) + '\n' + get_source(outer)) for _, _, part in passes], inherited, grab, source, capture_by_index

def specialize_webgl_headers(source):
    """Fold only the two known HLSLcc desktop headers after selecting the WebGL target."""
    if '##' in source or re.search(r'\b__LINE__\b|^\s*#\s*include\b', source, re.M):
        return source
    for flag, desktop, webgl in (
        ('HLSLCC_ENABLE_UNIFORM_BUFFERS', '#define UNITY_UNIFORM', '#define UNITY_UNIFORM uniform'),
        ('UNITY_SUPPORTS_UNIFORM_LOCATION',
         '#define UNITY_LOCATION(x) layout(location = x)\n#define UNITY_BINDING(x) layout(binding = x, std140)',
         '#define UNITY_LOCATION(x)\n#define UNITY_BINDING(x) layout(std140)'),
    ):
        header = f'#define {flag} 0\n#if {flag}\n{desktop}\n#else\n{webgl}\n#endif\n'
        before, found, after = source.partition(header)
        if not found or (before and not before.endswith('\n')):
            continue
        # A macro above the header may expand one of these names after the header.
        names = set(re.findall(r'\b\w+\b', before + after))
        definitions = [f'#define {flag} 0', *webgl.splitlines()]
        kept = [line + '\n' for line in definitions if line.split()[1].split('(')[0] in names]
        source = before + ''.join(kept) + after
    return source

def adapt_stage(source, vertex):
    source = re.sub(r'^#version[^\n]*\n', '', source.lstrip('\ufeff'), count=1)
    source = source.replace('#define HLSLCC_ENABLE_UNIFORM_BUFFERS 1', '#define HLSLCC_ENABLE_UNIFORM_BUFFERS 0')
    source = source.replace('#define UNITY_SUPPORTS_UNIFORM_LOCATION 1', '#define UNITY_SUPPORTS_UNIFORM_LOCATION 0')
    source = re.sub(r'^#extension GL_EXT_shader_texture_lod : enable\s*$', '', source, flags=re.M)
    source = source.replace('texture2DLodEXT(', 'textureLod(').replace('textureCubeLodEXT(', 'textureLod(')
    source = re.sub(r'layout\s*\(\s*location\s*=\s*\d+\s*\)\s+(?=(?:flat\s+)?' + ('out' if vertex else 'in') + r'\s)', '', source)
    cubes = re.findall(r'\bsamplerCube\s+(\w+)\s*;', source)
    if cubes:
        # The scene exporter stores Unity's six faces as a lossless equirectangular image.
        # Its inverse mapping preserves directions, including the handedness of longitude.
        helpers = """highp vec2 atlasCubeUV(highp vec3 d) {
    d = normalize(d);
    return vec2(atan(-d.z,d.x)/6.28318530718 + .5, asin(clamp(d.y,-1.,1.))/3.14159265359 + .5);
}
vec4 atlasCube(highp sampler2D s, highp vec3 d) { return texture(s,atlasCubeUV(d)); }
vec4 atlasCubeLod(highp sampler2D s, highp vec3 d, highp float lod) { return textureLod(s,atlasCubeUV(d),lod); }
"""
        for cube in cubes:
            source = re.sub(r'\bsamplerCube(\s+' + cube + r'\b)', r'sampler2D\1', source)
            for a,b in [('texture','atlasCube'),('textureLod','atlasCubeLod')]:
                source = re.sub(r'\b' + a + r'\(\s*(' + cube + r'\s*,)', b + r'(\1', source)
        source = source.replace('void main()',helpers + 'void main()',1)
    if vertex:
        def attribute(match):
            kind, original = match.groups()
            semantic = original.lower()[3:]
            if semantic == 'position0':
                attr, base, expr = 'position', 'vec3', 'position * vec3(1.,1.,-1.)'
            elif semantic == 'normal0':
                attr, base, expr = 'normal', 'vec3', 'normal * vec3(1.,1.,-1.)'
            elif semantic == 'tangent0':
                attr, base, expr = 'tangent', 'vec4', 'tangent * vec4(1.,1.,-1.,-1.)'
            elif semantic == 'color0':
                attr, base, expr = 'color', 'vec4', 'color'
            elif semantic.startswith('texcoord'):
                i = int(semantic[8:]); attr = 'uv' + (str(i) if i else ''); base, expr = 'vec2', attr
            else:
                return match.group()
            if kind != base:
                n = int(kind[-1]); b = int(base[-1])
                expr = (f'{kind}({expr},' + ','.join('1.' if k == 3 else '0.' for k in range(b,n)) + ')') if n > b else f'({expr}).{"xyzw"[:n]}'
            return f'in highp {base} {attr};\n#define {original} ({expr})'
        source = re.sub(r'\bin\s+(?:(?:highp|mediump|lowp)\s+)?(vec[234])\s+(in_\w+)\s*;', attribute, source)
    return source.strip() + '\n'

def compact(path, value):
    path.write_text(json.dumps(value,ensure_ascii=False,separators=(',',':')) + '\n', encoding='utf8')

index = {}
keyword_file=native/'variants.json'
variants={item['guid']:item for item in json.loads(keyword_file.read_text('utf8'))['items']} if keyword_file.is_file() else {}
shaders = json.loads((native / 'manifest.json').read_text('utf8'))['shaders']
for shader in shaders:
    guid = shader['guid']
    path = shader['path']
    if not (args.project / (path + '.meta')).exists():
        guid = hashlib.sha256(path.encode('utf8')).hexdigest()[:32]
    states, inherited, grab, original, captures = extract_structure((args.project / path).read_text('utf-8-sig',errors='replace'))
    programs = []
    info = {'name':shader['shader'], 'source':path, 'passes':[], 'needs':[]}
    for p in shader['passes']:
        if p['subshader'] != 0:
            continue
        i = p['index']
        state, code = states[i] if i < len(states) else (inherited, original)
        entry = {'index':i, 'name':p['name'], 'mode':p['lightMode']}
        info['passes'].append(entry)
        if i in captures:
            entry['action']='grab-pass'
            entry['texture']=captures[i]
            info['grabTexture']=captures[i]
            continue
        if re.search(r'#\s*pragma\s+(?:hull|domain)\b', code):
            entry['reason'] = 'tessellation'
        elif re.search(r'#\s*pragma\s+geometry\b', code):
            entry['reason'] = 'geometry'
        elif not p.get('vertex') or not p.get('fragment'):
            entry['reason'] = (p.get('failure') or 'Unity returned no GLES3 program').strip()[:280]
        adapter = None
        if entry.get('reason') in ('geometry','tessellation') and p.get('fragment'):
            adapter = vertex_shader(Path(path).stem)
            if adapter:
                entry['adapter'] = Path(path).stem
                info['needs'].append('mesh-topology' if entry['reason']=='geometry' else 'cpu-tessellation')
                del entry['reason']
        if path.endswith('/UnityShadow/ShadowReceiver.shader') and p['lightMode']=='FORWARDBASE' and 'reason' in entry:
            if "undeclared identifier 'shadow'" in entry['reason']:
                # The authored final line multiplies by an undefined name instead of the
                # attenuation computed on the previous line. The runtime binds Three's
                # shadow-map attenuation; retain the original compiler issue in the index.
                entry['sourceIssue']=entry.pop('reason')
                entry['adapter']='shadow-receiver'
                info['needs'].append('shadow-map')
                continue
        if 'reason' in entry:
            continue
        vertex = adapter or adapt_stage((native / p['vertex']).read_text('utf-8-sig'), True)
        fragment = adapt_stage((native / p['fragment']).read_text('utf-8-sig'), False)
        vertex, v_buffers = adapt_buffers(vertex)
        fragment, f_buffers = adapt_buffers(fragment)
        buffers = {**v_buffers, **f_buffers}
        if buffers:
            entry['buffers']=buffers
            if 'structured-buffer' not in info['needs']: info['needs'].append('structured-buffer')
        if re.search(r'\b(?:buffer|imageStore|atomicCounter|gl_InvocationID|gl_PrimitiveID|gs_TEXCOORD|ds_TEXCOORD)\b', vertex+fragment):
            entry['reason'] = 'unsupported GPU stage or storage buffer'
            continue
        variant=variants.get(shader['guid'], {})
        available=[record for record in variant.get('pairs',[]) if record['index']==i]
        base=next((record for record in available if record['key']==variant.get('defaultKey')),None)
        def variant_stages(record):
            vs=adapt_stage((native/record['vertex']).read_text('utf-8-sig'),True)
            fs=adapt_stage((native/record['fragment']).read_text('utf-8-sig'),False)
            return adapt_buffers(vs)[0],adapt_buffers(fs)[0]
        if base and not adapter:
            vertex,fragment=variant_stages(base)
        cooked=[{'index':i,'state':state,'vertex':vertex,'fragment':fragment,'keywords':['']}]
        for record in available:
            v,f=variant_stages(record)
            same=next((x for x in cooked if x['vertex']==v and x['fragment']==f),None)
            if same:same['keywords'].append(record['key'])
            else:cooked.append({'index':i,'state':state,'vertex':v,'fragment':f,'keywords':[record['key']]})
        if shader['shader'] == 'lcl/Mask/BoxMask':
            # The native display target saturates this diagnostic to a coverage value.
            # The HDR gallery also needs a defined hard edge when falloff reaches zero.
            for item in cooked:
                prefix = item['fragment'].split('void main()', 1)[0]
                item['fragment'] = prefix + """void main() {
    vec3 outside = max(abs(vs_TEXCOORD1 - _MaskCenter.xyz) - _MaskSize.xyz * .5, vec3(0.));
    float distanceToBox = length(outside);
    float coverage = _Falloff > 0. ? clamp(distanceToBox / _Falloff, 0., 1.) : float(distanceToBox > 0.);
    SV_Target0 = vec4(coverage);
}
"""
        if shader['shader']=='lcl/TextureSamplerState':
            for item in cooked:
                item['fragment']=item['fragment'].replace('void main()', 'uniform int _SamplerState;\nvec2 samplerUV(vec2 p){return (_SamplerState==7||_SamplerState==8)?clamp(abs(p),0.,1.):p;}\nvoid main()')
                item['fragment']=re.sub(r'texture\(_MainTex,\s*([\w.]+)\)', r'texture(_MainTex,samplerUV(\1))', item['fragment'])
        programs.extend(cooked)
        flags = []
        if grab: flags.append('grab-pass')
        if re.search(r'\b_Camera(?:Depth|DepthNormals|MotionVectors)Texture\b', vertex+fragment): flags.append('camera-texture')
        if re.search(r'(?i)\bStencil\s*\{', original): flags.append('stencil')
        if re.search(r'\bgl_FragDepth\b', fragment): flags.append('fragment-depth')
        if re.search(r'\b(?:_CameraOpaqueTexture|_CameraGBufferTexture\d)\b',fragment): flags.append('camera-texture')
        info['needs'] += [f for f in flags if f not in info['needs']]
    eligible = [p for p in info['passes'] if 'reason' not in p and 'action' not in p and p['mode'] not in {'SHADOWCASTER','META','DEFERRED','PREPASSBASE','PREPASSFINAL'}]
    primary = next((p for p in eligible if p['mode']=='FORWARDBASE'), next(iter(eligible),None))
    info['primary'] = primary['index'] if primary is not None else None
    credits={
        'Assets/Scenes/ShaderToy/sea.shader':['Seascape','Alexander Alekseev (TDM)','https://www.shadertoy.com/view/Ms2SD1','CC BY-NC-SA 3.0'],
        'Assets/Scenes/ShaderToy/fog.shader':['Protean clouds','nimitz (@stormoid)','https://www.shadertoy.com/view/3l23Rh','CC BY-NC-SA 3.0'],
        'Assets/Scenes/ShaderToy/sun.shader':['Star','flight404; noise by trisomie21','https://www.shadertoy.com/view/4dXGR4','See original author terms'],
    }
    if path in credits:
        title,author,url,terms=credits[path]
        info['credit']={'title':title,'author':author,'url':url,'terms':terms,'notice':'unity-shader-notices.md'}
    if programs:
        for program in programs:
            for stage in ('vertex', 'fragment'):
                program[stage] = specialize_webgl_headers(program[stage])
        compact(out/'programs'/(guid+'.unityshader'),{'defaults':shader['defaults'],'programs':programs,**({'credit':info['credit']} if 'credit' in info else {})})
    else:
        (out/'programs'/(guid+'.unityshader')).unlink(missing_ok=True)
    index[guid]=info
# The CLI also exports independent Unity projects and test fixtures. Their shaders
# must not be filtered by this repository's unrelated published catalog.
gallery_root = args.gallery_root
if gallery_root is None and out.resolve() == (ROOT / 'website/unity/shaders').resolve():
    gallery_root = ROOT
if gallery_root is not None:
    index = retained_shader_descriptors(gallery_root, index)
    for file in (out / 'programs').glob('*.unityshader'):
        if file.stem not in index:
            file.unlink()
compact(out/'index.json',index)
print(f'{len(index)} source shaders, {sum(s["primary"] is not None for s in index.values())} with a primary program, {sum(sum("reason" not in p for p in s["passes"]) for s in index.values())} prepared passes')
