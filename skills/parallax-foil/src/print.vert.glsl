uniform float height;
uniform float depth;
uniform float distanceToPrint;
varying vec3 point;

void main() {
  vec2 xy = position.xy;
  float z = height * depth;
  #ifdef BACKGROUND_PLATE
    // Ease the incoming sky into the rim so even a grazing ray sees artwork.
    // The centre and the outgoing edge travel at full depth.
    xy *= 1.24;
    vec2 ray = cameraPosition.xy / cameraPosition.z;
    vec2 rim = smoothstep(vec2(.18, .48), vec2(1., 1.5), -sign(ray) * xy);
    vec2 anchor = rim * smoothstep(vec2(.45), vec2(1.05), abs(ray));
    z *= 1. - max(anchor.x, anchor.y);
  #elif defined(BLADE_PLATE)
    // A straight die pivoted at the guard. Extend the cut beyond the right
    // edge instead of bending the blade down towards the frame.
    xy.x += .56 * uv.x;
    xy.y = xy.y * .42 - .69;
    float slope = depth * (height - .076) / 1.6;
    // Solve the plane equation in registered coordinates so the blade
    // remains straight even where the far tip is raised above the hand.
    z = (.076 * depth + slope * (xy.x + .6)) / (1. + slope * xy.x / distanceToPrint);
  #elif defined(FIGURE_PLATE) || defined(CHIPS_PLATE)
    // The hem and the bases of cut shards meet the rim. The tips stand proud
    // of the print, so the cropped bases can never float across the lettering.
    #ifdef CHIPS_PLATE
      // The lowest two shards originate at the foot of the card. Give each
      // shard one incline, including the one next to the bottom-right corner.
      float rim = uv.y < .115 ? xy.y + 1.5 : 1. - abs(xy.x);
      // Spread the incline at steep angles so it never folds back over itself.
      // Keep the two low shards clear of the gilded title.
      float tilt = length(cameraPosition.xy) / cameraPosition.z;
      float spread = mix(.64, .28, smoothstep(.15, .30, uv.y));
      z *= min(1., rim / (.32 + spread * max(0., tilt - .45)));
    #else
      float rim = min(1.0 - abs(xy.x), 1.5 - abs(xy.y));
      z *= smoothstep(0.0, 0.30, rim);
    #endif
  #endif
  point = vec3(xy * (1.0 - z / distanceToPrint), z);
  // Project into the laminate. Only the gallery camera projects the physical card.
  vec2 aperture = cameraPosition.z * point.xy - point.z * cameraPosition.xy;
  gl_Position = vec4(aperture / vec2(1., 1.5), 0., cameraPosition.z - point.z);
}
