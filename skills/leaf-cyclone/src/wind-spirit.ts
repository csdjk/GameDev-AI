import * as T from "three";
import type { sequence } from "../../../website/rendering/elemental";

// Loft the muzzle, whisker roots, folded fins and branches in a frame whose
// x-axis points along the wind. Each loop shares the previous loop's seam.
type Section = [number, number, number, number, number?];
function crest() {
  const xyz:number[]=[],uv:number[]=[],indices:number[]=[];
  const zAxis=new T.Vector3(0,0,1);
  function loft(finish:number, path:Section[], sides=12) {
    const rows=path.map(([x,y,z])=>new T.Vector3(x,y,z));
    for(let i=0;i<rows.length;i++){
      const at=rows[i], start=xyz.length/3;
      const dir=rows[Math.min(rows.length-1,i+1)].clone().sub(rows[Math.max(0,i-1)]).normalize();
      const up=zAxis.clone().cross(dir).normalize(), side=dir.clone().cross(up);
      const [,,,ry,rz=ry]=path[i];
      for(let j=0;j<sides;j++){
        const a=j*2*Math.PI/sides;
        const p=at.clone().addScaledVector(up,ry*Math.cos(a)).addScaledVector(side,rz*Math.sin(a));
        xyz.push(p.x,p.y,p.z);
        uv.push(finish,i/(path.length-1));
        if(!i)continue;
        const k=start+j,n=start+(j+1)%sides;
        indices.push(k-sides,n-sides,k,n-sides,n,k);
      }
    }
  }
  loft(0,[[-.31,0,0,.082,.13],[-.18,.034,0,.159,.186],[0,.041,0,.174,.212],
    [.146,.021,0,.127,.174],[.24,-.025,0,.083,.139],[.427,-.033,0,.082,.106],
    [.492,-.016,0,.071,.094],[.521,-.016,0,.008,.014]],20);
  loft(1,[[-.18,-.066,0,.042,.082],[.029,-.09,0,.091,.149],
    [.21,-.13,0,.061,.127],[.39,-.138,0,.04,.097],[.469,-.111,0,.016,.056]],16);
  loft(2,[[.461,.005,0,.034,.103],[.495,.004,0,.053,.095],[.534,-.023,0,.001]]);
  loft(3,[[.22,.081,0,.001],[.09,.163,0,.043,.056],[-.083,.23,0,.049,.069],
    [-.293,.329,0,.031,.036],[-.39,.421,0,.001]]);
  for(const s of [-1,1]){
    function pair(k:number,path:Section[]){
      loft(k,path.map(([x,y,z,r,w])=>[x,y,z*s,r,w]));
    }
    // Narrow shadow, amber iris and a raised pale brow.
    pair(2,[[.181,.004,.152,.002],[.106,.036,.174,.055,.03],[-.019,.074,.195,.012]]);
    pair(4,[[.163,.017,.17,.001],[.106,.039,.198,.027,.013],[.012,.071,.21,.003]]);
    pair(1,[[.188,.033,.157,.004],[.067,.098,.183,.026,.034],[-.104,.128,.222,.037,.03],[-.26,.261,.278,.001]]);
    pair(1,[[.42,-.067,.064,.001],[.217,-.056,.134,.019],[.035,-.028,.192,.029],[-.18,-.003,.242,.037],[-.478,.128,.35,.001]]);
    pair(3,[[.06,-.074,.18,.002],[-.109,-.057,.22,.026],[-.24,.022,.283,.032],[-.395,.028,.32,.001]]);
    pair(3,[[.421,.009,.061,.003],[.424,.038,.079,.022,.019],[.487,.052,.093,.003]]);
    // Two swept antlers with tines and a flared, leaf-like mane.
    pair(3,[[-.073,.138,.097,.056],[-.188,.237,.154,.04],[-.346,.278,.184,.032],
      [-.526,.362,.217,.021],[-.679,.492,.269,.001]]);
    pair(3,[[-.322,.278,.194,.027],[-.337,.402,.188,.018],[-.414,.523,.198,.001]]);
    pair(3,[[-.478,.343,.215,.02],[-.632,.356,.255,.012],[-.791,.426,.266,.001]]);
    pair(0,[[-.09,.064,.186,.015],[-.238,.144,.307,.089,.033],[-.384,.222,.389,.001]]);
    for(let j=0;j<5;j++){
      const y=.151-j*.072,z=.18+.043*Math.sin(.85*j);
      pair(j%2===0?5:1,[[-.086,y*.75,z*.71,.011],[-.208,y,z,.075,.065],
        [-.42-.04*j,y*1.43+.057,z+.048,.063,.042],[-.78+.027*j,1.49*y+.022,z+.074,.002]]);
    }
  }
  const shape=new T.BufferGeometry();
  shape.setAttribute("position",new T.Float32BufferAttribute(xyz,3));
  shape.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
  shape.setIndex(indices);
  shape.computeVertexNormals();
  return shape;
}

