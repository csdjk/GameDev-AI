"""Translate Unity's read-only HLSLcc structured-buffer access to exact 32-bit texels."""
import re

def adapt_buffers(source):
    buffers={}
    structure=r'struct\s+(\w+)_type\s*\{\s*uint\[(\d+)\]\s+value;\s*\};'
    for name,stride in re.findall(structure,source):
        layout=r'layout\(\s*std430\s*,\s*binding\s*=\s*\d+\s*\)\s*readonly\s+buffer\s+'+name+r'\s*\{\s*'+name+r'_type\s+'+name+r'_buf\[\];\s*\};'
        if not re.search(layout,source):continue
        match=next(m for m in re.finditer(structure,source) if m[1]==name)
        source=source[:match.start()]+source[match.end():]
        tex='atlasData'+name
        get='atlasRead'+name
        fn=f"""uniform highp usampler2D {tex};
uniform highp int atlasCount{name};
highp uint {get}(highp int row,highp int field){{
    highp int address=row*{stride}+field;
    highp int pixel=address>>2;
    highp int width=textureSize({tex},0).x;
    return texelFetch({tex},ivec2(pixel%width,pixel/width),0)[address&3];
}}"""
        source=re.sub(layout,lambda _:fn,source,count=1)
        source=source.replace(name+'_buf.length()', 'atlasCount'+name)
        source=re.sub(name+r'_buf\[([^\]]+)\]\.value\[([^\]]+)\]',lambda m:get+'(int('+m[1]+'),int('+m[2]+'))',source)
        buffers[name]=int(stride)
    return source,buffers
