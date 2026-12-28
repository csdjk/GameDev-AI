import * as T from "three";

// World units in the skyline's local frame. The mirror camera sees the same
// shoreline and light, including when the viewer orbits around the buildings.
const panoramaVertex = /* glsl */ `
  varying vec2 shore, solar;
  varying float azimuth;
  uniform vec2 sun;
  void main(){
    vec3 eye = (cameraPosition - modelMatrix[3].xyz) * mat3(modelMatrix);
    vec2 front = eye.xz / max(.0001,length(eye.xz));
    vec2 right = vec2(front.y,-front.x);
    // Push the shore behind the bridge when orbiting around its far end.
    float depth = max(2.38, max(0.,-front.x)*4.82+1.38*abs(front.y));
    float scale = (length(eye.xz)+2.38)/(length(eye.xz)+depth);
    vec2 lamp = vec2(sun.x,-.16);
    float t = (length(eye.xz)+depth)/max(.1,length(eye.xz)-dot(front,lamp));
    solar = vec2(dot(right,lamp)*t, mix(eye.y,sun.y,t)+1.)*scale;
    shore = vec2(position.x,position.y+1.)*scale;
    azimuth = front.x * 2.4;
    vec2 xz = position.x*right - depth*front;
    gl_Position = projectionMatrix*modelViewMatrix*vec4(xz.x,position.y,xz.y,1.);
  }`;

const noise = /* glsl */ `
  float harborHash(vec2 p){
    vec3 q = fract(p.xyx*vec3(.1031,.11369,.13787));
    q += dot(q,q.yzx+19.19);
    return fract((q.x+q.y)*q.z);
  }
  float harborNoise(vec2 p){
    vec2 i=floor(p), f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(harborHash(i),harborHash(i+vec2(1,0)),f.x),
               mix(harborHash(i+vec2(0,1)),harborHash(i+1.),f.x),f.y);
  }`;

