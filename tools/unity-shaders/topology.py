"""Vertex equivalents for the ten authored Vulkan/D3D topology examples.

The runtime expands the original triangle/point data; Unity's original compiled fragment
program is kept. GeometryShader4 deliberately projects its clip-space values a second
time, matching the source exercise. Coordinates passed to Unity math use left-handed Z.
"""
BASIC = """precision highp float;
in vec3 position;
in vec3 normal;
in vec2 uv;
uniform mat4 modelViewMatrix, projectionMatrix;
vec4 clip(vec3 p){return projectionMatrix*modelViewMatrix*vec4(p,1.);}
"""
FRAMES = """uniform vec4 hlslcc_mtx4x4unity_ObjectToWorld[4];
uniform vec4 hlslcc_mtx4x4unity_WorldToObject[4];
"""
def vertex_shader(stem):
    if stem in ('GeometryShader1','GeometryShader2','TessellDemo1','DistanceBasedTessell'):
        return BASIC + 'void main(){ gl_Position=clip(position); gl_PointSize=1.; }'
    if stem == 'GeometryShader3':
        return BASIC + """in vec3 atlasFace;
in float atlasRandom;
uniform float _Power;
void main(){ gl_Position=clip(position+atlasFace*_Power*atlasRandom); }"""
    if stem == 'GeometryShader4':
        return BASIC + """in vec3 atlasFace;
in float atlasRandom;
in float atlasTip;
uniform float _Power;
uniform float _Length;
void main(){
    vec4 p=clip(position);
    vec3 n=atlasFace*vec3(1.,1.,-1.);
    vec3 q=p.xyz + n*(_Power*atlasRandom - atlasTip*_Length);
    gl_Position=clip(q*vec3(1.,1.,-1.));
}"""
    if stem in ('Geometry_hair','Geometry_particl'):
        hair=stem=='Geometry_hair'
        return BASIC + """in vec3 atlasFace;
in float atlasTip;
uniform vec4 _MainTex_ST;
out highp vec2 gs_TEXCOORD0;
""" + ('uniform float _Length; out highp vec4 gs_COLOR0;' if hair else 'uniform float _Size;') + """
void main(){
    gs_TEXCOORD0=uv*_MainTex_ST.xy+_MainTex_ST.zw;
    """ + ('gs_COLOR0=vec4(vec3(atlasTip),1.); gl_Position=clip(position+atlasFace*_Length*atlasTip);' if hair else 'gl_Position=clip(position+atlasFace*_Size); gl_PointSize=1.;') + """
}"""
    if stem == 'FloorShader':
        return BASIC + FRAMES + """uniform sampler2D _MaskTex;
uniform float _Displacement;
out highp vec2 ds_TEXCOORD0;
out highp vec3 ds_TEXCOORD1;
void main(){
    ds_TEXCOORD0=uv;
    mat4 inverseModel=mat4(hlslcc_mtx4x4unity_WorldToObject[0],hlslcc_mtx4x4unity_WorldToObject[1],hlslcc_mtx4x4unity_WorldToObject[2],hlslcc_mtx4x4unity_WorldToObject[3]);
    ds_TEXCOORD1=transpose(mat3(inverseModel))*(normal*vec3(1.,1.,-1.));
    gl_Position=clip(position+normal*(_Displacement-textureLod(_MaskTex,uv,0.).r));
}"""
    if stem == 'SnowGround':
        return BASIC + FRAMES + """uniform sampler2D _MaskTex;
uniform sampler2D _HeightNoiseTex;
uniform vec4 _GroundTex_ST;
uniform vec4 _HeightNoiseTex_ST;
uniform mat4 _GroundCameraMatrixVP;
uniform float _SnikPower;
uniform float _Displacement;
uniform float _HeightPower;
out highp vec4 ds_NORMAL0;
out highp vec2 ds_TEXCOORD0;
out highp vec4 ds_TEXCOORD1;
out highp vec4 ds_TEXCOORD2;
void main(){
    mat4 model=mat4(hlslcc_mtx4x4unity_ObjectToWorld[0],hlslcc_mtx4x4unity_ObjectToWorld[1],hlslcc_mtx4x4unity_ObjectToWorld[2],hlslcc_mtx4x4unity_ObjectToWorld[3]);
    ds_TEXCOORD0=uv*_GroundTex_ST.xy+_GroundTex_ST.zw;
    ds_NORMAL0=vec4(normal*vec3(1.,1.,-1.),0.);
    vec4 q=_GroundCameraMatrixVP*model*vec4(position*vec3(1.,1.,-1.),1.);
    ds_TEXCOORD2=vec4((q.xy+q.ww)*.5,q.zw);
    ds_TEXCOORD1=vec4(ds_TEXCOORD0*_HeightNoiseTex_ST.xy+_HeightNoiseTex_ST.zw,0.,0.);
    float height=textureLod(_HeightNoiseTex,ds_TEXCOORD1.xy,0.).r*_HeightPower;
    float imprint=textureLod(_MaskTex,ds_TEXCOORD2.xy,ds_TEXCOORD2.w).r*_SnikPower;
    gl_Position=clip(position+normal*(height-imprint+_Displacement));
}"""
    return None
