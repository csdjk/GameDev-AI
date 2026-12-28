// Film thickness, light and refraction move together on the adhesive.
uniform sampler2D back, airMap;
uniform vec2 extent, texel, light;
uniform vec3 finger;
uniform vec2 shift, turn;
uniform float peeled, contact, focusX;
uniform bool aligning, lifting;
uniform float reach, sheen;
varying vec2 phone;

float band(float x,float a,float b) {
  return smoothstep(0.,b,a-abs(x));
}
float cap(vec2 p) {
  return texture2D(airMap,p).r;
}
vec3 interference(float path) {
  // Three broad spectral bands of a thin air gap.
  return .5+.5*cos(path*vec3(10.0,11.58,13.63)+vec3(1.,1.18,1.31));
}
float screenDistance(vec2 p) {
  vec2 b=abs(p-vec2(.5,1.05))-vec2(.372,.922);
  return length(max(b,0.))+min(max(b.x,b.y),0.)-.128;
}

// A tinted release liner turning back over a cylindrical bend. The normal
// rotates around the roll, steering a narrow strip reflection across its rim.
vec3 backing(vec3 col,vec2 p,float aa){
  float t=peeled/2.1;
  float stretch=smoothstep(0.,.22,t)*(1.-smoothstep(.86,1.,t));
  float hinge=mix(.84,focusX,smoothstep(0.,.12,t));
  float dx=p.x-hinge;
  float skew=(hinge-.5)*.23+.042;
  float roll=mix(.022,.075,stretch);
  float edge=mix(.009,2.27,t)+skew*dx-.10*dx*dx;
  float v=p.y-edge;
  float glare=p.x+.43*p.y+.07*light.x;
  vec3 pearl=vec3(.84,.96,1.);
  vec3 tint=mix(vec3(.10,.44,.60),vec3(.51,.80,.88),.5+.5*cos(glare*3.91));
  vec3 base=mix(col,tint,.46);
  base+=pearl*(.18*band(glare-.50,.32,.18)+.15*band(glare-1.51,.2,.18));
  // Fine die-cut guide dots on the disposable layer only.
  vec2 cell=fract((p+.01)*13.)-.5;
  base+=.115*pearl*(1.-smoothstep(.012,.016+13.*aa,length(cell)));
  base*=1.-.47*exp(-max(v-roll,0.)*21.);
  float k=clamp(v/roll,-1.,1.);
  float z=sqrt(max(0.,1.-k*k));
  float lit=.5+.5*(.91*z-.414*k);
  vec3 fold=mix(vec3(.04,.25,.32),vec3(.76,.93,.96),lit*lit);
  fold+=vec3(.18,.38,.42)*pow(lit,25.);
  fold+=.28*pearl*exp(-abs(k-.8)*26.);
  fold+=.07*interference(1.+k*1.7+.22*p.x);
  vec3 coat=mix(fold,base,smoothstep(roll-aa,roll+aa,v));
  col*=1.-.27*exp(-abs(v+roll)*55.);
  col=mix(col,coat,smoothstep(-roll-aa,-roll+aa,v));

  // The pull tab is bonded to the folded edge. Its rubber ridges and
  // chevrons follow the moving backing instead of staying on the phone.
  vec2 tab=vec2(p.x-.807,v-.119);
  vec2 b=abs(tab)-vec2(.045,.085);
  float d=length(max(b,0.))+min(max(b.x,b.y),0.)-.036;
  col*=1.-.45*exp(-max(d,0.)*64.);
  float grip=band(abs(tab.y+.061)-.013,.0035,.003)+band(tab.y+.061,.0035,.003);
  vec3 blue=mix(vec3(.025,.22,.56),vec3(.05,.76,.93),smoothstep(-.03,.105,tab.y));
  blue+=pearl*(.46*exp(-abs(d+.003)*270.)+.12*band(tab.y+.094,.022,.015));
  blue+=.41*pearl*grip*(1.-smoothstep(.037,.043,abs(tab.x)));
  float arrow=tab.y+.8*abs(tab.x)-.023;
  float line=min(abs(arrow),abs(arrow-.046));
  float mark=max(line-.008,abs(tab.x)-.039);
  blue=mix(blue,vec3(.98,1.,1.),1.-smoothstep(-aa,aa,mark));
  return mix(col,blue,1.-smoothstep(-aa,aa,d));
}