const panoramaFragment = /* glsl */ `
  varying vec2 shore, solar;
  varying float azimuth;
  uniform float time;
  ${noise}
  float fbm(vec2 q){
    float value=0., weight=.52;
    for(int i=0; i<6; i++){
      value+=weight*harborNoise(q);
      q=mat2(1.68,1.21,-1.21,1.68)*q+3.7;
      weight*=.49;
    }
    return value;
  }
  float density(vec2 p){
    vec2 q=p*vec2(1.12,2.38);
    q.y+=.88*harborNoise(q*.73);
    return fbm(q) + .14*harborNoise(q*.39+6.)
      + .15*smoothstep(.82,3.6,abs(shore.x+azimuth)) - .09*abs(p.y-1.99);
  }

  vec3 evening(vec2 p,vec2 toSun,float distanceToSun){
    float y=p.y;
    float glow=exp(-distanceToSun*1.16);
    vec3 col=mix(vec3(1.53,.45,.126),vec3(.59,.144,.159),smoothstep(.29,1.62,y));
    col=mix(col,vec3(.073,.088,.244),smoothstep(1.15,2.51,y));
    col=mix(col,vec3(.005,.018,.079),smoothstep(2.19,3.68,y));
    vec2 wind=vec2(time*.026,0.);
    // Feathered high cirrus above the backlit lower cloud banks.
    vec2 high=(p-wind*.54)*vec2(.78,5.7);
    high.y+=.34*p.x*p.x+2.8*harborNoise(high*.27);
    float veil=smoothstep(.42,.82,fbm(high));
    col+=vec3(.29,.083,.058)*veil*exp(-.72*abs(y-2.1));
    col+=vec3(2.12,.79,.18)*glow;

    vec2 cloud=p-wind;
    float d=density(cloud);
    vec2 light=toSun/max(.1,distanceToSun);
    float lit=clamp(.49+3.2*(d-density(cloud+light*.126)),0.,1.);
    float edge=1.-smoothstep(.55,.743,d);
    float altitude=smoothstep(.85,2.84,y);
    vec3 shadow=mix(vec3(.41,.099,.104),vec3(.019,.024,.086),altitude);
    vec3 peach=mix(vec3(1.42,.38,.103),vec3(.34,.113,.149),altitude);
    vec3 bank=mix(shadow,peach,lit*.56+edge*.37);
    bank+=vec3(1.72,.543,.14)*edge*lit*(.28+glow);
    bank+=vec3(1.4,.351,.071)*glow;
    col=mix(col,bank,smoothstep(.525,.637,d)*smoothstep(.57,1.24,y));
    col+=vec3(3.1,1.43,.42)*exp(-distanceToSun*3.55);
    col+=vec3(2.7,1.39,.39)*exp(-abs(toSun.y)*21.-abs(toSun.x)*1.45);
    return col;
  }

  vec3 foothills(vec3 sky,vec2 p,float light,float px){
    float x=p.x;
    float haze=exp(-max(0.,p.y)*2.4);
    float relief=fbm(vec2(x-p.y*.72,p.y*.53)*7.)-.52;
    for(int i=0;i<3;i++){
      float layer=float(i);
      vec2 q=vec2(x*(.62+layer*.18),9.31*layer+1.7);
      float h=(.25+fbm(q)*.93+.19*harborNoise(q*2.2)-.193*layer)
              *(.71+.29*smoothstep(.77,3.4,abs(x)));
      vec3 tint=mix(vec3(.52,.161,.155),vec3(.048,.037,.10),layer*.5);
      tint+=vec3(.47,.17,.089)*haze+vec3(1.3,.39,.086)*light*(1.-layer*.31);
      tint+=vec3(.096,.047,.046)*relief;
      sky=mix(sky,tint,1.-smoothstep(h-px,h+px,p.y));
    }
    return sky;
  }
  vec3 waterfront(vec3 c,vec2 p,float glow,float px){
    for(int i=0;i<2;i++){
      float row=float(i);
      vec2 q=vec2(p.x*(17.-row*6.),5.2*row);
      float wall=harborHash(floor(q));
      float top=.098+.103*wall*wall+.13*harborNoise(vec2(p.x*2.,row))-.083*row;
      top+=.057*step(.77,wall)*step(abs(fract(q.x)-.5),.21);
      vec2 grid=p*vec2(91.,74.);
      vec2 window=abs(fract(grid)-.5);
      float lights=step(.76,harborHash(floor(grid)+row))*(1.-smoothstep(.02,.08,px*3.));
      vec3 city=mix(vec3(.196,.089,.124),vec3(.071,.045,.085),row);
      city+=vec3(.43,.162,.088)*glow;
      city+=vec3(.34,.137,.034)*lights*(1.-smoothstep(.0,.53,max(window.x,window.y)));
      c=mix(c,city,1.-smoothstep(top-px,top+px,p.y));
    }
    vec2 lamp=vec2(fract(p.x*27.)-.5,(p.y-.018)*33.);
    return c+vec3(2.26,.65,.14)*exp(-dot(lamp,lamp)*16.)*(.33+harborHash(vec2(floor(p.x*27.),2.)));
  }
  void main(){
    vec2 delta=solar-shore;
    float dist=length(delta);
    vec2 p=shore+vec2(azimuth,0.);
    float px=max(.001,fwidth(p.y)*.72);
    vec3 color=evening(p,delta,dist);
    if(p.y<1.55) color=foothills(color,p,exp(-dist*1.29),px);
    if(p.y<.52) color=waterfront(color,p,exp(-dist*1.4),px);
    gl_FragColor=vec4(color,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export function harborSky(sun: T.IUniform<T.Vector2>, time: T.IUniform<number>) {
  const sky = new T.Mesh(new T.PlaneGeometry(128,128),new T.ShaderMaterial({
    uniforms: { sun, time },
    vertexShader: panoramaVertex,
    fragmentShader: panoramaFragment,
    // Depth-tested behind the skyline, excluded from studio shadow casters.
    transparent: true, blending: T.NoBlending,
  }));
  sky.userData.previewFraming = false;
  sky.frustumCulled = false;
  return sky;
}

export const harborUniforms = /* glsl */ `
  uniform float harborTime;
  uniform vec3 harborEmitter;
  ${noise}
