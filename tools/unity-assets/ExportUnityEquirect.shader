Shader "Hidden/ExportUnityEquirect" {
 SubShader { Cull Off ZWrite Off ZTest Always
 Pass { CGPROGRAM
 #pragma vertex vert_img
 #pragma fragment frag
 #include "UnityCG.cginc"
 samplerCUBE _SourceCube;
 float4 frag(v2f_img i):SV_Target { float phi=(i.uv.x-.5)*6.2831853, theta=(i.uv.y-.5)*3.14159265; float c=cos(theta); return texCUBElod(_SourceCube,float4(c*cos(phi),sin(theta),-c*sin(phi),0)); }
 ENDCG }
 }
}