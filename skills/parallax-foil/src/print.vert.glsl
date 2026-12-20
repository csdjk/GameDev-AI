uniform float height;
uniform float depth;
uniform float distanceToPrint;
varying vec3 point;

void main() {
  vec2 xy = position.xy;
  float z = height * depth;
  #ifdef BACKGROUND_PLATE
    // The inpainted sky continues past the aperture at the steepest view.
    xy *= 1.24;
  #elif defined(BLADE_PLATE)
    // A straight die pivoted at the guard. Extend the cut beyond the right
    // edge instead of bending the blade down towards the frame.
    xy.x += .24 * uv.x;
    xy.y = xy.y * .36 - .75;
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
      z *= min(1., rim / .32);
    #else
      float rim = min(1.0 - abs(xy.x), 1.5 - abs(xy.y));
      z *= smoothstep(0.0, 0.30, rim);
    #endif
  #endif
  point = vec3(xy * (1.0 - z / distanceToPrint), z);
  gl_Position = projectionMatrix * viewMatrix * vec4(point, 1.);
}