`;

export const harborWater = (mirror: boolean) => /* glsl */ `
  vec2 across = normalize(vec2(viewMatrix[0][0],viewMatrix[2][0]));
  vec2 water = vec2(dot(stagePoint.xz,across),dot(stagePoint.xz,vec2(-across.y,across.x)));
  vec2 drift=vec2(harborTime*.33,harborTime*.74);
  vec2 swell=water*vec2(3.8,17.);
  float wave=harborNoise(swell+drift*.69);
  vec2 chop=water*vec2(11.5,69.)+vec2(2.7*wave,3.4*wave);
  float detail = 1.-smoothstep(.48,1.95,fwidth(chop.y));
  float ripple=harborNoise(chop-drift);
  float slope=.56*(wave-.5)+.73*(ripple-.5)+.41*detail*(harborNoise(chop*2.1+drift*1.6)-.5);
  vec2 look=normalize(stagePoint.xz-cameraPosition.xz);
  vec2 light=normalize(harborEmitter.xz-cameraPosition.xz);
  float offset=length(look-light);
  float glint=exp(-offset*13.);
  vec3 blue=mix(vec3(.017,.039,.094),vec3(.078,.093,.183),wave);
  vec3 sunset=vec3(.92,.295,.095)*glint;
  vec3 waterLight=blue*(.42+.62*slope)+sunset*(.13+.26*abs(slope));
  ${mirror ? /* glsl */ `
    vec2 uv = mirrorCoord.xy / mirrorCoord.w;
    vec2 waveOffset=vec2(.012,.104)*slope;
    waveOffset.x+=.008*(ripple-.5);
    vec2 tap=vec2(.0009,.0017);
    vec3 reflection=.5*textureLod(mirrorMap,uv+waveOffset,.62).rgb
        +.25*(textureLod(mirrorMap,uv+waveOffset+tap,.98).rgb
             +textureLod(mirrorMap,uv+waveOffset-tap,.98).rgb);
    waterLight+=reflection*vec3(.52,.54,.67)*(.86+slope*.54);
  ` : /* glsl */ `
    float columns=harborNoise(look*97.+slope*.76);
    waterLight+=(sunset+vec3(.76,.26,.07)*smoothstep(.57,.87,columns))*
                (.14+smoothstep(.17,.56,slope)*1.5);
  `}
  waterLight+=vec3(2.9,.96,.21)*glint*smoothstep(.31,.63,slope);
  waterLight*=mix(1.,mix(.55,1.45,coverage),checkerOpacity*visible);
  outgoingLight=outgoingLight*.073+waterLight*stageBrightness*stageTint;
