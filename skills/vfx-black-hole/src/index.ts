import * as T from "three";
import { sequence, type Host } from "../../../website/rendering/elemental";

export function createDemo(host: Host & { camera?: T.Camera }) {
  const fx = sequence({ scene: host.scene }, {
    duration: 6,
    view: [0.38, 0.218, 1],
    frame: [25, 15.8, 18],
    extent: 12.5,
    fields: ["gravityScale","diskReach","inclination","spinSpeed","corona"],
  });
  const lens = fx.strip(1, 1, `
    vec3 center=vec3(0.,9.,0.);
        vec4 clip=projectionMatrix*modelViewMatrix*vec4(center,1.);
        lensCenter=.5+.5*clip.xy/max(.001,clip.w);
        eye=(inverse(modelViewMatrix)*vec4(0.,0.,0.,1.)).xyz-center;
        pos=center+vec3((uv-.5)*57.,0.)*mat3(modelViewMatrix)/max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    vec3 center=vec3(0.,9.,0.);
        vec3 dir=normalize(point3-center-eye);
        float b=length(cross(eye,dir));
        float birth=pulse(0.,.84,5.28,6.);
        float k=.98+.02*cos(p*tau/6.);
        float unit=gravityScale*k*(.05+.95*birth);
        float dist=length(eye);
        float radius=b/unit;
        float aperture=(1.-smoothstep(14.7,23.8,b))*(1.-smoothstep(.73,1.,length(st*2.-1.)))*smoothstep(0.,.22,birth);
        aperture*=1.-smoothstep(12.,14.,radius);
        if(aperture<.001)discard;
        vec3 axis=normalize(vec3(sin(radians(inclination)),cos(radians(inclination)),.118));
        float alignment=dot(axis,normalize(eye));
        if(abs(alignment)<.015)axis=normalize(axis+normalize(eye)*(.015-alignment));
        vec3 x=eye;
        vec3 v=dir;
        float momentum=dot(cross(x,v),cross(x,v));
        float pass=1.,hits=0.,hole=0.;
        vec3 light=vec3(0.);
        float nearR=dist;
        // Leapfrog integration of a central field with an inverse fifth power vector term.
        for(int j=0;j<64;j++){
          float r=length(x);
          if(r<unit*1.005){hole=1.;break;}
          if(dot(x,v)>0.&&r>max(21.,unit*11.5))break;
          nearR=min(nearR,r);
          float ds=r*.146;
          vec3 mid=x+v*ds*.5;
          float ir=inversesqrt(max(.0000001,dot(mid,mid)));
          v-=1.5*unit*momentum*mid*ds*sq(ir*ir)*ir;
          vec3 next=mid+v*ds*.5;
          float h0=dot(x,axis),h1=dot(next,axis);
          if(h0*h1<=0.&&abs(h0-h1)>1.e-7&&hits<2.5){
            vec3 crossAt=mix(x,next,h0/(h0-h1));
            float R=length(crossAt)/unit;
            if(R>2.88&&R<12.){
              float absorb=0.;
              light+=plasma(crossAt,normalize(v),axis,unit,hits,absorb)*pass;
              pass*=1.-absorb;
              hits+=1.;
            }
          }
          x=next;
        }
        float rim=radius-2.593;
        float transmission=pass*(1.-hole)*smoothstep(0.,2.75,rim);
        vec4 behind=vec4(0.);
        if(transmission>0. && frameSize.x>0.) {
          // Thin lens in impact-radius units. Rays inside the Einstein ring
          // sample the far side of the center, then vanish at the horizon.
          vec2 uv=gl_FragCoord.xy/frameSize;
          float reach=1.-smoothstep(5.5,14.,radius);
          float bend=sq(5.25/radius)*reach;
          vec2 offset=(uv-lensCenter)*frameSize;
          float twist=.82*alignment*reach*min(1.,bend);
          vec2 source=lensCenter+spin(twist)*offset*(1.-bend)/frameSize;
          vec2 edge=min(source,1.-source);
          float inFrame=smoothstep(0.,.045,min(edge.x,edge.y));
          behind=texture2D(sceneColor,mix(uv,source,inFrame));
          if(displayEncoded)behind=sRGBTransferEOTF(behind);
        }
        // Chromatic edge glow and a narrow white-hot photon orbit.
        vec3 lateral=cross(eye,axis);
        float side=dot(lateral/max(.0001,length(lateral)),dir)*dist/unit;
        vec3 rimColor=mix(vec3(.078,.46,1.55),tint*2.2+vec3(.14,.05,.014),smoothstep(-2.6,1.15,side));
        float line=bell(rim,.015)+.54*bell(rim-.046,.008);
        float scatter=.31*bell(rim,.089)+.096*bell(rim,.305)+.019*bell(rim,.78);
        light+=(rimColor*(scatter+.19*line)+vec3(1.62,1.21,.83)*line)*pass*corona;
        light+=tint*.075*bell(nearR/unit-3.52,1.57)*(1.-hole);
        col=light+behind.rgb*transmission;
        opacity=aperture;
        // The mirror clears to transparent. Keep its unlit pixels uncovered
        // and let the shared shader apply alpha after the display transform.
        if(frameSize.x==0.) {
          float coverage=max(1.-transmission,sat(max(light.r,max(light.g,light.b))));
          col/=max(.0001,coverage);
          opacity*=coverage;
        }
  `, "glass", 1, `
    varying vec3 eye;
    varying vec2 lensCenter;
    #ifndef IS_VERTEX
    uniform sampler2D sceneColor;
    uniform vec2 frameSize;
    uniform bool displayEncoded;
    // Anisotropic noise is periodic about the orbital axis. Use a shear in radius
    // so the bright filaments tighten on the inner, faster lanes.
    vec3 plasma(vec3 at,vec3 ray,vec3 axis,float unit,float order,out float optical){
      float r=length(at)/unit;
      float span=diskReach;
      float u=(r-3.25)/span;
      vec3 along=normalize(cross(axis,at));
      float doppler=dot(along,ray);
      vec3 e=normalize(cross(axis,vec3(0.,0.,1.)));
      float a=atan(dot(at,cross(e,axis)),dot(at,e));
      float speed=spinSpeed*tau*p/6.;
      float phase=a-speed+1.12*r;
      float braid=sin(phase*4.+r*.63)*.069+.045*sin(phase*7.-r*1.4);
      float ring=r+braid+.047*sin(a*11.-2.*speed+r*2.);
      vec2 xy=polar(a-speed)*2.2;
      float clump=fbm(xy+vec2(r*.85,r*.22));
      float smoke=fbm(vec2(ring*5.2+.25*sin(phase*4.),.74*cos(phase*3.)+sin(phase)));
      float ribs=grain2(vec2(ring*21.,clump*6.+2.*sin(phase)));
      float band=abs(sin(ring*26.+2.6*clump-.5*speed));
      float thin=pow(band,16.);
      float layer=pow(max(0.,smoke*.76+.36*clump+.47*ribs-.39),2.42);
      float edge=smoothstep(-.03,.056,u)*(1.-smoothstep(.31,1.,u+.18*(clump-.46)));
      float heat=1.-smoothstep(0.,.74,u);
      float striation=.026+1.75*layer+.37*thin*clump;
      float radiance=edge*striation*(.56+2.1*heat)*exp(-1.05*doppler);
      float trace=bell(u-.046,.009)+bell(u-.188,.004)*.41+bell(u-.44,.006)*.17;
      float wake=bell(ring-4.33,.13)*.48+bell(ring-5.16,.06)*.25;
      float hotSpot=pow(max(0.,cos(a*2.-speed*2.+r*1.44)),6.);
      radiance+=edge*(trace+wake)*(.42+1.29*hotSpot);
      vec3 fire=mix(tint*vec3(1.62,.48,.21),tint*vec3(2.6,2.23,.81)+vec3(.36,.09,.014),heat);
      fire=mix(fire,vec3(.043,.29,1.21),smoothstep(.42,.94,u)*.91);
      fire=mix(fire,vec3(.13,.61,2.37),smoothstep(.68,1.,-doppler)*(.51+.47*smoke));
      fire+=vec3(1.28,.82,.48)*sq(heat)*(.22+.96*thin+hotSpot*.39);
      optical=edge*(.64+.31*smoke);
      // Irregular knots of gas and a narrow, faster front provide an orbital reference.
      float knot=pow(sat(.5+.5*sin(3.*(phase-speed)+.44*ring)),16.)*bell(r-5.72,.58);
      float flare=pow(sat(.5+.5*cos(phase*4.+speed)),44.)*bell(r-4.61,.19);
      vec2 tex=vec2(a-speed,ring*1.32);
      vec2 cellPos=vec2(sin(tex.x),cos(tex.x))*61.+vec2(4.5,7.3)*tex.y;
      float sparks=pow(grain2(cellPos),15.)*edge;
      vec3 knots=vec3(.36,.79,1.9)*knot+vec3(3.8,1.45,.23)*flare+vec3(1.86,1.5,.94)*sparks;
      return (fire*radiance*.86+knots)*max(0.,1.-.29*order);
    }
    #endif
  `);
  bindSceneColor(lens, host.camera);
  fx.strip(960, 5, `
    float a=seed.x*tau+(1.+floor(3.*seed.z))*spinSpeed*tau*p/6.;
        a+=(uv.x-.5)*(.004+.158*pow(seed.z,6.));
        vec3 norm=normalize(vec3(sin(radians(inclination)),cos(radians(inclination)),.118));
        vec3 bx=normalize(cross(norm,vec3(0.,0.,1.))),bz=cross(bx,norm);
        float rad=gravityScale*(3.8+diskReach*(.2+seed.y*.82))+.22*sin(a*2.);
        vec3 plane=(bx*cos(a)+bz*sin(a))*rad;
        vec3 center=vec3(0.,9.,0.);
        vec3 eye=(inverse(modelViewMatrix)*vec4(0.,0.,0.,1.)).xyz-center;
        float birth=pulse(0.,.84,5.28,6.);
        pos=center+(plane+norm*(.62+2.75*pow(seed.x,3.))*sin(id+2.*a))*birth;
        vec3 look=normalize(pos-center-eye);
        float visible=smoothstep(2.75,3.5,length(cross(look,eye))/gravityScale);
        pos+=vec3(0.,(uv.y-.5)*(.011+.03*seed.z)*visible,0.)*mat3(modelViewMatrix)/max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    col=mix(vec3(.16,.75,1.69),tint*2.+.2,seed.y);
        opacity=sin(st.x*3.14)*(.45+.47*cos(p*tau/3.+id))*(.24+.68*seed.z);
  `, "glow", 1);
  const demo = fx.finish();
  const framing = new T.Box3().setFromCenterAndSize(
    new T.Vector3(0, 9, 0), new T.Vector3(25, 15.8, 18),
  );
  const motion = framing.clone().expandByScalar(12.5);
  const layout = { kind: "floating" as const, motion, framing };
  return { ...demo, layout };
}

