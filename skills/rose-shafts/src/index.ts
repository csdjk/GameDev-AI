import * as T from "three";
import { sequence, type Host } from "../../../website/rendering/elemental";

// Each opening in a wave crest projects a bundle of light through the water.
// Coordinates are the beam centre on the whale's swimming plane (x,z),
// radius and relative irradiance. Wider lobes are the diffuse penumbra.
const openings: ReadonlyArray<readonly [number, number, number, number]> = [
  [-2.87, -2.10, .76, .42], [-2.68, -1.99, .15, .84], [-2.37, -2.24, .073, .66],
  [-1.82,  .48, .29, .36], [-1.71,  .64, .045, .54],
  [-.72, -1.10, 1.03, .44], [-1.14, -1.13, .19, .92], [-.81, -1.09, .085, .91],
  [-.69, -1.28, .035, .57], [-.46, -1.32, .096, .64], [-.24, -1.45, .28, .61],
  [-.49,   .71, .34, .17], [-.33,   .78, .063, .27],
  [1.67, -2.82, .67, .29], [1.80, -2.97, .19, .48], [2.12, -2.81, .052, .55],
  [2.23,  1.18, .86, .24], [2.12,  1.30, .12, .49], [2.42,  1.02, .055, .64],
  [3.14,  -.74, .21, .51], [3.35,  -.42, .048, .59],
  [-.94,   .19, .074, .39], [-.84,   .14, .14, .28],
  [ .68,  -.33, .053, .47], [ .88,   .19, .24, .39],
];

