/**
 * The two moving backgrounds on the homepage. Each one is a few lines of
 * WebGL drawn straight on a canvas: no 3D library, no picture files.
 * Colours are the four suits: peacock, rani, marigold and leaf.
 */
const HEAD = `
precision highp float;
uniform vec2 R;      // size in pixels
uniform float T;     // seconds
uniform vec3 P[4];   // the last four taps: x, y, and when
vec3 suit(int i) {
  if (i == 0) return vec3(0.10, 0.74, 0.76);
  if (i == 1) return vec3(0.93, 0.16, 0.47);
  if (i == 2) return vec3(1.00, 0.68, 0.14);
  return vec3(0.36, 0.70, 0.27);
}`;

/** Rings of light spreading from behind the headline, broken into slanted facets like light through cut glass. */
export const RIPPLE = `${HEAD}
void main() {
  vec2 p = (gl_FragCoord.xy * 2.0 - R) / R.y;
  p.y -= 0.18;
  float facet = mod(p.x * 0.8 + p.y, 0.24);
  // The rings drift between a circle and a diamond, the shape of the board suit.
  float shape = 0.5 + 0.5 * sin(T * 0.13);
  float d = mix(length(p), (abs(p.x) + abs(p.y)) * 0.78, shape * 0.7) + facet * 0.62;
  // Soften the cut between facets, so the edges aren't jagged.
  float cut = smoothstep(0.0, 0.014, facet) * smoothstep(0.24, 0.226, facet);
  vec3 c = vec3(0.0);
  for (int j = 0; j < 4; j++) {
    for (int i = 0; i < 4; i++) {
      float f = float(i);
      float k = fract(T * 0.05 + float(j) * 0.25 - f * 0.014);
      float life = smoothstep(0.0, 0.16, k) * smoothstep(1.0, 0.55, k);
      // Every wave carries all four suits, side by side.
      c += suit(i) * life * cut * (0.0021 + 0.0009 * f) / (abs(k * 3.1 - d) + 0.0009);
    }
  }
  // A tap sends out a ring of its own.
  for (int i = 0; i < 4; i++) {
    float age = T - P[i].z;
    if (P[i].z > 0.0 && age < 2.4) {
      vec2 q = (gl_FragCoord.xy - P[i].xy) * 2.0 / R.y;
      float e = length(q) + mod(q.x * 0.8 + q.y, 0.24) * 0.3;
      c += suit(i) * (1.0 - age / 2.4) * 0.011 / (abs(age * 1.1 - e) + 0.004);
    }
  }
  // Quiet behind the words, dark at the edges.
  float words = smoothstep(0.45, 1.2, length((p - vec2(0.0, 0.05)) * vec2(min(1.0, 0.62 * max(1.0, R.y / R.x)), 1.25)));
  c *= mix(0.2, 1.0, words) * smoothstep(3.4, 0.9, length(p * vec2(0.8, 1.0)));
  c = 1.0 - exp(-c * 0.95);
  gl_FragColor = vec4(vec3(0.067, 0.075, 0.086) + c, 1.0);
}`;

/** Soft slanted beams of light, drifting upwards. */
export const BEAMS = `${HEAD}
float hash(float n) { return fract(sin(n * 91.7) * 4375.5); }
void main() {
  vec2 u = gl_FragCoord.xy / R;
  float x = u.x * (R.x / R.y) + u.y * 0.62;
  vec3 c = vec3(0.0);
  for (int i = 0; i < 13; i++) {
    float f = float(i), a = hash(f + 1.0), b = hash(f + 7.0);
    float at = mod(a * 4.6 + T * (0.012 + b * 0.02), 4.6) - 0.5;
    float wide = 0.05 + b * 0.17;
    float beam = exp(-pow((x - at) / wide, 2.0));
    float y = fract(u.y * 0.55 - T * (0.05 + a * 0.05) + b);
    float along = smoothstep(0.0, 0.35, y) * smoothstep(1.0, 0.55, y);
    float pulse = 0.7 + 0.3 * sin(T * (0.5 + a) + f);
    vec3 hue = i - (i / 3) * 3 == 0 ? suit(2) : (i - (i / 3) * 3 == 1 ? vec3(0.62, 0.10, 0.52) : suit(1));
    c += hue * beam * along * pulse * 0.46;
  }
  c = 1.0 - exp(-c * 1.1);
  gl_FragColor = vec4(vec3(0.165, 0.045, 0.098) + c * 0.82, 1.0);
}`;