function bindSceneColor(
  lens: T.Mesh<T.BufferGeometry, T.ShaderMaterial>,
  mainCamera?: T.Camera,
) {
  // The transparent strip renders after the opaque scene. Reflection cameras
  // need only the disk's light and silhouette, never a copy of the main view.
  const frameSize = new T.Vector2();
  const sceneColor = { value: null as T.Texture | null };
  let capture: T.WebGLRenderTarget | T.FramebufferTexture | undefined;
  const displayEncoded = { value: false };
  Object.assign(lens.material.uniforms, { sceneColor, frameSize: { value: frameSize }, displayEncoded });
  lens.onBeforeRender = (renderer, _scene, camera) => {
    const target = renderer.getRenderTarget();
    if ((mainCamera && camera !== mainCamera) || lens.material.uniforms.p.value === 0) {
      frameSize.set(0, 0);
      return;
    }
    if (target) frameSize.set(target.width, target.height);
    else renderer.getDrawingBufferSize(frameSize);
    const { x: w, y: h } = frameSize;
    const type = target?.texture.type ?? T.UnsignedByteType;
    displayEncoded.value = !target && renderer.outputColorSpace === T.SRGBColorSpace;
    if (target?.samples) {
      // Resolve the opaque draws before the transparent pass. A multisampled
      // framebuffer cannot be copied directly to a WebGL texture.
      if (!(capture instanceof T.WebGLRenderTarget) || capture.texture.type !== type) {
        capture?.dispose();
        capture = new T.WebGLRenderTarget(w, h, { type, depthBuffer: false });
      }
      capture.setSize(w, h);
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const source = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
      const read = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
      renderer.setRenderTarget(capture);
      try {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, source);
        gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      } finally {
        renderer.setRenderTarget(target);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, read);
      }
      sceneColor.value = capture.texture;
    } else {
      if (!(capture instanceof T.FramebufferTexture) || capture.type !== type ||
          capture.image.width !== w || capture.image.height !== h) {
        capture?.dispose();
        capture = new T.FramebufferTexture(w, h);
        capture.type = type;
        capture.minFilter = capture.magFilter = T.LinearFilter;
      }
      renderer.copyFramebufferToTexture(capture);
      sceneColor.value = capture;
    }
  };
  lens.material.addEventListener("dispose", () => capture?.dispose());
}
