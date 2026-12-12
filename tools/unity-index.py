"""Index every Unity scene and GPU program by its stable asset GUID."""
import argparse
import json
from hashlib import sha256
from pathlib import Path
import re
import subprocess
import sys
sys.dont_write_bytecode = True
sys.path.insert(0,str(Path(__file__).resolve().parent / "unity-shaders"))
from script_links import extend_script_links
from collections import defaultdict
from gallery_prune import ROOT, curate_unity, retired

GUID = re.compile(rb"(?m)^guid:\s*([0-9a-f]{32})")
LINK = re.compile(rb"\bguid:\s*([0-9a-f]{32})")
TEXT = {".unity", ".prefab", ".mat", ".asset", ".controller", ".anim", ".overridecontroller", ".playable", ".rendertexture", ".terrainlayer", ".spriteatlas", ".physicmaterial"}
PROGRAMS = {".shader": "shader", ".compute": "compute"}
MODELS = {".fbx", ".obj", ".dae", ".blend", ".3ds"}
IMAGES = {".png", ".jpg", ".jpeg", ".tga", ".psd", ".tif", ".tiff", ".exr", ".hdr", ".cubemap", ".dds", ".bmp"}
PROPERTY = re.compile(r'(?m)^\s*(?:\[[^\]\r\n]*\]\s*)*([_A-Za-z]\w*)\s*\(\s*"([^"]*)"\s*,\s*((?i:range)\s*\([^)]*\)|[A-Za-z0-9]+)\s*\)\s*=\s*("[^"]*"|\([^)]*\)|[-+\w.eE]+)')
GROUPS = {"AnimationSimulation":"动画模拟","Anisotropy":"各向异性","Character":"角色","CommandBuffer":"命令缓冲","ComputeShader":"计算着色器","ddxddy":"屏幕导数","Depth":"深度","FilmInterference":"薄膜干涉","GeometryShader":"几何着色器","GPUInstance":"GPU 实例化","Graphics":"图形学","IntertorMapping":"室内映射","LearnShader":"着色器基础","Lighting":"光照","Mask":"遮罩","Matcap":"材质捕捉","Noise":"噪声","OtherShader":"材质练习","OutLine":"描边","ParallaxMapping":"视差映射","PBR":"物理渲染","PrefabPainter":"预制体绘制","Projection":"投影","RayTracing":"光线追踪","Reflections":"反射","RenderDoc":"图形调试","ScreenEffect":"屏幕特效","SDF":"有向距离场","Shader2D":"二维特效","ShaderGUI":"材质面板","ShaderOptimization":"着色器优化","ShaderToy":"程序化图形","Shadows":"阴影","Stencil":"模板测试","SubsurfaceScattering":"次表面散射","TessellShader":"曲面细分","Test":"综合实验","TexturePainter":"纹理绘制","TextureSamplerState":"纹理采样","ToneMapping":"色调映射","ToonShading":"卡通渲染","TriplanarMapping":"三平面映射","ViewSampleTexture":"视图空间采样","Water":"水体","Shader":"通用着色器","Models":"模型材质","LcL-Tools-Unity":"工具依赖"}
def build(root):
    assets = root / "Assets"
    if not assets.is_dir():
        raise ValueError("Expected a Unity project with an Assets directory")
    files = {}
    names = {}
    for meta in sorted(assets.rglob("*.meta")):
        path = meta.with_suffix("")
        if path.is_file():
            with meta.open("rb") as handle:
                match = GUID.search(handle.read(512))
            if match:
                key = match[1].decode()
                files[key] = path
                names[key] = path.relative_to(root).as_posix()
    for path in sorted(assets.rglob("*")):
        if path.suffix.lower() in PROGRAMS and not path.with_suffix(path.suffix + ".meta").exists():
            relative = path.relative_to(root).as_posix()
            key = sha256(relative.encode("utf8")).hexdigest()[:32]
            files[key], names[key] = path, relative
    deps = {}
    def children(i):
        if i not in deps:
            path = files[i]
            refs = set()
            if path.suffix.lower() in TEXT:
                with path.open("rb") as handle:
                    if handle.read(8).startswith(b"%YAML"):
                        handle.seek(0)
                        refs.update(g.decode() for g in LINK.findall(handle.read()))
            deps[i] = refs.intersection(files)
        return deps[i]
    def reachable(id):
        found = set()
        todo = [id]
        while todo:
            head = todo.pop()
            new = children(head) - found
            found.update(new)
            todo.extend(new)
        return sorted(found - {id}, key=names.get)
    def packed(seq):
        return [{"id":k, "path":names[k]} for k in seq]
    scenes, programs = [], []
    usage = defaultdict(list)
    for id, path in sorted(files.items(),key=lambda e:names[e[0]]):
        rel = names[id]
        ext = path.suffix.lower()
        if ext not in (".unity", *PROGRAMS):
            continue
        parts = rel.split("/")
        group = parts[2] if parts[1] == "Scenes" else parts[1]
        row = {"id":id,"name":path.stem,"path":rel,"group":group}
        if ext == ".unity":
            hits = reachable(id)
            def select(suffixes):
                return [k for k in hits if files[k].suffix.lower() in suffixes]
            row.update(kind="scene", programs=select(PROGRAMS), scripts=packed(select({".cs"})), materials=packed(select({".mat"})), models=packed(select(MODELS)), textures=packed(select(IMAGES)))
            for k in row["programs"]:
                usage[k].append(id)
            scenes.append(row)
        else:
            raw = path.read_text("utf-8-sig",errors="replace")
            name = re.search(r'(?m)^\s*Shader\s+"([^"]+)"',raw)
            row.update(kind=PROGRAMS[ext], shaderName=name[1] if name else path.stem,
                       properties=[{"key":a,"label":b,"type":re.sub(r"(?i)^range\s*\(", "Range(", c),"default":d} for a,b,c,d in PROPERTY.findall(raw)],
                       kernels=re.findall(r'(?m)^\s*#pragma\s+kernel\s+(\w+)',raw))
            programs.append(row)
    for row in programs:
        row["scenes"] = usage[row["id"]]
    extend_script_links(root,scenes,programs)
    rev = subprocess.check_output(["git","-C",str(root),"rev-parse","HEAD"],text=True).strip()
    origin = subprocess.check_output(["git","-C",str(root),"remote","get-url","origin"],text=True).strip().removesuffix(".git")
    if origin.startswith("git@github.com:"):
        origin = "https://github.com/" + origin.split(":",1)[1]
    modules = []
    for line in subprocess.check_output(["git","-C",str(root),"submodule","status"],text=True).splitlines():
        sha, path = line.strip().lstrip("+-").split()[:2]
        url = subprocess.check_output(["git","-C",str(root/path),"remote","get-url","origin"],text=True).strip().removesuffix(".git")
        modules.append({"path":path,"url":url,"revision":sha})
    return curate_unity({"source":origin,"revision":rev,"modules":modules,"groups":GROUPS,"scenes":scenes,"programs":programs}, retired(), ROOT / "website/public/unity-assets")

if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("project",type=Path)
    ap.add_argument("--out",type=Path,default=Path("website/public/unity-index.json"))
    args = ap.parse_args()
    result = build(args.project.resolve())
    args.out.parent.mkdir(parents=True,exist_ok=True)
    args.out.write_text(json.dumps(result,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf8")
    print(f"{len(result['scenes'])} scenes, {len(result['programs'])} programs, {args.out.stat().st_size:,} bytes")
