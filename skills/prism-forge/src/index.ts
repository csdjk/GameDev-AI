import type { Host } from "../../../website/rendering/elemental";
import { glass } from "../../rose-aegis/src/index";

export function createDemo(host: Host) {
  const fx = glass(host, true);
  // Guard, filigree and grip share the blade's pivot.
  fx.strip(
    1,
    1,
    `
 pos.xy=spin(radians(lean))*((uv*2.-1.)*vec2(.87,.56)-vec2(0.,.999))*(1.-smoothstep(4.78,5.54,p));
 pos.y+=1.68;pos.z=.032;
 `,
    `
 vec2 v=(st*2.-1.)*vec2(.87,.56);float x=abs(v.x),y=v.y;
 float b=smoothstep(1.56,2.28,p);
 float wing=abs(y-.088-.44*sq(x)+.079*sin(5.*x))-.11*(1.-x/.82);
 wing=max(wing,x-.82*b);
 float feather=max(abs(y-.07+.16*sin(5.*x))-.042*(1.-x/.58),x-.58*b);
 float stem=max(x-.052-.007*cos(y*64.),abs(y+.164)-.29);
 float gem=x+abs(y-.102)*.76-.178;
 float pom=x+abs(y+.422)*.71-.081;
 float d=min(min(wing,feather),min(stem,min(gem,pom)));
 if(d>0.||b<.01)discard;
 col=vec3(1.55,.84,.19)*(.18+bell(d+.015,.012)+.4*b);
 if(min(gem,pom)<-.026)col=mix(vec3(.7,.003,.06),tint*1.95,bell(x,.047));
 opacity=b;
 `,
    "glass",
  );
  fx.flare(
    `pos.xy=spin(radians(lean))*vec2(0.,id<.5?-.897:1.56);pos.y+=1.68;pos.z=.088;
 radius=vec2(.76,.45);`,
    `
 col=tint+vec3(1.,.65,.23);opacity=(glint(q)*1.86+.07*bell(r,.54))*pulse(1.76+id*1.49,2.14+id*1.49,3.54+id*.19,4.72);`,
    2,
  );
  fx.strip(
    2,
    98,
    `
 float y=uv.x;
 vec2 xy=vec2((id-.5)*(.49-.104*y)*min(1.,(1.-y)*5.)*bladeWidth+(uv.y-.5)*.053,-.85+y*2.44);
 pos.xy=spin(radians(lean))*xy;pos.y+=1.68;pos.z=.014;`,
    `
 col=vec3(2.,1.42,.59)+tint;opacity=bell(st.y-.5,.18)*pulse(1.65+st.x*1.54,2.12+st.x*1.54,4.63,4.82);`,
  );
  return fx.finish();
}