`;

const districtFragment = /* glsl */ `
  varying vec3 p, face, local;
  varying vec2 style;
  uniform vec2 sun;
  uniform float time;
  ${noise}
  float stripe(float x,float size){
    float w=max(.0002,fwidth(x)*.57);
    return 1.-smoothstep(size-w,size+w,abs(x));
  }
  void main(){
    float seed=style.x;
    float coord=abs(face.z)>.5?p.x:p.z;
    float across=abs(face.z)>.5?local.x:local.z;
    float warm=exp(-1.6*abs(p.x-sun.x))*smoothstep(-1.,.66,p.y);
    float side=max(0.,.32*face.y+sign(sun.x-p.x)*face.x);
    vec3 color=vec3(.006,.012,.032)+vec3(.069,.046,.056)*side;
    if(style.y<.5){
      // Group lights by storey and short runs of neighbouring offices.
      vec2 cell=vec2(coord,p.y)*vec2(52.+floor(seed*5.)*5.,42.+floor(seed*3.)*4.)+seed*13.;
      vec2 id=floor(cell);
      float storey=harborHash(vec2(id.y,seed));
      float cluster=harborHash(vec2(floor((id.x+storey*5.)*.32),id.y));
      float lamp=harborHash(id);
      float lit=smoothstep(.784,.88,cluster*.61+storey*.31+lamp*.33);
      vec2 aa=max(.001+fwidth(cell)*.5,vec2(.01));
      vec2 panes=1.-smoothstep(vec2(.426,.29)-aa,vec2(.426,.29)+aa,abs(fract(cell)-.5));
      float vertical=step(.48,seed);
      float rib=stripe(fract(cell.x*.25)-.5,.039)*vertical;
      float frame=stripe(.493-abs(across),.018);
      float window=panes.x*panes.y*(1.-abs(face.y))*(1.-frame)*(.97-.78*rib);
      float level=smoothstep(-.96,.83,p.y);
      vec3 glass=mix(vec3(.002,.007,.037),vec3(.041,.095,.263),level*.86+seed*.14);
      glass+=vec3(.52,.13,.025)*(warm+side*.23)*(.39+.55*harborHash(vec2(id.x,seed)));
      vec3 litColor=mix(vec3(.125,.51,1.19),vec3(2.14,.75,.172),step(.43,cluster*storey+.16*seed));
      color+=glass*(.18+window*.76)+litColor*lit*window*(.34+lamp*.83);
      color+=vec3(1.09,.37,.071)*warm*window*pow(max(0.,cos(coord*47.)),8.);
      color+=vec3(.27,.089,.032)*(.21+warm)*(frame+.54*rib);
      color+=vec3(.17,.075,.071)*max(0.,face.y)*(.23+level);
      float crown=stripe(local.y-.487,.007);
      color+=vec3(1.1,.42,.081)*crown*step(.62,seed)*(1.-abs(face.y));
    }else if(style.y<1.5){
      color+=vec3(.021,.026,.046)*max(0.,face.y);
    }else if(style.y<2.5){
      color=mix(vec3(.87,.34,.08),vec3(3.6,1.74,.57),seed)*(1.-.96*abs(face.y));
    }else if(style.y<3.5){
      // Counter-moving headlights and tail lights along the sea wall.
      float lane=step(0.,local.z);
      float run=p.x*6.8+mix(-1.21,1.58,lane)*time;
      float car=stripe(fract(run)-.5,.079)*step(.23,harborHash(vec2(floor(run),lane)));
      color+=mix(vec3(4.8,2.76,.79),vec3(4.2,.19,.022),lane)*(.032+car);
    }else if(style.y<4.5){
      color=vec3(4.,.052,.008)*(.35+smoothstep(.82,.99,cos(3.5*time+seed)));
    }else{
      color=vec3(.08,.62,1.35)*(1.-.96*abs(face.y));
    }
    float mist=1.-smoothstep(-1.93,.11,p.z);
    color=mix(color,vec3(.226,.092,.133)+vec3(.53,.143,.019)*warm,.69*mist);
    gl_FragColor=vec4(color,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

// Keep the physical occluders in the framing bounds. The more distant banks
// extend off screen without changing the framing when the canvas resizes.
export function harborCity(root: T.Group, sun: T.IUniform<T.Vector2>, time: T.IUniform<number>) {
  const geometry = new T.BoxGeometry();
  const material = new T.ShaderMaterial({
    uniforms: { sun, time },
    vertexShader: /* glsl */ `
      varying vec3 p, face, local;
      varying vec2 style;
      void main(){
        local=position;
        p=(instanceMatrix*vec4(position,1.)).xyz;
        face=normal;
        style=instanceColor.xy;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader: districtFragment,
  });
  const blocks: T.Matrix4[] = [], styles: T.Color[] = [];
  const solid=1, amber=2, road=3, beacon=4, blue=5;
  function box(x:number, y:number, z:number, w:number, h:number, d:number, kind=solid, seed=.5, rise=0, slope=0) {
    const matrix=new T.Matrix4().makeScale(w,h,d).setPosition(x,y,z);
    matrix.elements[1]=rise;
    matrix.elements[2]=slope;
    blocks.push(matrix);
    styles.push(new T.Color(seed,kind,0));
  }
  function district() {
    const model = new T.InstancedMesh(geometry,material,blocks.length);
    blocks.forEach((matrix,i) => {
      model.setMatrixAt(i,matrix);
      model.setColorAt(i,styles[i]);
    });
    blocks.length = styles.length = 0;
    root.add(model);
    return model;
  }
  let state=3715;
  const random=()=> (state=state*16807%2147483647)/2147483647;
  const base=-.889;
  function highRise(x:number,z:number,w:number,h:number,seed=random()){
    const y=base+h, d=w*(.71+.32*random());
    box(x,base+h*.5,z,w,h,d,0,seed);
    box(x,y+.005,z,w*1.02,.01,d*1.02);
    if(seed>.72 || h>1.07){
      box(x,y+.034,z,w*.83,.054,d*.81,0,seed);
      box(x,y+.064,z,w*.83,.006,d*.81,seed>.86?blue:amber);
    }
    if(seed<.72) box(x+.12*w,y+.024,z,w*.38,.04,d*.53);
    if(h>.67 && seed>.34){
      const mast=.066+seed*.085;
      box(x-w*.2,y+mast*.5,z,.006,mast,.006);
      box(x-w*.2,y+mast,z,.011,.012,.011,beacon,seed);
    }
  }
  // The stepped landmark intersects the solar disc on every sweep.
  const x=-.856;
  highRise(x,0,.35,1.66,.83);
  box(x,.89,0,.185,.139,.20,0,.49);
  box(x,.957,0,.19,.01,.21,amber);
  box(x,.99,0,.097,.063,.121);
  box(x,1.085,0,.009,.169,.009);
  box(x,1.169,0,.014,.013,.014,beacon);
  for(const [cx,z,w,h] of [
    [-1.49,-.44,.18,.48],[-1.21,-.28,.21,.65],[-.52,-.34,.207,.94],[-.23,-.54,.17,.67],
    [.05,-.27,.227,.86],[.53,-.31,.214,1.16],[.79,-.28,.18,.81],[1.16,-.57,.28,.62],[1.46,-.42,.21,.86],
    [-1.49,.041,.16,.27],[-1.23,.065,.224,.46],[-.55,.071,.197,.604],[-.335,.045,.14,.42],
    [.02,.074,.157,.32],[.25,.019,.19,.66],[.62,.014,.17,.423],[.948,-.068,.225,.591],[1.34,-.13,.184,.39]
  ]) highRise(cx,z,w,h);
  box(0,-.926,-.78,3.58,.072,.35);
  const center=district();

  for(let row=0;row<2;row++){
    for(let x=-2.42;x<2.46;){
      const w=.072+.133*random();
      const h=.18+.31*random()+.25*Math.sin(x*4.1+row)**2;
      highRise(x,-.93-row*.48-random()*.26,w,h);
      x+=w+.037;
    }
  }
  box(0,-1,-1.43,4.99,.219,1.19);
  box(0,-.92,-2.03,4.99,.007,.012,amber,.13);
  for (let i=-14;i<=14;i++){
    const x=i*.167;
    highRise(x,-1.846,.092+random()*.064,.061+random()*.16);
    if(i%3===0) box(x,-.986,-2.072,.12,.101,.11);
  }
  // Fit the promenade to a continuous sweeping curve. Neighbouring strips
  // share both endpoints, so neither the quay nor the traffic breaks at bends.
  const coast=(x:number)=>.325-.094*x*x-.056*x+.036*Math.sin(4.2*x)-1.2*Math.max(0,Math.abs(x)-1.62);
  function strip(a:number,b:number,y:number,h:number,d:number,z:number,kind:number){
    box((a+b)*.5,y,(coast(a)+coast(b))*.5+z,b-a,h,d,kind,.5,0,coast(b)-coast(a));
  }
  for(let i=-29;i<29;i++){
    const a=i*.078, b=(i+1)*.078;
    strip(a,b,-1.012,.246,1.24,-.62,solid);
    strip(a,b,-.922,.005,.004,.002,amber);
    strip(a,b,-.88,.009,.052,-.042,road);
    box(a,-.864,coast(a)-.004,.003,.054,.003);
    box(a,-.838,coast(a)-.004,.009,.008,.009,amber,random());
  }
  for(let i=-11;i<=11;i++){
    const x=i*.167, z=coast(x);
    highRise(x,z-(Math.abs(x)>1.6 ? .235 : .168),.10+random()*.059,.051+random()*.133);
    if(Math.abs(i)>=8) highRise(x,z-.39,.14,.24+random()*.24);
  }
  for(const x of [-1.42,-.63,.29,1.02]){
    const z=coast(x)+.07;
    box(x,-.973,z,.052,.088,.23);
    box(x,-.926,z+.11,.052,.004,.009,amber,.19);
    box(x,-.94,z+.015,.064,.02,.123);
  }

  // Suspension span on the east shore, anchored behind the low-rise blocks.
  const bridgeZ=-.186;
  box(2.48,-.588,bridgeZ,2.39,.023,.105);
  box(2.48,-.572,bridgeZ,2.39,.007,.104,road);
  box(3.99,-.974,-.61,1.29,.168,1.19);
  box(3.35,-.924,-.61,.006,.008,1.19,amber,.13);
  box(3.99,-.91,-.013,1.29,.009,.009,amber,.19);
  for(let i=0;i<7;i++){
    highRise(3.48+i*.166,-.16,.14,.38+random()*.32);
    highRise(3.48+i*.166,-.59,.16,.62+random()*.33);
  }
  for(const x of [1.85,2.91]){
    for(const z of [bridgeZ-.056,bridgeZ+.056]){
      box(x,-.56,z,.026,.967,.023);
      box(x,-.075,z,.021,.009,.018,beacon);
    }
    for(const y of [-.135,-.254,-.462]) box(x,y,bridgeZ,.023,.021,.118);
  }
  const cable=(x:number)=>-.512+1.414*Math.min(Math.abs(x-2.38),Math.abs(x-1.32),Math.abs(x-3.44))**2;
  for(let i=-8;i<24;i++){
    const a=1.85+i*1.06/16, b=a+1.06/16;
    const start=cable(a), end=cable(b);
    const z=bridgeZ+.056;
    box((a+b)*.5,(start+end)*.5,z,b-a,.006,.006,solid,.5,end-start);
    box(a,(start-.575)*.5,z,.0025,start+.575,.0025);
    box(a,start,z,.009,.009,.009,amber);
  }
  for(let i=0;i<13;i++){
    const x=3.37+i*.104;
    box(x,-.867,-.025,.007,.049,.007);
    box(x,-.84,-.025,.011,.009,.011,amber,random());
  }
  // Small street lamps at the intersections break up open roof-level views.
  for(let i=-15;i<=15;i++){
    const x=i*.117;
    for(const z of [-.14,-.599,-1.156,-1.774]){
      if(z<coast(x)-.08) box(x,-.865,z,.009,.012,.009,amber,random());
    }
  }
  const banks=district();
  banks.userData.previewFraming=false;
  return { dispose(){ center.dispose(); banks.dispose(); } };
}
