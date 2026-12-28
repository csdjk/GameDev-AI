import * as T from "three";
import { slider } from "./behaviors/types";
import type { Item } from "./index-types";
import type { SceneResources } from "./viewer";

// A redistributable alpha sprite for the UI lessons. The facets, frame and
// lettering share one RGBA surface so the original discard clips all of them.
function relicSprite(card: boolean, banner: boolean) {
  const art = document.createElement("canvas");
  art.width = 512;
  art.height = card ? 640 : 512;
  const c = art.getContext("2d")!;
  c.translate(256,card?276:256);
  const path = (points:number[][],fill:string|CanvasGradient,stroke?:string,width=2) => {
    c.beginPath(); points.forEach(([x,y])=>c.lineTo(x,y)); c.closePath();
    c.fillStyle=fill; c.fill();
    if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke();}
  };
  if(card||banner){
    const top=card?-256:-250, bottom=card?342:250;
    const panel=c.createRadialGradient(-45,-44,10,0,0,340);
    panel.addColorStop(0,"#296e91"); panel.addColorStop(.68,"#102d4a"); panel.addColorStop(1,"#0b132b");
    const corners=[[-222,top], [222,top], [243,top+21], [243,bottom-21], [222,bottom],[-222,bottom],[-243,bottom-21],[-243,top+21]];
    path(corners,panel,"#bb8b4d",8);
    path(corners.map(([x,y])=>[x*.955,y*.96]),"transparent","#ffe6a3",2);
    for(const r of [165,180,212]){
      c.beginPath(); c.arc(0,0,r,0,2*Math.PI);c.strokeStyle="#e6c88680";c.lineWidth=2;c.stroke();
    }
    for (let i=0;i<48;i++){
      c.rotate(Math.PI/24); c.fillStyle=i%6?"#efcf8788":"#fce1a2";
      c.fillRect(-1.4,184,2.8,i%6?9:21);
    }
    if(card){
      c.textAlign="center"; c.fillStyle="#fce3ae"; c.font="bold 34px Georgia";
      c.fillText("A S T R A",0,286);
      for(let x=-50;x<=50;x+=25) path([[x,298],[x+5,305],[x,312],[x-5,305]],"#e1b358");
    }
    c.scale(.78,.78);
  }
  if(!card) {
    c.save();
    const ring=c.createLinearGradient(-115,-110,118,120);
    ring.addColorStop(0,"#f9dd96"); ring.addColorStop(.52,"#feecc1");ring.addColorStop(1,"#98602c");
    for(const r of [134,145]){
      c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.strokeStyle=ring;c.lineWidth=r===134?7:3;c.stroke();
    }
    for(let i=0;i<8;i++){
      c.rotate(Math.PI/4);
      path([[-5,-138],[0,-157],[5,-138],[0,-126]],"#d6fdff","#98612a",2);
      path([[-11,-129],[0,-139],[11,-129],[0,-114]],"#08bdd5","#ffdf8b",2.5);
    }
    c.restore();
  }
  const points=Array.from({length:16},(_,i)=>{
    const a=i*Math.PI/8, radius=i%2 ? 90 : i%4 ? 147 : 230;
    return [Math.sin(a)*radius,-Math.cos(a)*radius];
  });
  const gold=c.createLinearGradient(-90,-180,100,180);
  gold.addColorStop(0,"#fff6c2");gold.addColorStop(.54,"#efbc5b");gold.addColorStop(1,"#a55025");
  c.lineJoin="round";
  path(points,gold,"#ffe7a5",7);
  for(let i=0;i<16;i+=2) path([[0,0],points[i],points[i+1]],i%4?"#9e5732":"#b56a30");
  path([[0,-134],[75,0],[0,134],[-75,0]],"#091e36","#ffecb2",7);
  const gem=[[0,-111],[58,0],[0,111],[-58,0]];
  ["#75fff6","#068bbc","#2459a6","#3fdded"].forEach((fill,i)=>
    path([[-13,-17],gem[i],gem[(i+1)%4]],fill));
  path([[-13,-48],[-8,-23],[10,-17],[-8,-12],[-13,7],[-17,-12],[-34,-17],[-17,-23]],"#fff");
  return new T.CanvasTexture(art);
}

