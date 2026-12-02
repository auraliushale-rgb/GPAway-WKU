precision mediump float;
varying vec2 vUv;

uniform vec2 uRes;
uniform float uTime;
uniform float uLensX;
uniform vec2 uTouch;
uniform float uPress;

float sdRoundedBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + vec2(r);
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

vec3 sampleAmbient(vec2 uv, float t) {
  vec3 base = vec3(0.950, 0.962, 0.985);
  vec2 b1 = vec2(0.20 + 0.07 * sin(t * 0.45), 0.48 + 0.12 * cos(t * 0.35));
  vec2 b2 = vec2(0.78 + 0.07 * cos(t * 0.40), 0.52 + 0.12 * sin(t * 0.42));
  vec2 b3 = vec2(0.50 + 0.09 * sin(t * 0.30 + 1.4), 0.42 + 0.12 * cos(t * 0.32));
  float w1 = exp(-dot(uv - b1, uv - b1) * 7.5);
  float w2 = exp(-dot(uv - b2, uv - b2) * 7.2);
  float w3 = exp(-dot(uv - b3, uv - b3) * 8.2);
  return base
    + w1 * vec3(-0.13, 0.03, 0.15)
    + w2 * vec3(0.13, -0.02, -0.08)
    + w3 * vec3(0.02, -0.01, 0.13);
}

void main() {
  vec2 aspect = vec2(uRes.x / max(uRes.y, 1.0), 1.0);
  vec2 p = (vUv - 0.5) * aspect;
  vec2 halfBox = vec2(0.5 * aspect.x, 0.5);
  float d = sdRoundedBox(p, halfBox - 0.01, 0.48);
  if (d > 0.0) discard;

  float edgeWidth = 0.20;
  float edgeFactor = smoothstep(-edgeWidth, 0.0, d);
  vec2 grad = normalize(p + vec2(1e-4));
  vec2 refrUv = vUv - grad * (edgeFactor * edgeFactor * 0.064);

  vec2 lensDelta = (vUv - vec2(uLensX, 0.5)) * vec2(aspect.x * 1.12, 1.30);
  float lensDist = length(lensDelta);
  float lensFov = exp(-lensDist * lensDist * 4.4);
  refrUv -= lensDelta * (lensFov * (0.044 + 0.040 * uPress));

  float disp = edgeFactor * 0.013 + lensFov * 0.006;
  vec3 col;
  col.r = (sampleAmbient(refrUv + vec2(disp, 0.0), uTime).r + sampleAmbient(refrUv + vec2(0.014, 0.008), uTime).r) * 0.5;
  col.g = (sampleAmbient(refrUv, uTime).g + sampleAmbient(refrUv - vec2(0.012, 0.008), uTime).g) * 0.5;
  col.b = (sampleAmbient(refrUv - vec2(disp, 0.0), uTime).b + sampleAmbient(refrUv + vec2(-0.012, 0.010), uTime).b) * 0.5;

  float rimMask = smoothstep(-0.09, -0.006, d);
  float topLeftSpec = rimMask * smoothstep(-0.22, 0.9, -grad.y * 0.85 - grad.x * 0.45) * 0.82;
  float bottomBounce = rimMask * smoothstep(0.08, 0.9, grad.y) * 0.32;

  vec2 td = (vUv - uTouch) * aspect;
  float fingerGlow = exp(-dot(td, td) * 5.6) * uPress * 0.65;

  float mixAmt = clamp(0.32 + topLeftSpec + lensFov * 0.18 + fingerGlow, 0.0, 1.0);
  vec3 finalCol = mix(col, vec3(1.0), mixAmt);
  finalCol = clamp(finalCol + vec3(0.66, 0.82, 1.0) * bottomBounce * 0.42, 0.0, 1.0);
  float alpha = clamp(0.58 + rimMask * 0.26 + fingerGlow * 0.20, 0.0, 1.0);
  gl_FragColor = vec4(finalCol * alpha, alpha);
}