const ocean = /* glsl */ `
const int beamCount=${openings.length};
uniform vec4 beams[beamCount];
const float roof=5.55;
const float bed=-6.0;
const float swimHeight=1.76;
const vec3 abyss=vec3(.00082,.006,.028);
const vec3 lagoon=vec3(.006,.218,.36);
float cycle(){return p*tau/8.;}
vec3 sunlight(){return mix(vec3(.46,1.1,1.44),tint,.45);}
vec2 slant(){return vec2(.59+1.53*(slope-1.),.318);}
vec3 lightDir(){return normalize(vec3(-slant().x,1.,-slant().y));}
vec2 aperture(vec3 q){return q.xz+(q.y-swimHeight)*slant();}
vec2 warp(vec2 x){
  float a=cycle();
  vec2 u=x+.37*sin(1.67*x.yx+vec2(a,-a))+.15*sin(3.2*x+vec2(2.*a,a));
  return u+.13*sin(u.yx*4.03+vec2(a,-2.*a))+.08*sin(6.7*u+vec2(a,3.*a));
}
// The sand stays fixed across the regular orbit. Only extend the basin
// below the camera as it approaches the seabed from above.
float basin(){
  float drop=max(0.,.88-cameraPosition.y);
  return -.81-drop*smoothstep(0.,.82,drop);
}
float sandAt(vec2 q){
  return basin()+.133*sin(.52*q.x+q.y*.53)+.054*sin(1.2*q.y+.18*q.x)+.162*grain2(q*.38);
}
float focus(vec2 q){
  vec2 u=warp(q*.93);
  vec2 w=abs(sin(3.5*u+.82*sin(u.yx*5.+cycle())));
  float a=min(w.x,w.y);
  return (.3+.7*grain2(.88*q))*exp(-a*6.)+.28*exp(-length(w)*3.);
}
vec3 spine(float u){
  float a=cycle();
  float flex=sin(2.*a-5.8*u-1.6);
  vec3 center=vec3(4.85*(u-.445)+.32*cos(a),1.68+.17*sin(a-.1),.37*cos(a+.63));
  center.y+=.34*(.5-u)+.115*sin(2.*a-2.6*u)+.68*u*u*flex;
  center.z+=u*(.37*sin(a)+.42*cos(a+3.1*u));
  return center;
}
// Project the tapered body into the same transverse plane as the shafts.
// The growth of the penumbra models the extended openings in the surface.
float visibilityAt(vec2 q,float h){
  float u=sat((q.x-.32*cos(cycle()))/4.85+.445);
  vec3 c=spine(u);
  u=sat(u+(q.x-aperture(c).x)/4.85);
  c=spine(u);
  float radius=(.595-.443*smoothstep(.29,.966,u))*(.29+.71*smoothstep(-.003,.117,u));
  float spread=.09+.116*max(0.,c.y-h);
  float shadow=1.-smoothstep(radius-spread,radius+spread,length(q-aperture(c)));
  return 1.-.89*shadow*smoothstep(.13,.65,c.y-h);
}
// Keep both the visible wave surface and the ray end on the same plane
// when the orbit rises above normal water level. Limit convergence so a
// very high camera cannot look through an inverted bundle.
float surfaceHeight(){
  float lift=max(0.,cameraPosition.y+2.-roof);
  return roof+lift*smoothstep(0.,1.,lift);
}
float divergence(){return min(.084,.63/(surfaceHeight()-swimHeight));}
float apertureScale(float h){return 1.-(h-swimHeight)*divergence();}
float veil(vec2 q,float h){
  float light=0.;
  for(int i=0;i<beamCount;i++){
    vec4 b=beams[i];
    vec2 d=(q-b.xy*apertureScale(h))/b.z;
    light+=b.w*sq(sat(1.-dot(d,d)));
  }
  return light;
}

#ifndef IS_VERTEX
vec3 openSea(vec3 d){
  float k=sat(.4+d.y*1.3);
  float glow=pow(sat(dot(lightDir(),d)),4.);
  return mix(abyss,lagoon,k*k)+vec3(.002,.015,.043)*bell(d.y+.06,.21)
       +density*vec3(.107,.367,.46)*glow;
}
// The submerged part of a viewing ray is a segment in the beam's transverse
// plane. Integrate a parabolic radial profile over the clipped chord. Working
// from the nearest point on the segment also handles a view down the axis.
vec3 scatter(vec3 eye,vec3 d,float len) {
  // Only the part in front of the first opaque surface contributes.
  float entry=0.;
  float exitAt=len;
  float surface=surfaceHeight();
  if(abs(d.y)>.00001) {
    vec2 planes=(vec2(bed,surface)-eye.y)/d.y;
    entry=max(entry,min(planes.x,planes.y));
    exitAt=min(exitAt,max(planes.x,planes.y));
  } else if(eye.y>surface || eye.y<bed) return vec3(0.);
  if(exitAt<=entry) return vec3(0.);
  vec2 origin=aperture(eye);
  vec2 rayBase=d.xz+d.y*slant();
  float surfaceToEye=apertureScale(eye.y);
  float spread=divergence()*d.y;
  float luminance=0.;
  float rim=0.;
  float reach=max(0.,distance(eye,vec3(0.,swimHeight,0.))-8.);
  for(int i=0;i<beamCount;i++){
    vec4 b=beams[i];
    vec2 delta=origin-b.xy*surfaceToEye;
    vec2 ray=rayBase+b.xy*spread;
    float speed2=dot(ray,ray);
    float inv=1./max(1.e-8,speed2);
    float t=clamp(-dot(delta,ray)*inv,entry,exitAt);
    vec2 foot=delta+t*ray;
    float radius2=b.z*b.z;
    float inside=radius2-dot(foot,foot);
    if(inside<=0.)continue;
    float m=dot(foot,ray);
    float root=sqrt(m*m+inside*max(speed2,1.e-8));
    float lo=max(entry-t,(-m-root)*inv);
    float hi=min(exitAt-t,(-m+root)*inv);
    float march=hi-lo;
    float mid=(hi+lo)*.5;
    vec2 q=foot+mid*ray;
    float avg=sat(1.-(dot(q,q)+march*march*speed2/12.)/radius2);
    float dist=t+mid;
    float h=eye.y+dist*d.y;
    float penetration=smoothstep(bed-.3,roof+.3,h);
    float skyward=smoothstep(roof-.54,roof+2.95,h)*smoothstep(.28,.78,-d.y);
    float column=march*avg*b.w/(.52*b.z+.048);
    float outputLight=(.033+.967*penetration*penetration*penetration)*exp(-.07*max(0.,dist-reach));
    vec2 lightCoord=origin+rayBase*dist;
    float shade=visibilityAt(lightCoord,h);
    // Absorption across a long chord softens overlapping light columns.
    float absorbed=1./(1.+.049*max(0.,march)*density);
    float light=column*outputLight*shade*smoothstep(.04,1.26,dist)*(1.-skyward)*absorbed;
    luminance+=light;
    rim+=light*penetration;
  }
  float theta=dot(lightDir(),d);
  float forward=sat(theta);
  float phase=.51+.32*forward+1.2*pow(forward,8.);
  phase*=1.-.76*smoothstep(.52,.975,-theta);
  vec3 energy=vec3(.012,.204,.35)*luminance+sunlight()*.9*rim;
  return density*phase*energy/(1.+(.19+.36*sq(min(0.,theta)))*luminance);
}
vec3 water(vec3 pixel,vec3 colour){
  vec3 path=pixel-cameraPosition;
  float len=max(.001,length(path));
  vec3 d=path/len;
  float range=length(cameraPosition-vec3(0.,swimHeight,0.));
  float depth=max(0.,len-max(3.7,range-1.27));
  float deep=smoothstep(.55,3.66,swimHeight-pixel.y);
  vec3 transmit=exp(-depth*(vec3(.235,.124,.103)+deep*vec3(.117,.026,.003)));
  vec3 c=mix(openSea(d),colour,transmit);
  return c+scatter(cameraPosition,d,len)*.56;
}
#endif
`;

