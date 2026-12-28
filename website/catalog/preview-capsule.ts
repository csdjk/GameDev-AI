import { CapsuleGeometry } from "three";

// Keep the cylinder length independent from the caps. A training target can
// pivot on its lower hemisphere without changing the projectile contact.
export function previewCapsule(radius=.65, length=1.1) {
  return new CapsuleGeometry(radius,length,20,48);
}

// Normalized cylinder height follows the target, even during recoil. The
// narrow paired bands make rotation and the extent of a hit easy to read.
export const targetMarkings = /* glsl */ `
  vec3 markTarget(vec3 baseColor, float height) {
    float d=abs(height-.5);
    float aa=clamp(.68*fwidth(height),.001,.027);
    float strap=1.-smoothstep(.041-aa,.041+aa,abs(d-.427));
    float thread=1.-smoothstep(.005-aa,.005+aa,abs(d-.423));
    float border=1.-smoothstep(.006-aa,.006+aa,abs(d-.355));
    vec3 coated=mix(baseColor,baseColor*.19+vec3(.012,.015,.024),strap);
    return coated+vec3(.84,.47,.148)*(.82*thread+.43*border);
  }
`;