export function spriteStudy(item: Item, data: SceneResources | undefined, primary?: T.ShaderMaterial) {
  if (item.group !== "Shader2D" || !/^(Distortion(Self)?|Fog|outline|UI-Disolve|UI-OldPhoto)$/i.test(item.name)) return;
  const material = primary ?? [...(data?.materials.values() ?? [])].find(m =>
    m instanceof T.ShaderMaterial && m.userData.unity?.shaderPath?.includes("/Shader2D/"));
  if (!(material instanceof T.ShaderMaterial)) throw Error("Missing sprite study material");
  const u=material.uniforms;
  const dissolve=item.name==="UI-Disolve", outline=item.name.toLowerCase()==="outline";
  const banner=item.name==="DistortionSelf", card=dissolve && item.kind==="scene";
  const sourceId=data?.manifest.nodes.find(n=>n.image?.spriteTexture)?.image?.spriteTexture
    ?? data?.manifest.nodes.find(n=>n.sprite?.texture)?.sprite?.texture;
  let tex:T.Texture;
  if (dissolve||outline||banner) tex=relicSprite(card,banner);
  else {
    const source=sourceId ? data?.textures.get(sourceId) : u._MainTex.value as T.Texture;
    if (!source) throw Error("Missing source photo for "+item.name);
    tex=source.clone();
  }
  tex.colorSpace=T.NoColorSpace;
  tex.wrapS=tex.wrapT=T.ClampToEdgeWrapping;
  tex.needsUpdate=true;
  u._MainTex.value=tex;
  const image=tex.image as {width:number;height:number};
  if(u._MainTex_TexelSize) u._MainTex_TexelSize.value=[1/image.width,1/image.height,image.width,image.height];
  if(u._MainTex_ST) u._MainTex_ST.value=[1,1,0,0];
  if (dissolve) {
    // This shader measures distance in local canvas pixels, before the panel scale.
    u._MaxDistance.value=card ? 360 : 245;
    u._Threshold.value=card ? .74 : .61;
    u._EdgeLength.value=.085;
    u._EdgeBlur.value=.32;
    u._NoiseStrength.value=.47;
    u._CenterPoint.value=[-45,-16,0,0];
    u._EdgeFirstColor.value=[1,.36,.09,1];
    u._EdgeSecondColor.value=[1,.93,.39,1];
    const heat = u.emberRadiance={value:.86};
    material.userData.studyFields=[
      slider("Ember glow","灼边辉光",heat.value,0,2,.01,v=>heat.value=v),
    ];
    const output="SV_Target0 = u_xlat2;";
    if (!material.fragmentShader.includes(output)) throw new Error("UI dissolve output changed");
    material.fragmentShader=material.fragmentShader
      .replace("void main()", "uniform float emberRadiance; void main()")
      .replace("u_xlat0.x / _MaxDistance", "u_xlat0.x / max(.0001,_MaxDistance)")
      .replace("u_xlat0.x / _EdgeLength", "u_xlat0.x / max(.0001,_EdgeLength)")
      .replace("u_xlat0.x / _EdgeBlur", "u_xlat0.x / max(.0001,_EdgeBlur)")
      .replace(output, `
        float edge=1.-smoothstep(.08,.93,u_xlat0.x);
        float grain=texture(_NoiseTex,vs_TEXCOORD0.xy*4.1).r;
        vec3 radiance=mix(_EdgeFirstColor.rgb,_EdgeSecondColor.rgb,grain);
        u_xlat2.rgb+=emberRadiance*edge*radiance*(.19+.66*grain*grain);
        SV_Target0 = u_xlat2;`);
  }
  if(outline) {
    u._lineColor.value=[.09,.91,1.,1];
    u._lineWidth.value=4;
    const bloom=u.edgeHalo={value:.56};
    material.userData.studyFields=[
      slider("Outline glow","轮廓辉光",bloom.value,0,1,.01,v=>bloom.value=v),
    ];
    material.fragmentShader=material.fragmentShader
      .replace("void main()", "uniform float edgeHalo; void main()")
      .replace("SV_Target0 = u_xlat1;", `
        vec2 delta=_MainTex_TexelSize.xy*_lineWidth;
        float halo=0.;
        for(int i=0;i<8;i++){
          float a=float(i)*.78539816;
          vec2 dir=vec2(sin(a),cos(a))*delta;
          halo+=texture(_MainTex,vs_TEXCOORD0.xy+dir*1.5).a;
          halo+=.38*texture(_MainTex,vs_TEXCOORD0.xy+dir*3.).a;
        }
        float light=halo*edgeHalo*.115;
        u_xlat1.rgb=mix(_lineColor.rgb,u_xlat1.rgb,u_xlat1.a);
        u_xlat1.a=max(u_xlat1.a,light);
        SV_Target0 = u_xlat1;`);
  }
  if(item.name==="UI-OldPhoto") {
    const wear=u.paperAge={value:.62};
    material.userData.studyFields=[
      slider("Print grain","相纸颗粒",wear.value,0,1,.01,v=>wear.value=v),
    ];
    material.fragmentShader=material.fragmentShader
      .replace("void main()", "uniform float paperAge; void main()")
      .replace("SV_Target0.xyz = vec3(vec3(_OldPower, _OldPower, _OldPower)) * u_xlat16_2.xyz + u_xlat16_1.xyz;", `
        vec3 sepia=u_xlat16_2.xyz+u_xlat16_1.xyz;
        vec2 p=vs_TEXCOORD0.xy;
        float grain=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        float falloff=smoothstep(.18,.71,length(p-.5));
        sepia=sepia/(1.+.48*max(sepia-.68,vec3(0.)));
        sepia=sepia*vec3(1.,.90,.85)+vec3(.055,.041,.027);
        sepia*=1.-.29*falloff;
        sepia+=paperAge*(grain-.5)*.155;
        SV_Target0.xyz=mix(u_xlat16_1.xyz,sepia,_OldPower);`);
  }
  if (item.name==="Fog" || banner || item.name==="Distortion") {
    // Keep a still foreground (or a stitched border) around the moving layer.
    const fog=item.name==="Fog";
    const falloff=u.layerFalloff={value:fog?.34:banner?.26:.33};
    material.userData.studyFields=[
      fog ? slider("Mist horizon","雾带高度",falloff.value,.08,.86,.01,v=>falloff.value=v)
        : slider("Distortion radius","扭曲范围",falloff.value,.08,.42,.01,v=>falloff.value=v),
    ];
    if(fog){
      u._FogDensity.value=4.83;
      u._Color.value.set([.44,.63,.85,1]);
    }else {
      u._HeatForceX.value=banner?.067:.062;
      u._HeatForceY.value=banner?.044:.029;
    }
    material.fragmentShader=material.fragmentShader.replace(/void\s+main\s*\(\s*\)/,"void movingLayer()")+`
      uniform float layerFalloff;
      void main(){
        movingLayer();
        vec2 uv=vs_TEXCOORD0.xy;
        vec4 base=texture(_MainTex,uv);
        ${fog?`
          float ridge=uv.y+.044*sin(uv.x*11.+_Time.y*.29)+.036*cos(19.*uv.x-_Time.y*.21);
          float mist=smoothstep(layerFalloff-.20,layerFalloff+.26,ridge);
          float sky=smoothstep(.51,.91,uv.y);
          vec3 scatter=mix(SV_Target0.rgb,base.rgb*vec3(1.048,.99,.92),sky*.68);
          SV_Target0=vec4(mix(base.rgb,scatter,mist),base.a);`:`
          float r=length(uv-.5);
          float mask=1.-smoothstep(layerFalloff*.61,min(.493,layerFalloff+.14),r);
          vec2 flow=(texture(_NoiseTex,vs_TEXCOORD0.zw+vec2(_Uspeed,_Vspeed)*_Time.y*.19).gr-.5);
          vec2 shift=flow*vec2(_HeatForceX,_HeatForceY)*.28;
          vec3 layer=SV_Target0.rgb;
          layer.r=mix(layer.r,texture(_MainTex,uv+shift).r,.24);
          layer.b=mix(layer.b,texture(_MainTex,uv-shift).b,.24);
          SV_Target0=mix(base,vec4(layer,SV_Target0.a),mask);`}
      }`;
  }
  material.depthTest=material.depthWrite=false;
  material.transparent=true;
  material.blending=T.NormalBlending;
  const geometry=new T.PlaneGeometry(image.width,image.height);
  geometry.setAttribute("color",new T.BufferAttribute(new Float32Array(16).fill(1),4));
  const panel=new T.Mesh(geometry,material);
  const fill = item.name==="UI-OldPhoto"||item.name==="Fog"||item.name==="Distortion";
  return {
    panel,
    layout(w:number,h:number){
      const sx=w/image.width, sy=h/image.height;
      const factor=fill?Math.max(sx,sy):Math.min(sx,sy)*.88;
      panel.scale.set(factor,factor,1); panel.position.set(w*.5,h*.5,0);
    },
    dispose(){geometry.dispose();tex.dispose();},
  };
}