export function windSpirit(fx:ReturnType<typeof sequence>,air:string) {
  const current=air+/* glsl */`
    varying vec3 windNormal;
    #ifdef IS_VERTEX
    vec3 trail(float d){
      float c=clockTime()-.8;
      float h=.822-.097*d+.047*sin(2.*c-.3-1.7*d);
      float a=1.48+1.56*c-.16*sin(c*1.8)-d*(.81+.198*turns);
      h+=.035*sin(2.*a+1.9*c);
      float r=.183+.21*bell(d-2.5,1.19)+.069*cos(2.15*d+c);
      vec3 q=flow(h,a,r);
      q.y+=.089*sin(1.3*d-1.8*c)+(.397-.155*contactPoint.w)*bell(d,.996);
      return q;
    }
    mat3 axes(float d){
      vec3 tangent=normalize(trail(d-.01)-trail(d+.01));
      vec3 side=normalize(cross(tangent,vec3(0.,1.,0.)));
      return mat3(tangent,cross(side,tangent),side);
    }
    float widthAt(float d){
      return (.151+.042*bell(d-.59,.26)+.035*cos(d*3.5-clockTime()*2.3))*(1.-smoothstep(2.5,7.3,d));
    }
    #endif
  `;
  fx.layer(crest(),`
      mat3 frame=axes(.0);
      float f=smoothstep(.38,.78,-position.x);
      pos.yz+=f*.053*vec2(sin(clockTime()*7.),cos(clockTime()*3.));
      pos=trail(.0)+frame*pos;
      windNormal=frame*normal;
    `,`
      if(leaves<.5)discard;
      vec3 n=normalize(windNormal),v=normalize(cameraPosition-point3);
      float rim=pow(1.-abs(dot(n,v)),2.3);
      float sun=.28+.72*sat(dot(n,normalize(vec3(.1,.86,.6))));
      float spec=pow(sat(dot(n,normalize(v+vec3(-.53,.75,.38)))),32.);
      float mode=st.x;
      vec3 jade=tint*vec3(.008,.126,.37)+vec3(.003,.001,.025);
      vec3 pearl=vec3(.84,.69,.45)+.19*tint;
      vec3 gold=mix(vec3(.73,.11,.008),vec3(1.83,.94,.117),.24+.76*st.y);
      vec3 color=mode<.5?jade:mode<1.5?pearl:mode<2.5?vec3(.009,.003,.02):mode<3.5?gold:
        mode<4.5?vec3(4.32,1.85,.023):mix(jade,tint*1.32,st.y);
      col=color*sun+(.21*rim+.75*spec)*pearl;
      if(mode>2.5)col+=color*(.17+.17*rim);
      if(mode>4.5)col*=.34;
      if(mode>3.5&&mode<4.5)col+=vec3(1.5,.9,.12);
    `,"solid",1,current);
  // The body is a translucent crest on the primary gust. The scales fade
  // progressively into the spiral as it reaches the bottom of the funnel.
  const body=fx.strip(1,208,`
      float d=.12+uv.x*7.;
      mat3 frame=axes(d);
      float a=uv.y*tau;
      float r=widthAt(d);
      float fin=pow(sat(cos(a)),15.)*(.46+.46*sin(d*21.+.7));
      windNormal=frame*vec3(0.,cos(a),sin(a));
      pos=trail(d)+windNormal*(1.+fin)*r;
    `,`
      if(leaves<.5)discard;
      float d=st.x;
      if(d>.724)discard;
      vec3 n=normalize(windNormal),v=normalize(cameraPosition-point3);
      float rim=sq(1.-abs(dot(v,n)));
      float sun=sat(.53+.45*n.y-.18*n.x);
      float k=cos(st.y*tau);
      vec2 coords=vec2(d*49.,st.y*12.);
      float scale=abs(fract(coords.x+.21*cos(coords.y*tau))-.5);
      float filigree=1.-smoothstep(.0,.12+fwidth(coords.x),scale);
      float crest=smoothstep(.964,.999,k);
      float belly=1.-smoothstep(-.78,-.37,k);
      col=mix(tint*vec3(.004,.028,.136),tint*vec3(.036,.52,.72),sun*sun);
      col+=vec3(.26,.35,.16)*(belly+filigree*.52);
      col+=tint*rim*.59+vec3(1.83,.71,.037)*crest;
      opacity=(.96+.03*rim)*(1.-smoothstep(.049,.69,d));
    `,"glass",30,current);
  body.material.side=T.FrontSide;
  body.material.depthWrite=true;
  body.renderOrder=1;
  fx.strip(10,64,`
      float x=uv.x,side=mod(id,2.)*2.-1.;
      float c=clockTime();
      float h=id<1.5?.11:.22+.094*seed.y;
      float d=x*(1.59+1.18*seed.z);
      mat3 frame=axes(d);
      float a=c*6.4-x*9.+seed.y;
      vec3 local=vec3(.0,.035+.12*sin(a)+.098*seed.y,side*(h+.09*cos(a)));
      if(id<1.5)local=mix(vec3(.432,.035,side*.08),vec3(.43,.08+.164*sin(a),side*(.382+.134*cos(a))),smoothstep(.0,.31,x));
      float w=(id<1.5?.038:.069+.081*seed.x)*(1.-x*x);
      local.y+=w*(uv.y-.5);
      pos=trail(d)+frame*local;
    `,`
      if(leaves<.5)discard;
      col=id<1.5?vec3(2.8,1.46,.33):tint*1.34+.27;
      opacity=(1.-st.x)*bell(st.y-.5,.21);
    `,"glow",1,current);
}
