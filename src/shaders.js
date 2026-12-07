// Single-pass WebGL shaders for instant-film double-material rendering,
// chemical developing animation, foil/holo ink, and analytical drop shadow.

export const CARD_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vTangent;
  varying vec3 vViewPos;

  void main() {
    vUv = uv;
    vNormal = normalize(normalMatrix * normal);
    vTangent = normalize(normalMatrix * vec3(1.0, 0.0, 0.0));
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const CARD_FRAG = /* glsl */ `
  precision highp float;

  uniform sampler2D uMap;
  uniform sampler2D uMask;
  uniform vec2 uTexel;
  uniform vec3 uLight;
  uniform vec3 uFoilTint;
  uniform float uHolo;
  uniform float uDevelop;
  uniform float uTime;

  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vTangent;
  varying vec3 vViewPos;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x),
      mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  // Cosine iridescence palette for holographic foil ink.
  vec3 rainbow(float t) {
    return 0.56 + 0.44 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67)));
  }

  void main() {
    vec3 base = texture2D(uMap, vUv).rgb;
    vec4 m = texture2D(uMask, vUv);
    float foil = m.r;
    float gloss = m.g;
    float isPhoto = m.b;

    // 1. Authentic chemical developing curve on the emulsion window
    if (isPhoto > 0.01 && uDevelop < 0.999) {
      vec2 d = vUv - vec2(0.5, 0.56);
      float swirl = 0.07 * sin(vUv.x * 9.0 + vUv.y * 7.0) - 0.14 * length(d);
      float t = clamp((uDevelop * 1.18 - 0.06) + swirl, 0.0, 1.0);
      t = t * t * (3.0 - 2.0 * t);

      vec3 unexposed = vec3(0.11, 0.145, 0.158);
      vec3 milkyTint = vec3(0.56, 0.63, 0.64);
      float lum = dot(base, vec3(0.299, 0.587, 0.114));
      vec3 proto = mix(vec3(lum) * 0.72 + vec3(0.12, 0.16, 0.17), base, smoothstep(0.28, 0.92, t));
      vec3 devCol = mix(unexposed, milkyTint, smoothstep(0.0, 0.32, t) * (1.0 - smoothstep(0.32, 0.85, t)));
      devCol = mix(devCol, proto, smoothstep(0.18, 1.0, t));
      base = mix(base, devCol, isPhoto);
    }

    // 2. Normal perturbation: recessed photo window bevel + tactile matte frame grain
    vec3 N = normalize(vNormal);
    vec3 T = normalize(vTangent);
    vec3 B = normalize(cross(N, T));

    float hL = texture2D(uMask, vUv - vec2(uTexel.x, 0.0)).a;
    float hR = texture2D(uMask, vUv + vec2(uTexel.x, 0.0)).a;
    float hD = texture2D(uMask, vUv - vec2(0.0, uTexel.y)).a;
    float hU = texture2D(uMask, vUv + vec2(0.0, uTexel.y)).a;
    vec2 bevelGrad = vec2(hL - hR, hD - hU) * 1.35;

    // Fine paper tooth on matte frame only; keep emulsion photo window mirror-smooth
    float matteAmount = 1.0 - smoothstep(0.35, 0.95, gloss);
    vec2 q = vUv * vec2(260.0, 320.0);
    vec2 tooth = (vec2(noise(q), noise(q + 7.3)) - 0.5) * 0.085 * matteAmount;
    vec2 crinkle = (vec2(noise(vUv * 150.0), noise(vUv * 150.0 + 11.1)) - 0.5) * 0.06 * foil;

    N = normalize(N + T * (bevelGrad.x + tooth.x + crinkle.x) + B * (bevelGrad.y + tooth.y + crinkle.y));

    vec3 V = normalize(vViewPos);
    vec3 L = normalize(uLight);
    vec3 H = normalize(L + V);

    float ndl = max(dot(N, L), 0.0);
    float ndv = max(dot(N, V), 0.0);
    float ndh = max(dot(N, H), 0.0);

    // 3. Soft studio diffuse illumination (keeps white instant-film frames crisp and clean)
    float diffuse = 0.84 + 0.18 * ndl;
    vec3 lit = base * diffuse;

    // 4. Dual-material specular: glossy photo emulsion vs satin/matte frame
    float photoCoat = smoothstep(0.35, 1.0, gloss);
    float satinCoat = smoothstep(0.1, 0.45, gloss) * (1.0 - photoCoat);

    float sharpSpec = pow(ndh, 54.0) * 0.38 + pow(ndh, 11.0) * 0.075;
    float fresnel = pow(1.0 - ndv, 3.4) * 0.16;
    lit += vec3(1.0, 0.995, 0.985) * (sharpSpec + fresnel) * photoCoat;
    lit += vec3(1.0) * (pow(ndh, 16.0) * 0.055) * satinCoat;

    // 5. Metallic / holographic foil ink reflection on caption & back note
    if (foil > 0.02) {
      float foilSpec = pow(ndh, 24.0) * 0.85 + pow(ndh, 6.0) * 0.25 + pow(1.0 - ndv, 2.2) * 0.22;
      vec3 foilTint = uFoilTint;
      if (uHolo > 0.5) {
        float shift = dot(N, V) * 1.45 + dot(N, L) * 0.85 + vUv.x * 0.55 + vUv.y * 0.35;
        foilTint = mix(uFoilTint, rainbow(shift), 0.88);
      }
      vec3 metallic = mix(base * 0.72, foilTint * (0.62 + foilSpec * 1.15), 0.72);
      lit = mix(lit, metallic, smoothstep(0.05, 0.85, foil));
    }

    // 6. Subtle optical grain in midtones only
    float l = dot(lit, vec3(0.299, 0.587, 0.114));
    float grain = (hash12(gl_FragCoord.xy + fract(uTime * 3.17) * 413.0) - 0.5) * 0.012;
    lit += grain * smoothstep(0.04, 0.32, l) * (1.0 - smoothstep(0.82, 1.0, l));

    gl_FragColor = vec4(clamp(lit, 0.0, 1.0), 1.0);
  }
`;

export const RIM_VERT = /* glsl */ `
  varying vec3 vNormal;
  void main() {
    vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const RIM_FRAG = /* glsl */ `
  precision mediump float;
  uniform vec3 uColor;
  uniform vec3 uLight;
  varying vec3 vNormal;

  void main() {
    vec3 N = normalize(vNormal);
    vec3 L = normalize(uLight);
    float lit = 0.76 + 0.24 * max(dot(N, L), 0.0);
    gl_FragColor = vec4(uColor * lit, 1.0);
  }
`;

export const SHADOW_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const SHADOW_FRAG = /* glsl */ `
  precision mediump float;
  uniform vec2 uHalfSize;
  uniform float uRadius;
  uniform float uBlur;
  uniform float uStrength;
  varying vec2 vUv;

  void main() {
    // Centered coordinates in world-ish units matching padded shadow quad
    vec2 p = (vUv - 0.5) * (uHalfSize * 2.0 + vec2(uBlur * 2.6));
    vec2 q = abs(p) - (uHalfSize - vec2(uRadius));
    float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uRadius;
    float a = (1.0 - smoothstep(-uBlur * 0.25, uBlur, d)) * uStrength;
    if (a < 0.003) discard;
    gl_FragColor = vec4(0.08, 0.07, 0.1, a);
  }
`;