const swim = ocean + /* glsl */ `
// Construct a moving frame along the curved spine. Roll and the travelling
// wave reach the tail later than the head, including the base of the fins.
vec3 joint(float u,vec2 yz){
  vec3 t0=normalize(spine(u+.001)-spine(u-.001));
  vec3 right=normalize(cross(t0,vec3(0.,1.,0.)));
  vec3 up=cross(right,t0);
  yz=spin(.118*sin(cycle()-u*2.)+.19-.24*u)*yz;
  return spine(u)+up*yz.x+right*yz.y;
}
vec2 girth(float u){
  float nose=sqrt(max(0.,1.-sq(1.-sat(u/.224))));
  float tail=smoothstep(.25,1.02,u);
  float w=(.55+.092*bell(u-.29,.19)-.441*tail)*nose;
  float h=(.417+.167*bell(u-.34,.258)-.319*tail)*nose;
  return vec2(h,w)*(1.-.92*smoothstep(.96,1.,u));
}
vec3 skinPoint(float u,float angle){
  vec2 r=girth(u);
  vec2 section=vec2(sin(angle),cos(angle))*r;
  float crest=smoothstep(.0,.075,u);
  section.x-=.16*bell(u-.232,.219)*(.63-.37*crest*sin(angle));
  section.x+=.034*bell(u,.086);
  section.x+=.023*crest*sq(cos(3.*angle))*bell(u-.06,.14)*max(0.,sin(angle));
  return joint(u,section);
}
float jaw(float u){
  return -.113-.136*smoothstep(.025,.19,u)+.104*smoothstep(.19,.3,u);
}
#ifndef IS_VERTEX
vec3 hide(vec3 n,vec3 pigment){
  vec3 v=normalize(cameraPosition-point3);
  if(dot(n,v)<0.)n=-n;
  float side=sat(.35+.65*dot(n,lightDir()));
  float rim=pow(1.-sat(dot(n,v)),3.);
  vec2 uv=aperture(point3);
  float waterLight=focus(uv*1.93);
  float caustic=(.28+1.09*veil(uv,point3.y))*waterLight*side*projection;
  vec3 reflected=reflect(-v,n);
  float gloss=smoothstep(.72,.995,reflected.y);
  vec3 col=pigment*(.55+.54*side+2.*caustic);
  col+=vec3(.035,.21,.318)*(gloss*.35+rim*.69+caustic*.76);
  float facet=bell(reflected.y-.73,.083)*smoothstep(-.3,.74,reflected.x);
  col+=sunlight()*(.48*side*rim+.26*caustic*gloss+.32*caustic*facet)*density;
  return water(point3,col);
}
#endif
`;

