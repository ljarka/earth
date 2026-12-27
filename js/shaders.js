export const vertex = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

// The whole planet is one ray-traced sphere, so its edge stays perfectly round at any zoom.
export const fragment = `#version 300 es
precision highp float;
uniform highp samplerCube uMap;
uniform mat3 uTurn;      // Earth -> view
uniform vec2 uCenter;    // disc centre, in pixels
uniform float uRadius;   // disc radius, in pixels
uniform float uDistance; // camera distance, in Earth radii
uniform float uReady;    // 0..1, fades the globe in
out vec4 outColor;

const vec3 HAZE = vec3(0.529, 0.588, 0.647);
const vec2 SUN = vec2(0.669, -0.743);                  // where the Sun hides behind the disc
const vec3 MAGNETIC_POLE = vec3(0.0481, -0.1543, 0.9869);

// The cube map is stored equiangular: texels cover equal angles across a face.
vec3 warp(vec3 d) {
  vec3 a = abs(d);
  d /= max(a.x, max(a.y, a.z));
  return atan(d) * 1.2732395;
}

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float aurora(vec3 p, vec3 ray) {
  vec3 n = normalize(p);
  vec3 e = n * uTurn;                                  // view -> Earth
  float oval = (abs(dot(e, MAGNETIC_POLE)) - 0.905) / 0.035;
  float lon = atan(e.y, e.x);
  float curtain = 0.7 + 0.3 * sin(lon * 5.0 + 1.3 * sin(lon * 3.0));
  return exp(-oval * oval) * curtain / max(abs(dot(n, ray)), 0.09);
}

void main() {
  vec2 p = (gl_FragCoord.xy - uCenter) / uRadius;
  float focal = sqrt(uDistance * uDistance - 1.0);
  vec3 eye = vec3(0.0, 0.0, uDistance);
  vec3 ray = normalize(vec3(p, -focal));
  float along = -dot(eye, ray);
  float miss = length(eye + ray * along);              // closest approach to the centre
  if (miss > 1.12) { outColor = vec4(0.0); return; }

  float pixel = 1.0 / uRadius;
  float cover = 1.0 - smoothstep(1.0 - pixel, 1.0 + pixel, miss);
  vec3 color = vec3(0.0);

  // Surface. Rays past the edge reuse the edge itself, which keeps mip-mapping stable there.
  float half_ = sqrt(max(1.0 - miss * miss, 0.0));
  vec3 hit = normalize(eye + ray * (along - half_));
  vec3 surface = texture(uMap, warp(hit * uTurn)).rgb;
  float facing = max(-dot(hit, ray), 0.0);
  surface = mix(surface, HAZE, exp(-4.5 * facing) * 0.82);
  color = surface * cover;

  // Thin air and airglow just outside the edge.
  float above = max(miss - 1.0, 0.0);
  float outside = 1.0 - cover;
  color += outside * HAZE * 0.45 * exp(-above * 330.0);
  float glow = (miss - 1.0155) / 0.0028;
  color += outside * vec3(0.17, 0.10, 0.07) * exp(-glow * glow);

  // Aurora: a shell slightly above the ground, brightest where we look along it.
  const float SHELL = 1.017;
  if (miss < SHELL) {
    float reach = sqrt(SHELL * SHELL - miss * miss);
    float light = aurora(eye + ray * (along - reach), ray) * smoothstep(0.93, 1.0, miss);
    light += outside * aurora(eye + ray * (along + reach), ray);
    color += vec3(0.10, 0.55, 0.24) * light * 0.06;
  }

  // Sunrise crescent.
  float toSun = dot(normalize(p + 1e-6), SUN);
  float day = smoothstep(0.50, 1.0, toSun);
  float width = 0.0025 + 0.012 * day;
  float band = smoothstep(1.0 - width, 1.0 - width * 0.4, miss) * (1.0 - smoothstep(1.002, 1.007, miss));
  float strength = smoothstep(0.42, 0.70, toSun);
  color += band * strength * mix(vec3(0.25, 0.5, 1.0), vec3(1.1), smoothstep(0.5, 0.78, toSun));
  float away = abs(miss - 1.0);
  color += vec3(0.32, 0.48, 1.0) * strength * (0.45 * exp(-away * 150.0) + 0.10 * exp(-away * 28.0));

  // Fine grain, as in the ISO 51200 photograph; it also hides banding.
  color += (hash(gl_FragCoord.xy) - 0.5) * 0.045 * cover;
  color = clamp(color, 0.0, 1.0) * uReady;
  outColor = vec4(color, cover * uReady);
}`;