void main() {
  vec2 q=phone-vec2(.5,1.05);
  vec2 uv=.5+q*vec2(1.,-1.)/extent;
  vec4 base=texture2D(back,uv);
  mat2 rotation=mat2(turn,vec2(-turn.y,turn.x));
  vec2 p=(q-shift)*rotation+vec2(.5,1.05);
  float bend=clamp(min(contact,2.1-contact)/.20,0.,1.);
  float fromFinger=p.x-focusX;
  float wave=contact-.19*fromFinger*fromFinger*bend;
  float gap=p.y-wave;
  float loose=smoothstep(-.002,.18,gap);
  if(contact<=0.) loose=1.;
  if(contact>=2.1) loose=0.;
  // The free edge foreshortens as it rises away from the glass.
  float bow=loose*(.017+.105*float(lifting))*smoothstep(0.,.41,contact);
  p.y+=bow*smoothstep(.0,1.1,max(gap,0.));
  p.x+=bow*.14*(p.x-.5);
  float d=screenDistance(p);
  float aa=max(.00055,fwidth(d)*.6);
  vec2 edgeN=normalize(vec2(dFdx(d),-dFdy(d))+.000001);
  // The teal target stays on the glass. The warm outline belongs to the
  // movable layer. Both must still be visible where the film overlaps it.
  float target=0.;
  vec3 mint=vec3(.22,1.,.84);
  if (aligning) {
    float guide=abs(screenDistance(phone));
    float corners=smoothstep(.26,.37,abs(q.x))*smoothstep(.78,.92,abs(q.y));
    target=(1.-smoothstep(.0018,.0032+aa,guide))*(.73+.27*corners);
  }
  float shadow=loose*.52*exp(-max(0.,screenDistance(p-vec2(.009,.039)))*30.);
  if(d>aa){
    vec2 margin=.5*extent-abs(q);
    shadow*=smoothstep(.002,.062,min(margin.x,margin.y));
    base.rgb*=1.-shadow;
    base.rgb=mix(base.rgb,mint,target);
    base.a=max(base.a,.55*shadow);
    gl_FragColor=base;
    return;
  }
  vec2 f=p/vec2(1.,2.1);
  float seal=1.-smoothstep(-.004,.004,gap);
  float h=cap(f)*seal;
  vec2 dx=vec2(texel.x,0.),dy=vec2(0.,texel.y);
  vec2 grad=rotation*(seal*vec2(cap(f+dx)-cap(f-dx),cap(f+dy)-cap(f-dy)));
  // Finger pressure makes a shallow depression with a soft rim. The
  // highlights respond immediately without putting a tool over the bubbles.
  vec2 delta=(phone-finger.xy)/reach;
  float r2=dot(delta,delta);
  float pressing=finger.z*exp(-2.7*r2);
  vec2 slope=grad*.92-delta*.31*pressing;
  vec2 offset=vec2(1.,-1.)*(grad*(.052+.017*h)-delta*pressing*.022)/extent;
  offset.y+=loose*.009/extent.y;
  vec3 col=texture2D(back,uv+offset).rgb;
  col.r=mix(col.r,texture2D(back,uv+offset*1.16).r,.68);
  col.b=mix(col.b,texture2D(back,uv+offset*.84).b,.65);
  vec3 ice=vec3(.77,.9,1.);
  vec2 r=phone+slope*1.8+light*.09;
  float u=r.x*.63+r.y*.82;
  float reflection=band(u-.42,.38,.105)*.073+band(u-.756,.021,.018)*.052;
  reflection+=band(u-1.93,.22,.16)*.052+band(u-1.77,.008,.005)*.034;
  reflection+=band(r.x-r.y*.16-.87,.045,.023)*.042;
  col=mix(col,ice,reflection);
  // The dimple catches the strip light on its near slope and shades the
  // opposite side, so the contact area stays visible on light wallpapers.
  float side=dot(delta,vec2(.46,.89));
  float pad=finger.z*exp(-abs(r2-.43)*5.4);
  col*=1.-pad*.34*max(0.,side);
  col+=ice*(pressing*.077+pad*(.078+.212*max(0.,-side)));

  // The air stays clear in the centre. Steep gradients form a dark
  // contact line, refracted inner fringe and an asymmetric highlight.
  float m=length(grad);
  float air=smoothstep(.003,.069,h);
  float spread=fwidth(h);
  if (air>0. || m>.012) {
    vec2 g=grad/(m+.0001);
    float sun=dot(g,normalize(vec2(.53,.86)+light*.24+q*.14));
    float edge=smoothstep(.025,.153,m);
    float fringe=air*exp(-h*3.3);
    float line=exp(-abs(h-.09)*13.)*air;
    float front=pow(max(0.,sun),6.);
    float far=pow(max(0.,-sun),5.);
    col=mix(col,col*.8+vec3(.106,.131,.167),air);
    col*=1.-edge*(.5-.12*sun)*(1.-smoothstep(.14,.46,h));
    col+=ice*line*(.29+.46*front+.22*far);
    float spectral=(1.-smoothstep(.055,.24,spread))*.31+.16;
    col+=fringe*spectral*(interference(h*2.31+.117*sun+.4)-.33);
    float gleam=band(u-.58,.37,.21)+.73*band(u-1.82,.32,.16);
    col+=ice*(front*(.16+.49*gleam)+far*.19)*edge*air*(1.-smoothstep(.08,.44,h));
    col+=ice*.045*band(u-.74,.29,.2)*air;
  }

  if(sheen<1.){
    float streak=phone.y+.5*phone.x-mix(3.15,-.55,sheen);
    col=mix(col,ice,.13*band(streak,.41,.36)+.08*band(streak+.25,.043,.04));
  }
  // The unbonded region reflects both faces. At contact those reflections
  // collapse into a moving, slightly iridescent seam and a clear screen.
  if (contact < 2.1) {
    float strip=p.x+.48*p.y+.042*light.x+.22*loose;
    vec3 veil=mix(vec3(.36,.64,.79),vec3(.74,.91,1.),.5+.5*cos(7.*strip));
    col=mix(col,veil,loose*.26);
    col+=ice*loose*(.16*band(strip-.76,.22,.15)+.09*band(strip-.96,.014,.011)
       +.19*band(strip-1.81,.27,.20)+.11*band(strip-1.48,.048,.02));
    if (contact>0.) {
      float roll=lifting ? .13:.075;
      float v=gap/roll;
      float shine=band(v-.55,.79,.69);
      col*=1.-.34*band(v+.16,.49,.44);
      col+=ice*(shine*(lifting ? .4:.265)+.34*exp(-abs(gap-.006)*216.));
      col+=interference(.54+.37*v+.15*p.x)*shine*.095;
    }
  }
  if(peeled<2.1) col=backing(col,p,aa);
  float lip=1.-smoothstep(0.,.005+aa,-d);
  col+=lip*(.25+.58*abs(dot(edgeN,vec2(.59,.807)))+.31*(1.-base.a))*ice;
  if(aligning) {
    float corner=smoothstep(.27,.4,abs(p.x-.5))*smoothstep(.8,.93,abs(p.y-1.05));
    float edge=1.-smoothstep(.003,.006+aa,abs(d));
    col=mix(col,vec3(1.,.775,.32),edge*(.8+.2*corner));
    col=mix(col,mint,target);
    base.rgb=mix(base.rgb,mint,target);
  }
  float alpha=max(base.a, max(lip,peeled<2.1?.91:.64));
  gl_FragColor=mix(vec4(col,alpha),base,smoothstep(-aa,aa,d));
}