export function createDemo(host:Host){
  const fx=sequence(host,{
    duration:8, frame:[5.85,3.52,1.92], view:[-.21,-.062,1], extent:44,
    fields:["slope","density","dust","projection"],
  });

  // Trace a continuous sky and a sunlit surface. Wave detail is filtered out
  // at grazing angles before the projected wavelength becomes sub-pixel.
  const sea=fx.layer(new T.SphereGeometry(1,32,18),`
    // Stay in front of the far plane in both the gallery and the example.
    float farLimit=.96*abs(projectionMatrix[3][2])/max(.0000001,abs(projectionMatrix[2][2]+1.));
    pos=position*min(farLimit,max(42.,length(cameraPosition)+32.))+cameraPosition;
  `,`
    vec3 d=normalize(point3-cameraPosition);
    float surfaceY=surfaceHeight();
    float altitude=surfaceY-cameraPosition.y;
    float tSurface=altitude/max(.001,d.y);
    float len=length(cameraPosition)+34.;
    col=openSea(d);
    float aureole=pow(sat(dot(lightDir(),d)),4.);
    if(d.y>.0){
      len=min(len,tSurface);
      float width=clamp(8./max(1.,length(cameraPosition.xz)),.16,1.);
      float haze=smoothstep(.066*width,.383*width,d.y);
      vec2 q=cameraPosition.xz+d.xz*min(tSurface,210.);
      float footprint=max(length(dFdx(q)),length(dFdy(q)));
      float detail=1.-smoothstep(.028,.117,footprint);
      vec2 u=warp(q*vec2(.51,.68));
      float height=mix(grain2(q*.74)*.32+.335,fbm(u*2.14),.26+.74*detail);
      float swell=bell(grain2(q*.67+polar(cycle())*.21)-.57,.068);
      float strand=mix(.114+.35*swell,focus(1.04*q),detail);
      vec2 core=(q+vec2(1.08,2.47)+(surfaceY-swimHeight)*slant())*vec2(.242,.171);
      float sun=exp(-dot(core,core));
      float glints=smoothstep(.686,.793,height)*detail;
      float eddy=bell(height-.61,.038)*detail;
      vec3 surf=mix(vec3(.003,.078,.135),vec3(.053,.57,.74),height*height);
      vec3 light=sunlight()*density;
      surf*=.44+1.26*strand+2.68*glints;
      float face=1.-.81*smoothstep(.4,.89,d.y);
      surf+=light*((.013+sun*1.22*face)*(.12+1.05*height+strand+glints*5.+eddy*.32)
        +.53*veil(q+(surfaceY-swimHeight)*slant(),surfaceY));
      col=mix(col,surf+.33*aureole*light,haze);
    }
    col+=scatter(cameraPosition,d,len)*.56;
  `,"solid",1,ocean);
  sea.material.side=T.BackSide;
  sea.renderOrder=1;

  // A sand basin extends to the mist beyond the last ridge on all sides.
  const bottom=fx.strip(1,144,`
    // Extend only the misted perimeter on long orbits. Sampling around
    // the whale stays fixed and the far edge remains behind the viewer.
    vec2 grid=uv*2.-1.;
    float reach=max(0.,length(cameraPosition.xz)-27.);
    vec2 q=grid*44.+sign(grid)*smoothstep(.52,1.,abs(grid))*reach;
    pos=vec3(q.x,sandAt(q),q.y);
  `,`
    vec2 uv=aperture(point3);
    vec2 q=point3.xz;
    float ridges=.5+.5*cos(q.y*18.+5.*sin(q.x*.72+q.y*.79)+sin(q.x*1.42));
    float sand=.39+.44*fbm(q*.73)+.17*ridges;
    float pattern=focus(uv*1.12)*(.68+.41*grain2(.73*uv));
    float pool=veil(uv,point3.y);
    float penumbra=visibilityAt(uv,point3.y);
    col=vec3(.003,.043,.083)*sand;
    col+=projection*penumbra*sand*(.078+.24*pattern+.76*pool+1.19*pattern*pool)*vec3(.12,.79,.96)*sunlight();
    float offshore=smoothstep(14.,37.,length(q));
    col=mix(col,openSea(normalize(point3-cameraPosition)),offshore);
    col=water(point3,col);
  `,"solid",144,ocean);
  bottom.material.side=T.BackSide;

  // The circling reef has a broken outline, strata and small outcrops.
  fx.strip(95,19,`
    float angle=id*2.399963;
    vec2 radial=polar(angle);
    // The near shoal stays below the animal. The taller outer reef is
    // beyond the sweep of the camera, including the longer portrait orbit.
    float outer=step(.515,seed.z);
    float range=length(cameraPosition.xz);
    float beyond=max(0.,range-19.);
    float shelf=26.+beyond*smoothstep(0.,2.,beyond);
    float distance=mix(5.82+10.8*seed.z,shelf+12.*(seed.z-.515),outer);
    float height=mix(.63+.79*seed.y*seed.y,3.94+1.42*cos(angle*4.+2.)+2.9*seed.y,outer);
    float a=uv.x*tau;
    float y=uv.y;
    vec2 rim=polar(a);
    float rough=grain2(vec2(cos(a)*3.4+id,sin(a)*3.1+y*2.6));
    float width=(1.+1.15*seed.x)*(1.+1.26*outer)*sqrt(1.-pow(y,3.));
    vec2 q=radial*distance+rim*width*(.43+.64*rough+.08*cos(y*24.+angle))+y*vec2(.42,-.57);
    float h=mix(-.76,height*.77,y)+y*(rough-.38)*.64;
    h=mix(h,height*.71,smoothstep(.93,1.,y));
    pos=vec3(q.x,basin()+h,q.y);
  `,`
    vec3 n=normalize(cross(dFdx(point3),dFdy(point3)));
    vec2 q=vec2(point3.x+.51*point3.z,point3.y*1.9);
    float moss=fbm(q*2.7)+.14*grain2(16.2*q);
    float sky=smoothstep(-.14,.86,n.y+.59*(moss-.51));
    float caustic=projection*focus(aperture(point3)*1.18);
    col=mix(vec3(.0006,.006,.018),vec3(.011,.135,.146),moss*(.29+sky)*(.41+1.02*caustic));
    col=water(point3,col);
  `,"solid",10,ocean);

  // Small fans grow from the sand between outcrops. Round branches give
  // the silhouette volume as the camera crosses their plane of growth.
  fx.strip(9*63,3,`
    float colony=floor(id/63.);
    float tree=mod(id,63.)+1.;
    float level=floor(log2(tree)+.001);
    float angle=colony*.6981317+.472;
    vec2 side=polar(angle);
    vec2 base=side*(3.81+.6*sin(colony*9.));
    float size=.91+.39*cos(colony*8.);
    float len=.295;
    vec3 axis=vec3(0.,1.,0.);
    vec3 tip=vec3(0.);
    float phi=.14*cos(colony*9.);
    for(int i=0;i<6;i++){
      if(float(i)>level)break;
      if(i>0){
        tip+=axis*len;
        float node=floor(tree/exp2(level-float(i)));
        float turn=mod(node,2.)*2.-1.;
        float growth=hash(vec2(node,colony));
        phi=phi*.72+turn*(.28+.58*growth);
        len*=.68+.23*growth;
      }
      axis=normalize(vec3(-side.y*sin(phi),cos(phi),side.x*sin(phi))
        +vec3(.31*sin(colony+phi*3.),0.,.32*cos(3.*phi+colony)));
    }
    float f=uv.x;
    vec3 tangent=normalize(cross(axis,vec3(side.x,0.,side.y)));
    float radius=(.047*pow(.72,level)+.007)*(1.-.28*f+.133*cos(f*12.));
    float sweep=uv.y*tau;
    vec3 twig=tip+(f-.081)*axis*len
      +(tangent*cos(sweep)+cross(axis,tangent)*sin(sweep))*radius;
    twig.xz+=.039*twig.y*twig.y*polar(cycle()+colony);
    pos=vec3(base.x,sandAt(base)-.107,base.y)+size*twig;
    st.x=(level+f)/6.;
  `,`
    vec3 n=normalize(cross(dFdx(point3),dFdy(point3)));
    float fleck=grain2(point3.xy*37.);
    float sky=sat(.52+.42*n.y+.38*fleck);
    float light=focus(aperture(point3)*1.73)*projection;
    vec3 coral=mix(vec3(.014,.012,.04),vec3(.77,.105,.075),st.x*st.x);
    col=coral*(.25+sky*.52+light)+vec3(.31,.095,.037)*pow(st.x,6.);
    col=water(point3,col);
  `,"solid",5,ocean);

  // Arching, twisted blades in separate tufts. The base follows the same
  // sand height as the reef, even below the whale.
  fx.strip(248,14,`
    float cluster=floor(id/8.);
    float angle=cluster*2.4;
    vec2 radial=polar(angle);
    float distance=3.48+2.66*hash(vec2(cluster,9.));
    vec2 base=radial*distance+.42*(seed.xz-.5);
    float t=uv.x;
    float gust=cycle()+base.y+1.5*radial.x;
    float a=seed.x*tau+.78*sin(t*5.+gust);
    float width=(.076+.129*seed.y)*(.83+.17*sin(t*21.))*(1.-pow(t,4.));
    vec2 lean=vec2(-.36,.06)*t*t+polar(seed.z*tau)*(.31*t)+.08*t*polar(gust-9.*t);
    vec2 q=base+lean+(uv.y-.5)*width*polar(a);
    pos=vec3(q.x,sandAt(base)-.18+(.43+1.24*seed.y)*t,q.y);
  `,`
    float edge=smoothstep(.32,.49,abs(st.y-.5));
    col=mix(vec3(.0006,.006,.014),vec3(.012,.156,.12),st.x*(.29+edge*.36)*(.36+.64*seed.x));
    col+=vec3(.021,.13,.09)*st.x*focus(aperture(point3))*projection;
    col=water(point3,col);
  `,"solid",1,ocean);

  // A humpback's chin has long parallel throat pleats. They converge into a
  // pale belly, while a thin lip and a dark cheek separate it from the back.
  fx.strip(1,164,`
    float u=.5-.5*cos(uv.x*3.14159265);
    float a=(uv.y-.5)*tau;
    pos=skinPoint(u,a);
    st.x=u;
    bodyN=u<.00001 ? normalize(spine(0.)-spine(.001)) :
      normalize(cross(skinPoint(u+.001,a)-skinPoint(u-.001,a),
                      skinPoint(u,a+.005)-skinPoint(u,a-.005)));
  `,`
    float u=st.x,a=(st.y-.5)*tau;
    float h=sin(a);
    float crossWidth=sqrt(max(0.,1.-sq(1.-sat(u/.224))));
    vec2 salt=vec2(u*26.,(cos(a)*3.7+h*.38)*crossWidth);
    float mottling=fbm(salt);
    float dots=smoothstep(.66,.86,grain2(salt*6.1))*(1.-smoothstep(.12,.23,u));
    // Space the grooves by the projected width of the muzzle, so they
    // turn under the chin without meeting at a pole in a head-on view.
    h*=crossWidth;
    float seam=jaw(u);
    float lip=bell(h-seam,.022)*(1.-smoothstep(.239,.272,u));
    float edge=seam-.046-.43*smoothstep(.27,.56,u)-.21*smoothstep(.54,.96,u);
    edge+=.052*(mottling-.5);
    float under=1.-smoothstep(edge-.043,edge+.043,h);
    float side=cos(a)*crossWidth;
    float pleats=cos(61.*side*(1.-.39*smoothstep(.165,.62,u)));
    float rills=smoothstep(.12,.84,pleats)*(1.-smoothstep(.31,.65,u));
    vec3 back=mix(vec3(.001,.012,.037),vec3(.016,.083,.146),.178+.71*mottling+.18*h);
    float flecks=smoothstep(.71,.92,grain2(3.8*salt));
    back+=vec3(.053,.146,.175)*(.91*dots+.26*bell(h+.41,.093)+.38*flecks);
    vec3 belly=mix(vec3(.108,.236,.266),vec3(.34,.49,.49),mottling)*(.93-.32*rills);
    vec3 pigment=mix(back,belly,under);
    pigment+=vec3(.065,.17,.23)*bell(h-seam-.057,.06)*(1.-smoothstep(.22,.28,u));
    pigment=mix(pigment,abyss,lip);
    col=hide(normalize(bodyN),pigment);
  `,"solid",72,swim+"varying vec3 bodyN;");

  // Eyes and the raised knuckles on both sides of the rostrum follow the
  // exact section used by the main surface, even at maximum tail pitch.
  fx.layer(new T.SphereGeometry(1,12,8),`
    float signZ=mod(id,2.)*2.-1.;
    float j=floor(id*.5);
    float u=j<.5?.218:.009+.018*mod(j-1.,8.);
    float h=j<.5?-.118:jaw(u)+(j>8.?.81:.40)+.15*seed.y;
    float a=asin(h);
    if(signZ<0.)a=3.14159-a;
    pos=skinPoint(u,a)+position*(j<.5?.042:.013+.009*seed.z);
  `,`
    float eye=1.-step(1.5,id);
    vec3 n=normalize(faceN);
    float spec=pow(sat(dot(n,normalize(vec3(-.35,.48,1.)))),46.);
    col=mix(vec3(.04,.12,.164),vec3(.001,.005,.011)+.064*bell(n.z-.52,.21)*vec3(.56,.95,1.),eye);
    col+=vec3(1.5,2.,2.2)*spec*(.11+.89*eye);
    col=water(point3,col);
  `,"solid",34,swim);

  // Both flukes, two elongated pectoral fins and the recurved dorsal fin
  // are closed airfoil sections. Each has its own sweep, thickness and roll.
  fx.strip(5,54,`
    float signZ=mod(id,2.)*2.-1.;
    float f=uv.x;
    float a=uv.y*tau;
    float foil=sqrt(max(0.,1.-sq(f)));
    float hinge=sin(2.*cycle()-7.32);
    if(id<1.5){
      float lead=-.221+.908*pow(f,1.88);
      float trail=.192+.299*smoothstep(.0,.53,f)+.196*f*f;
      float chord=mix(lead,trail,.5+.5*cos(a));
      vec3 tangent=normalize(spine(.967)-spine(.925));
      float rise=.148*hinge*f*f+.105*(1.-f)*sin(a)+.047*sin(f*6.);
      vec2 yz=spin(.47+.24*cos(2.*cycle()-.4))*vec2(rise,1.165*f*signZ);
      pos=joint(.942,yz)+tangent*chord;
    }else if(id<3.5){
      float beat=sin(2.*cycle()-.63+.62*signZ-.94*f);
      float reach=1.46*(.79+.21*sin(cycle()+signZ))*f;
      float width=.051*(.81+.19*sin(5.1*f))*foil;
      float tip=.014*sq(cos(32.*f))*(1.-smoothstep(.67,1.,f));
      float u=.296+.147*f+.094*f*f+width*cos(a)-tip*sat(-cos(a));
      float height=-.17-(.54+.53*beat)*f-.18*sin(f*3.14)+.12*foil*sin(a);
      pos=joint(u,vec2(height,(.376+reach)*signZ));
    }else{
      float u=.687+.092*f+.064*cos(a)*(1.-f);
      pos=joint(u,vec2(girth(u).x-.094+.315*f,.083*sin(a)*(1.-f)));
    }
  `,`
    vec3 n=normalize(cross(dFdx(point3),dFdy(point3)));
    float leading=1.-smoothstep(.08,.27,abs(st.y-.5));
    float freckle=grain2(vec2(st.x*38.,st.y*12.));
    float pale=id<1.5?.63*step(.5,st.y):id<3.5?.35+.45*st.x+.33*leading:.024;
    pale=sat((pale+.125*freckle)*smoothstep(.14,.58,st.x)+.22*leading*smoothstep(.18,.44,st.x));
    col=hide(n,mix(vec3(.003,.028,.061),vec3(.29,.52,.54)*(.71+.29*freckle),pale));
  `,"solid",20,swim);

  // Closed sections follow the tangent of each school, so the fish keep
  // their thickness as the viewer moves around their heads and tails.
  fx.strip(190,12,`
    float a=cycle();
    float k=mod(id,4.);
    float travel=a+(seed.y-.5)*1.72+1.5707963*k;
    float reach=3.51+.76*seed.z;
    float dist=2.1+.85*seed.z;
    float phase=2.67*travel+2.33*a;
    float y=.5+.639*k+.316*sin(phase)+.51*(seed.x-.5);
    vec3 at=vec3(reach*cos(travel),y,dist*sin(travel));
    vec3 tangent=normalize(vec3(-reach*sin(travel),1.34*cos(phase),dist*cos(travel)));
    vec3 right=normalize(cross(tangent,vec3(0.,1.,0.)));
    vec3 up=cross(right,tangent);
    vec3 gap=at-spine(sat(at.x/4.85+.435));
    at+=normalize(gap+.0001)*max(0.,1.54-length(gap));
    float u=uv.x;
    float side=uv.y*tau;
    float scale=(.071+.145*hash(vec2(id,15.)))*smoothstep(1.45,3.77,distance(at,cameraPosition));
    float wide=u<.24?.225-.191*u/.24:.19*pow(sat(sin((u-.2)*3.92699)),.68);
    float bend=.235*sq(1.-u)*sin(13.*a+id+3.*u);
    float h=sin(side)*wide;
    float lateral=cos(side)*wide*(.12+.43*smoothstep(.19,.38,u))+bend;
    pos=at+(tangent*(u-.5)+up*h+right*lateral)*scale;
    st.y=.5+.5*sin(side);
  `,`
    float upper=smoothstep(.69,.97,st.y)*.72;
    col=mix(vec3(.001,.013,.032),vec3(.22,.58,.71),upper*seed.z);
    col+=vec3(.032,.12,.128)*bell(st.y-.56,.106)*smoothstep(.19,.46,st.x);
    col=water(point3,col);
  `,"solid",6,swim);

  // Suspended plankton follows the current. A smaller group of bubbles
  // traces two corkscrews up through the brighter side of the scene.
  fx.flare(`
    float loop=fract(seed.y+p/8.);
    float a=cycle();
    float rise=mix(-1.,roof,loop);
    float bubble=step(.955,seed.x);
    vec3 mote=vec3((seed.z-.5)*9.6+.18*sin(a+seed.x*21.),rise,(seed.x-.5)*8.5);
    mote.x+=.168*cos(a*2.+id);
    vec3 air=vec3(mix(-2.54,2.17,step(.5,seed.z))+.25*sin(loop*8.+seed.y*19.)+.47*seed.y+.13*cos(id*4.),rise,1.48+1.7*(seed.z-.5));
    pos=mix(mote,air,bubble);
    radius=vec2(mix(.009+.023*seed.x,.015+.027*seed.z,bubble))*step(hash(vec2(48.,id)),dust);
    radius*=smoothstep(0.,.13,loop)*(1.-smoothstep(.86,1.,loop));
    glimmer=(.21+1.38*veil(aperture(pos),pos.y))*(.15+1.16*sq(sin(a+seed.y+id)));
  `,`
    col=mix(vec3(.28,.8,1.),sunlight(),.58);
    float rim=bell(r-.59,.079);
    float film=(.22+.29*abs(q.y))*rim+.82*bell(length(q-vec2(-.2,.42)),.154);
    film+=.42*bell(length(q-vec2(.24,-.39)),.105);
    col+=vec3(.16,.49,.73)*rim*glimmer;
    opacity=mix(.13*bell(r,.36)+glint(q)*glimmer*.84,film,step(.955,seed.x))*(.51+.33*density);
  `,1660,ocean+"varying float glimmer;");
  const beams = openings.map(() => new T.Vector4());
  sea.material.uniforms.beams = { value: beams };
  const demo = fx.finish();
  // The authored seabed fills the scene above the studio's support plane.
  demo.layout.supportY = demo.layout.motion.min.y;
  return {
    ...demo,
    update(seconds:number) {
      demo.update(seconds);
      const t = seconds * Math.PI / 4;
      for (let i = 0; i < openings.length; i++) {
        const [x,z,width,power] = openings[i];
        const wave = Math.sin(2*t + x - z*.4);
        beams[i].set(
          x + .117*Math.cos(t+z) + .046*wave,
          z + .082*Math.sin(t-x) + .052*Math.cos(3*t+2*x),
          width*(1+.154*wave),
          power*(.89+.24*Math.cos(2*t+i)+.17*wave),
        );
      }
    },
  };
}
