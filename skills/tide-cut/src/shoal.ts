import * as T from "three";
import { brine } from "./brine";
import { sin, cos } from "./motion";
import { lakePlane } from "./surface";

// A trochoidal section shoals as it runs around a bend. Only the lip
// overturns. Move its material sideways as well as away from the cut plane.
export function swell() {
  let a = 0,
    b = 0,
    steepness = 0;
  return {
    advance(x: number, t: number, energy: number) {
      a = 2.77 * x + 0.87 * sin(1.83 * x + 1.16 * t) - 1.37 * t;
      b = 4.27 * x + 3.71 * t + 0.48 * cos(a);
      steepness = energy * (0.799 + 0.202 * cos(3.33 * x - t));
    },
    along: 0,
    up: 0,
    section(v: number) {
      const wave = 8.51 * v + a + 0.55 * sin(4.2 * v + b);
      const chop = 15.8 * v - b;
      this.along = steepness * (0.172 * sin(wave) - 0.044 * sin(chop));
      this.up = steepness * (0.248 * cos(wave) + 0.053 * cos(chop));
    },
  };
}

export function seaSurface() {
  const uniforms = {
    seconds: { value: 0 },
    head: { value: 0 },
    span: { value: 0 },
    spill: { value: 0 },
    strain: { value: 0 },
    froth: { value: 1 },
    forming: { value: 0 },
    tide: { value: 0 },
  };
  return new T.ShaderMaterial({
    userData: { tideSurface: true },
    uniforms,
    side: T.DoubleSide,
    vertexShader: `
      varying vec2 st;
      varying vec3 N;
      varying float waterline;
      void main() {
        vec3 world=(modelMatrix*vec4(position,1.)).xyz;
        waterline=${lakePlane};
        st=uv;
        N=normalMatrix*normal;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 st;
      varying vec3 N;
      varying float waterline;
      uniform float seconds,head,span,spill,strain,froth,forming,tide;
      ${brine}

      // A cold sky over a much darker water column. The crest can turn
      // completely inside out, so orient the optical normal to the eye.
      vec3 pigment(vec3 n,float u,float v,float t,float swell,float tint){
        vec3 facing=n*inversesqrt(max(dot(n,n),1.e-7));
        if(facing.z<0.)facing=-facing;
        float horizon=1.-clamp(facing.z,0.,1.);
        float r=clamp(.49+dot(facing,vec3(-.33,.65,-.079)),0.,1.);
        float slope=.5+.5*cos(3.914*u-1.17*t+5.1*v);
        float shift=sin(2.61*u+.76*t+3.82*v);
        float fall=cos(3.43*u-1.42*t-v*5.6);
        float rib=.326+.155*shift+.061*fall;
        float sheen=v+.11*sin(u*2.2+t-v*4.)+.063*fall;
        float foot=.184+.045*fall+.063*sin(2.7*u+t);
        float shoulder=.689+.058*shift+.074*fall;
        float high=.928-.072*slope+.043*fall;
        float peak=.46+.32*shift+.13*fall+.18*(swell-.5)+.26*r;
        float day=clamp(.094+.77*r+.11*slope+.08*tint,0.,1.);
        vec3 trench=vec3(.037,.089,.227);
        vec3 body=mix(vec3(.041,.176,.487),vec3(.041,.591,.884),day);
        vec3 c=mix(trench,body,cut(v,foot));
        // Move the bands into and out of one another rather than carrying
        // a constant number of parallel stripes around the arc.
        float under=1.-cut(v-foot-.056-.141*slope,0.);
        c=mix(c,vec3(.079,.207,.456),under*cut(v,foot)*(.62+.29*fall));
        c=mix(c,trench,cut(v,shoulder)*(.82-.622*slope));
        c=mix(c,blue,cut(v,high));
        c=mix(c,navy,line(v-shoulder,.005+.034*(1.-slope)));
        float sun=clamp((.588+.4*slope)*(.33+.76*day),0.,1.);
        vec3 bright=mix(vec3(.085,.571,.857),vec3(.19,.826,.994),sun);
        float flash=line(sheen-.43,max(.0,.098*peak+.051*fall))*cut(peak,.067);
        c=mix(c,bright,flash);
        c=mix(c,bright,line(v-high+.072,.044+.052*fall)*cut(fall,-.37));
        c=mix(c,blue,line(v-foot+.061,.023+.017*shift)*.84);
        c=mix(c,bright,line(v-foot-.018,.011+.012*slope));
        c=mix(c,ink,line(v-foot,.004+.005*slope));
        c=mix(c,ink,line(v-shoulder+.004,.003+.005*slope));
        c=mix(c,ink,line(v-high-.014,.003+.003*shift));
        c=mix(c,navy,line(v-rib,.003+.004*slope)*cut(shift,-.29));
        c=mix(c,ink,line(sheen-.471-.086*peak,.004+.003*shift)*cut(peak,.46));

        // Refraction pools on the leading face of the curl. The narrow
        // reflection glides across a broader translucent facet underneath.
        float wave=noise(vec2(3.81*u,7.14*v+.81*fall));
        float focal=wave-.598+.12*shift+.19*(r-.5);
        float lens=exp(-abs(focal)*14.)*sun;
        c*=.845+.119*day+.17*swell;
        c+=vec3(.06,.187,.22)*lens;
        c+=vec3(.118,.199,.241)*pow(horizon,3.)*(.31+.63*slope);
        float roll=smoothstep(.25,.72,r)*smoothstep(.24,.7,peak);
        c=mix(c,glass,.429*cut(focal,.019)*roll);
        c=mix(c,rim,line(focal,.019)*roll*.84);
        c=mix(c,glass,line(sheen-.579,.025*sun)*cut(peak,.25));
        c=mix(c,pearl,line(sheen-.575,.009*sun)*cut(peak,.49));
        c=mix(c,rim,line(v-.052-.014*fall,.01+.008*shift));
        c=mix(c,pearl,line(v-.047-.014*fall,.005+.004*shift));
        c=mix(c,rim,line(v-high+.035,.008+.008*shift)*cut(slope,.42));
        c=mix(c,pearl,line(v-.97,.003+.009*sun));
        return c;
      }
      void main(){
        float t=seconds;
        float s=st.x,y=st.y,d=s*span;
        float sector=head-d;
        float run=sector-tide;
        float wet=smoothstep(.016,.392,d);
        float open=smoothstep(.02,.72,d);
        float tail=smoothstep(.57-.33*forming,.991,s);
        float edge=abs(2.*y-1.);
        float shear=sin(run*3.14+1.174*t+5.18*y);
        float drift=cos(run*4.73-2.61*t-6.21*y);
        float u=run+.057*shear+.039*drift-.105*y;
        float v=y+y*(1.-y)*((.153+.103*open)*shear+.113*drift+.059*sin(8.63*u+11.*y+2.19*t));
        vec2 cell=vec2(u*12.61,v*7.1);
        float eddy=ridge(cell+vec2(.72*t,1.41*y),t*1.67);
        float spray=noise(3.32*cell+2.34*eddy-.73*t);
        float grain=noise(vec2(62.2*run,56.3*y+1.46*eddy));
        float lineNoise=noise(vec2(u*3.92,v*28.6+1.42*shear));
        float crest=.5+.5*cos(3.19*u+1.4*t+6.92*v);
        float against=1.-smoothstep(.025,.345,waterline+.153*(eddy-.46));
        vec3 c=pigment(N,u,v,t,eddy,crest);
        #ifdef INK_WAVE
          // Broad, tapering cel bands follow the travelling folds. Keep the
          // fine refraction in the shadows and leave room for the white rim.
          float fold=v+.065*drift+.034*shear;
          float ridgeLine=.48+.125*shear-.054*drift;
          float lipLine=.81+.049*drift+.064*shear+.055*(eddy-.5);
          vec3 paint=mix(vec3(.036,.104,.41),vec3(.032,.311,.89),cut(fold,.176));
          paint=mix(paint,vec3(.046,.74,.98),cut(fold,ridgeLine));
          paint=mix(paint,vec3(.044,.38,.86),cut(fold,lipLine-.096));
          paint=mix(paint,ink,line(fold-.176,.014+.009*drift));
          paint=mix(paint,navy,line(fold-ridgeLine,.011+.011*shear));
          paint=mix(paint,rim,line(fold-ridgeLine-.052,max(.0,.03+.038*drift)));
          paint=mix(paint,pearl,line(fold-.235,.011+.01*shear));
          float curl=v-lipLine+.14*(eddy-.5)+.031*drift;
          paint=mix(paint,ink,cut(curl,-.016));
          paint=mix(paint,glass,cut(curl,.005));
          paint=mix(paint,pearl,cut(curl,.046));
          c=mix(c,paint,.74+.19*cut(curl,-.015));
          c=mix(c,ink,1.-cut(min(y,1.-y),.019+.008*drift));
        #endif
        c=mix(c,ink,max(line(y,.012+.004*shear),line(y-1.,.0095+.004*drift)));

        // A pocket opens between neighbouring jets under differential
        // acceleration. The dark edge is visible through the thinner film.
        float exposed=smoothstep(.019,.314,d);
        float fork=sin(2.64*run+.72*t);
        float crack1=abs(v-.19-.064*shear-.045*drift);
        float crack2=abs(v-.683-.069*drift-.051*sin(3.21*u+.61*t));
        float width1=clamp(.026+.034*fork+.016*drift,.0,.063);
        float width2=clamp(.018-.037*fork+.012*shear,.0,.059);
        float stress=(.46+.64*open+.36*forming+.43*spill)*exposed;
        float gap=min(crack1-width1*stress,crack2-width2*stress);
        gap+=.006*(eddy-.47)+.012*(lineNoise-.49)+.009*(spray-.43)+.021*(1.-stress);
        // The heel sheds first. Two pockets of air bite into the feed at
        // different depths, leaving three streams attached to the steel.
        float bend=smoothstep(2.92,3.23,t);
        float feed=1.-smoothstep(.041,.51+.128*shear,d);
        float split=.48+.27*sin(7.12*t+1.3*shear)+.23*drift;
        float cleftA=abs(y-.23-.052*shear-.061*sin(8.3*t+4.1*d))-(.111+.069*split)*feed;
        float cleftB=abs(y-.565-.045*drift-.038*sin(6.19*t+9.16*d))-(.063+.057*crest)*feed;
        float root=y-(.169+.127*split)*feed;
        float inlet=min(min(cleftA,cleftB),root);
        inlet+=.041*(1.-feed)+.078*(lineNoise-.47)+.024*(spray-.49)+.024*(eddy-.49);
        float intake=smoothstep(1.441,1.568,t)*(1.-smoothstep(1.844,2.136,t));
        float through=.177+.19*sin(16.*u+13.*y+.34*t)+.15*shear+.052*drift;
        float bite=feed*intake*(.063+.151*through);
        inlet+=.027*(1.-bend)+.042*forming-bite;
        inlet=max(inlet,(y-.818)*.89);
        // The tip skims across the surface before it plunges. Air drawn
        // through the fast lower facet opens a narrow, uneven second jet.
        float skim=smoothstep(4.573,4.786,t)*(1.-smoothstep(5.025,5.181,t));
        float pull=skim*(1.-smoothstep(.062,.534,d));
        float winding=.849+.042*shear+.021*drift+.012*sin(11.*u+5.2*t);
        float aperture=.052+.024*sin(6.61*u-2.37*t)+.051*(lineNoise-.51)+.034*(eddy-.5);
        float slit=abs(y-winding)-aperture*pull+.085*(1.-pull);
        inlet=min(inlet,slit);
        gap=min(gap,inlet);
        // The last film against the point runs faster than the inner
        // face. Preserve the contact and let its free edge fray downstream.
        float carry=smoothstep(1.984,2.194,t)*(1.-smoothstep(2.471,2.705,t));
        float grip=max(carry,.841*skim);
        float jet=grip*(1.-smoothstep(.074,.487,d));
        float ribbon=d+mix(.743,.947,bend)*t;
        float flick=sin(ribbon*38.+y*7.-.83*t);
        float flute=cos(ribbon*61.-y*11.+flick*1.8);
        float chalk=.563*lineNoise+.287*spray+.15*grain;
        float hollow=smoothstep(.004,.092,d)*jet;
        float frill=.033+.021*flick+.013*flute+.061*(chalk-.487)+.032*(eddy-.518);
        float lip=1.-y-hollow*frill+.20*(1.-smoothstep(.03,.81,jet))+.007*(1.-hollow);
        float slipstream=abs(y-.861-.043*flick+.016*flute)-.017*hollow+.079*(1.-hollow)+.184*(1.-jet);
        slipstream+=.031*(chalk-.44)+.015*(eddy-.46);
        gap=min(gap,min(lip,slipstream));
        float cap=jet*(1.-smoothstep(.002,.148,lip));
        float fissure=smoothstep(.001,.049,max(max(width1,width2)*stress,.067*feed));
        c=mix(c,glass,.71*line(gap-.024,.016)*fissure);
        c=mix(c,pearl,line(gap-.016,.006)*fissure);
        c=mix(c,ink,line(gap,.009)*fissure);
        float skin=1.-smoothstep(.017,.104,gap);
        float salt=.75*eddy+.139*spray+.111*grain;
        float turbulence=.209*pow(edge,2.21)+.098*crest+.104*tail+.102*skin+.038*wet;
        float pressure=salt+turbulence+.021+.157*(froth-1.)+.169*against+.176*spill
            +.107*forming+.042*drift+.052*shear-.046*(1.-wet) + .046*skin+.079*feed*bend+.073*feed*intake;
        float scour=1.-smoothstep(.0,.113,slit);
        pressure+=pull*(.037+.108*scour+.047*edge)*(.84+.42*drift);
        pressure+=cap*(.074+.047*flick+.051*flute+.251*(chalk-.46));
        pressure+=jet*.038*(1.-smoothstep(.002,.05,slipstream))*(.75+.25*flute);
        float foam=pressure*(.95+.05*smoothstep(.0,.13,d));
        #ifdef INK_WAVE
          foam-=.072*(1.-edge);
        #endif
        c=mix(c,ink,cut(foam,.872));
        c=mix(c,vec3(.194,.523,.754),cut(foam,.896));
        c=mix(c,vec3(.675,.885,.965),cut(foam,.917));
        c=mix(c,pearl,cut(foam,.942));
        float glint=spray*.638+lineNoise*.202+.16*grain+.083*crest;
        c=mix(c,rim,cut(glint,.888));
        c=mix(c,pearl,cut(glint,.917));
        // Bright streaks and pale foam follow converging seams of liquid.
        float lacing=ridge(vec2(7.32*run+2.14*shear,19.7*v+1.738*crest),.973*t);
        float fracture=lacing*.55+lineNoise*.23+.12*spray+.10*grain;
        c=mix(c,glass,cut(fracture+.085*skin,.697)*.64);
        c=mix(c,navy,cut(fracture+.057*edge,.762));
        c=mix(c,rim,cut(fracture+.057*edge,.779));
        c=mix(c,pearl,cut(fracture+.057*edge,.804));
        float fray=.54*lineNoise+.29*eddy+.17*spray;
        float spent=fray+.532*tail+.116*edge+.133*forming*edge+1.114*spill;
        float neck=smoothstep(.198,.432,s+.089*(eddy-.5))*(1.-smoothstep(.72,.973,s));
        float shred=strain*neck*(.591+.211*drift+.141*shear);
        spent+=shred;
        c=mix(c,pearl,cut(spent,.988)*smoothstep(.0,.14,shred));
        float film=waterline+.223*(eddy-.51)+.159*(spray-.5)+.074*(grain-.5);
        float pin=1.-smoothstep(.004,.16,d);
        c=mix(c,pearl,against*cut(.38*spray+.62*eddy,.539));
        float thin=(.116+.142*skin+.093*tail+.067*drift+.057*crest)*exposed;
        float a=1.-thin*(1.-cut(foam,.887));
        a*=1.-smoothstep(.58,.941,spill);
        a*=.31+.69*smoothstep(-.059,.112,film+.126*pin);
        if(film<-.077-.228*pin||gap<-.002||spent>1.061-.039*forming||s>.994-.089*lineNoise)discard;
        gl_FragColor=vec4(a*pow(max(c,vec3(0.)),vec3(2.2)),a);
      }`,
  });
}
