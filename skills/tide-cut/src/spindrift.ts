// A lip is folded once in geometry, then split in the coordinates of
// that fold. Adjacent crests overlap, with wind-stretched droplets above.
import { brine } from "./brine";
export const spindrift = `
  varying vec2 coord;
  uniform float split,weather,salt;
  ${brine}
  float merge(float a,float b,float w){
    float h=max(0.,w-abs(a-b))/w;
    return min(a,b)-.25*w*h*h;
  }
  void main(){
    vec2 q=coord,drift=vec2(-weather*.27,weather*.29);
    vec2 uv=q+vec2(sin(q.y*8.+weather*.81),0.)*.044;
    uv.x+=.18*q.y*q.y;
    float swirl=ridge(uv*vec2(6.,4.)+drift,weather*.46);
    float spray=noise(uv*vec2(18.,14.)+swirl*2.+drift);
    float grit=noise(uv*vec2(58.,45.)+1.37*spray-drift);
    vec2 p=uv+vec2(swirl-.5,spray-.5)*vec2(.137,.054);
    p.x+=.017*(grit-.5);
    p.y+=.182*(p.x-.48)*sin(8.*p.x-weather*.67);
    float pool=length((p-vec2(.487,.252))*vec2(.662,1.221))-.227;
    float distanceToLip=pool;
    float interior=1.;
    for(int i=0;i<6;i++){
      vec2 seed=vec2(float(i)+.5,salt);
      float r=hash(seed);
      float centre=(float(i)+.7)/7.+.051;
      float high=.396+.229*r+.051*sin(3.14*centre+weather*1.14+salt);
      float x=p.x-centre-(p.y-.32)*(.11+(.5-r)*.47);
      float k=high-p.y;
      x+=sin(9.4*k+2.1*r)*.024+.11*sin(4.1*k)*k;
      float thick=.044+.034*hash(seed+1.54);
      float bead=length(vec2(x+.024*r,k)*vec2(.78,.733))-thick;
      float stem=abs(x)-thick*(.541+.91*smoothstep(.046,.137,k));
      float branch=merge(max(max(stem,-k),.236-p.y),bead,.024);
      float finger=length(vec2(x-.067,k+.028)*vec2(1.,.84))-.031*r;
      float sprayDrop=length(vec2(x+.041,k+.138)*vec2(.88,.656))-.021;
      distanceToLip=merge(distanceToLip,min(min(finger,sprayDrop),branch),.0245);
      float hollow=length(vec2(x-.063,k-.154)*vec2(.784,.51))-.021-.018*hash(seed-1.11);
      interior=min(interior,hollow);
    }
    float d=distanceToLip+.041*(spray-.5)+.021*(grit-.5);
    d=max(d,-interior+.019*(spray-.51));
    d=max(d,.24*(swirl+.14*grit+.68*split-.929));
    d=max(d,.107+.057*(grit-.5)-min(min(q.x,1.-q.x),min(q.y,1.-q.y)));
    d+=.036*(1.-smoothstep(.04,.178,p.y))+.036*split;
    float aa=min(.013,.65*fwidth(d));
    float opacity=1.-smoothstep(-aa-.0003,.0003+aa,d);
    float fold=q.y+.24*swirl+.142*spray+.044*grit;
    vec3 c=mix(navy,lake,cut(fold,.411));
    c=mix(c,glass,cut(fold,.471));
    c=mix(c,ink,line(fold-.521,.013));
    c=mix(c,rim,cut(fold,.534));
    c=mix(c,pearl,cut(fold,.597));
    float sketch=.62*swirl+.41*spray+.128*grit;
    c=mix(c,glass,.71*cut(sketch,.709));
    c=mix(c,pearl,cut(sketch,.822));
    c=mix(c,pearl,cut(d+.036*swirl+.01*q.y,-.011));
    c=mix(c,ink,cut(d,-.0066));
    float base=smoothstep(.081,.304,q.y+.066*swirl);
    if(opacity<.03)discard;
    gl_FragColor=vec4(pow(c,vec3(2.2)),opacity*(.48+.52*base));
    #include <colorspace_fragment>
  }`;
