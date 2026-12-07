import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// ---------------------------------------------------------------------------
// Dreamy tropical island: mirror-calm water with real reflections, glass
// bubbles, wind-blown grass, drifting light motes, bloom and film grain.
// The camera follows scroll keyframes ("dive in" through a pastel mist on the
// first scroll) and the sky fades from soft morning to sunset.
// ---------------------------------------------------------------------------

const V3 = THREE.Vector3;
const lerp = THREE.MathUtils.lerp;
const clamp = THREE.MathUtils.clamp;
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// Camera stops, one per page section (index matches <section> order).
const KEYFRAMES = [
  { pos: [27, 12, 34], target: [0, 2.2, 0] }, // home
  { pos: [10, 4.6, 16], target: [0, 2.6, -2.5] }, // about
  { pos: [-15, 6.5, 12], target: [-4, 1.8, 0] }, // rooms
  { pos: [12, 3, 30], target: [3, 1.2, 15] }, // amenities
  { pos: [0.01, 44, 26], target: [0, 0, 1] }, // gallery
  { pos: [24, 5, 24], target: [-20, 5, -20] }, // book
  { pos: [42, 24, 50], target: [0, 0, 0] }, // contact
];

// Fixed viewpoints used to render preview images for rooms and the gallery.
export const VIEWS = {
  bungalow: { pos: [9, 4.2, 12], target: [0, 2.6, -2.5], tod: 0.12 },
  garden: { pos: [-1.5, 3.3, 8.5], target: [-7, 2, 2], tod: 0.05 },
  ocean: { pos: [0.4, 3.5, 2.2], target: [4.5, 1.2, 22], tod: 0.35 },
  aerial: { pos: [0.01, 46, 22], target: [0, 0, 1], tod: 0.08 },
  jetty: { pos: [2.6, 2.3, 28], target: [1, 2.2, 4], tod: 0.85 },
  beach: { pos: [-6, 1.9, 15], target: [4, 1.6, 6], tod: 0.25 },
  boat: { pos: [10, 1.7, 27], target: [5.5, 0.8, 21], tod: 0.15 },
  firepit: { pos: [0, 2.4, 12], target: [-3.5, 1, 7], tod: 1 },
  sunset: { pos: [24, 4, 24], target: [-20, 6, -20], tod: 1 },
};

// Dreamy pastel palette: soft peach morning → violet-coral sunset.
const PALETTE = {
  day: {
    zenith: '#86aee8', horizon: '#fde3d6', sun: '#fff0dc', sunI: 2.5,
    hemiSky: '#e9e6ff', hemiGround: '#f5d6bd', hemiI: 1.1,
    deep: '#4e7cc6', shallow: '#86e2d6', cloud: '#fff4f0', mote: '#fff4dc',
  },
  sunset: {
    zenith: '#3a3487', horizon: '#ff9f8d', sun: '#ffab78', sunI: 1.8,
    hemiSky: '#ffb9aa', hemiGround: '#5a3f7a', hemiI: 0.8,
    deep: '#3b3a88', shallow: '#6aa9bf', cloud: '#ffc2b4', mote: '#ffd2a8',
  },
};

// ---------------------------------------------------------------------------

function groundY(x, z) {
  let y = -1;
  const s = 1 - (Math.hypot(x, z) / 13) ** 2;
  if (s > 0) y = Math.max(y, -0.6 + 1.6 * Math.sqrt(s));
  const g = 1 - (Math.hypot(x + 1, z + 1.5) / 9) ** 2;
  if (g > 0) y = Math.max(y, 0.35 + 0.9 * Math.sqrt(g));
  return y;
}
function grassY(x, z) {
  const g = 1 - (Math.hypot(x + 1, z + 1.5) / 9) ** 2;
  return g > 0 ? 0.35 + 0.9 * Math.sqrt(g) : -1;
}

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const mat = (color, extra = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0, flatShading: true, ...extra });

function shadowed(obj, cast = true, receive = true) {
  obj.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = cast;
      o.receiveShadow = receive;
    }
  });
  return obj;
}

// --- Sky -------------------------------------------------------------------

const skyMaterial = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  depthWrite: false,
  fog: false,
  uniforms: {
    uZenith: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uSun: { value: new THREE.Color() },
    uSunDir: { value: new V3(0, 1, 0) },
  },
  vertexShader: /* glsl */ `
    varying vec3 vDir;
    void main() {
      vDir = position;
      vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      gl_Position = p.xyww;
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 uZenith, uHorizon, uSun, uSunDir;
    varying vec3 vDir;
    void main() {
      vec3 d = normalize(vDir);
      float h = d.y;
      vec3 col = mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.42));
      if (h < 0.0) col = mix(uHorizon, uHorizon * 0.85, clamp(-h * 4.0, 0.0, 1.0));
      float s = max(dot(d, normalize(uSunDir)), 0.0);
      col += uSun * pow(s, 5.0) * 0.32 * (1.2 - clamp(h, 0.0, 1.0));
      col += uSun * pow(s, 48.0) * 0.6;
      col = mix(col, uSun * 2.6 + 0.6, smoothstep(0.9988, 0.9994, s));
      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
});

function makeSky() {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), skyMaterial);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  return mesh;
}

// --- Mirror water ------------------------------------------------------------

// Gentle swell shared by the vertex (height) and fragment (normal) shaders.
const WAVES_GLSL = /* glsl */ `
  uniform float uTime;
  vec3 wave(vec2 p, vec2 d, float f, float s, float a) {
    d = normalize(d);
    float ph = dot(p, d) * f + uTime * s;
    return vec3(a * sin(ph), a * f * cos(ph) * d);
  }
  float damp(vec2 p) { return smoothstep(9.0, 24.0, length(p)) * 0.8 + 0.2; }
  vec3 swell(vec2 p) {
    return (wave(p, vec2(1.0, 0.3), 0.21, 0.9, 0.16)
          + wave(p, vec2(-0.4, 1.0), 0.37, 1.3, 0.08)
          + wave(p, vec2(0.7, -0.7), 0.83, 1.9, 0.03)) * damp(p);
  }
`;

function makeOcean(reflectTexture, textureMatrix) {
  const geo = new THREE.PlaneGeometry(2, 2, 200, 200);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    p.setXY(i, Math.sign(x) * x * x * 520, Math.sign(y) * y * y * 520);
  }
  geo.rotateX(-Math.PI / 2);

  const material = new THREE.ShaderMaterial({
    fog: true,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uDeep: { value: new THREE.Color() },
        uShallow: { value: new THREE.Color() },
        uSunDir: { value: new V3(0, 1, 0) },
        uSunColor: { value: new THREE.Color() },
        uReflect: { value: null },
        uTexMatrix: { value: new THREE.Matrix4() },
      },
    ]),
    vertexShader: /* glsl */ `
      ${WAVES_GLSL}
      uniform mat4 uTexMatrix;
      varying vec3 vWorld;
      varying vec4 vRefl;
      #include <fog_pars_vertex>
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vRefl = uTexMatrix * vec4(world.x, 0.0, world.z, 1.0);
        world.y += swell(world.xz).x;
        vWorld = world.xyz;
        vec4 mvPosition = viewMatrix * world;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      ${WAVES_GLSL}
      uniform vec3 uDeep, uShallow, uSunDir, uSunColor;
      uniform sampler2D uReflect;
      varying vec3 vWorld;
      varying vec4 vRefl;
      #include <fog_pars_fragment>
      void main() {
        vec2 p = vWorld.xz;
        vec3 g = swell(p)
          + wave(p, vec2(0.3, 1.0), 2.3, 2.6, 0.006)
          + wave(p, vec2(-1.0, 0.2), 3.7, 3.1, 0.004)
          + wave(p, vec2(0.8, 0.6), 6.1, 4.0, 0.002);
        vec3 n = normalize(vec3(-g.y, 1.0, -g.z));
        float d = length(p);
        vec3 V = normalize(cameraPosition - vWorld);
        vec3 L = normalize(uSunDir);

        float lagoon = 1.0 - smoothstep(12.5, 32.0, d);
        vec3 base = mix(uDeep, uShallow, lagoon) * (max(dot(n, L), 0.0) * 0.35 + 0.65);

        vec2 ruv = vRefl.xy / vRefl.w + n.xz * 0.12;
        vec3 refl = texture2D(uReflect, ruv).rgb;
        float fres = pow(1.0 - max(dot(n, V), 0.0), 3.0);
        float mirror = clamp(mix(0.22, 0.8, smoothstep(12.0, 36.0, d)) + fres * 0.25, 0.0, 0.94);
        vec3 col = mix(base, refl, mirror);

        vec3 H = normalize(L + V);
        col += uSunColor * pow(max(dot(n, H), 0.0), 220.0) * 2.2;

        float ring = sin(d * 2.4 - uTime * 1.2) * 0.5 + 0.5;
        float foam = smoothstep(0.72, 1.0, ring) * (1.0 - smoothstep(12.3, 14.0, d)) * smoothstep(11.5, 12.1, d);
        col = mix(col, vec3(1.0), foam * 0.4);

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  material.uniforms.uReflect.value = reflectTexture;
  material.uniforms.uTexMatrix.value = textureMatrix;
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  return mesh;
}

// --- Island ----------------------------------------------------------------

function makeIsland() {
  const g = new THREE.Group();
  const bump = (geo, amount, seed) => {
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const n = Math.sin(x * 3.1 + seed) * Math.cos(z * 2.7 - seed) + Math.sin((x + z) * 5.3 + seed * 2) * 0.5;
      p.setY(i, y + n * amount * (y > 0 ? 1 : 0.3));
    }
    geo.computeVertexNormals();
    return geo;
  };

  const sand = new THREE.Mesh(bump(new THREE.SphereGeometry(1, 72, 28), 0.025, 1), mat('#f6e2c2', { flatShading: false }));
  sand.scale.set(13, 1.6, 13);
  sand.position.y = -0.6;
  const grass = new THREE.Mesh(bump(new THREE.SphereGeometry(1, 56, 20), 0.04, 4), mat('#7fba5e', { flatShading: false }));
  grass.scale.set(9, 0.9, 9);
  grass.position.set(-1, 0.35, -1.5);
  g.add(sand, grass);

  const wet = new THREE.Mesh(new THREE.RingGeometry(11.6, 13.6, 96), mat('#e4caa0', { flatShading: false }));
  wet.rotation.x = -Math.PI / 2;
  wet.position.y = 0.02;
  g.add(wet);
  return shadowed(g, false, true);
}

// --- Wind-blown grass (instanced, swaying in the vertex shader) -------------

function makeGrass(count, time, avoid) {
  const blade = new THREE.BufferGeometry();
  blade.setAttribute('position', new THREE.Float32BufferAttribute([-0.05, 0, 0, 0.05, 0, 0, -0.032, 0.5, 0, 0.032, 0.5, 0, 0, 1, 0], 3));
  blade.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(5).fill([0, 1, 0]).flat(), 3));
  blade.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]);

  const material = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.75, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nvarying float vBladeH;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float hgt = position.y;
        vec4 root = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float gust = sin(uTime * 1.4 + root.x * 0.45 + root.z * 0.3) * 0.6 + sin(uTime * 2.6 + root.x * 1.7) * 0.25;
        transformed.x += gust * hgt * hgt * 0.3;
        transformed.z += cos(uTime * 1.1 + root.z * 0.8) * hgt * hgt * 0.14;
        vBladeH = hgt;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vBladeH;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(0.42, 1.2, vBladeH);');
  };

  const mesh = new THREE.InstancedMesh(blade, material, count);
  const r = rng(99);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new V3();
  const pos = new V3();
  const up = new V3(0, 1, 0);
  const c = new THREE.Color();
  const lo = new THREE.Color('#6fae52');
  const hi = new THREE.Color('#c4e57e');
  let i = 0;
  let guard = 0;
  while (i < count && guard++ < count * 20) {
    const a = r() * Math.PI * 2;
    const rad = Math.sqrt(r()) * 8.6;
    const x = -1 + Math.cos(a) * rad;
    const z = -1.5 + Math.sin(a) * rad;
    const gy = grassY(x, z);
    if (gy < groundY(x, z) - 0.01) continue;
    if (avoid.some(([ax, az, ar]) => Math.hypot(x - ax, z - az) < ar)) continue;
    pos.set(x, gy - 0.05, z);
    q.setFromAxisAngle(up, r() * Math.PI);
    const h = 0.3 + r() * 0.45;
    s.set(1 + r() * 0.6, h, 1);
    m.compose(pos, q, s);
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, c.copy(lo).lerp(hi, r()));
    i++;
  }
  mesh.count = i;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}

// --- Floating light motes ------------------------------------------------------

function makeMotes(count) {
  const r = rng(5);
  const pos = new Float32Array(count * 3);
  const seed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (r() - 0.5) * 90;
    pos[i * 3 + 1] = r() * 22;
    pos[i * 3 + 2] = (r() - 0.5) * 90;
    seed[i] = r();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color('#fff4dc') },
      uScale: { value: 1 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime, uScale;
      attribute float aSeed;
      varying float vAlpha;
      void main() {
        vec3 p = position;
        p.y = mod(p.y + uTime * (0.15 + aSeed * 0.35), 22.0) + 0.4;
        p.x += sin(uTime * 0.3 + aSeed * 40.0) * 0.8;
        p.z += cos(uTime * 0.25 + aSeed * 30.0) * 0.8;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = uScale * (1.5 + aSeed * 3.5) * (28.0 / -mv.z);
        gl_Position = projectionMatrix * mv;
        float edge = smoothstep(0.4, 2.0, p.y) * (1.0 - smoothstep(18.0, 22.0, p.y));
        vAlpha = (0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * 1.7 + aSeed * 60.0))) * edge;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d);
        gl_FragColor = vec4(uColor * a * a * vAlpha * 0.9, 1.0);
      }`,
  });
  const points = new THREE.Points(geo, material);
  points.frustumCulled = false;
  return points;
}

// --- Post-processing: film grain, vignette, soft chromatic fringe -----------

const FilmShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uGrain: { value: 0.032 },
    uVignette: { value: 0.32 },
    uFringe: { value: 0.0009 },
    uRes: { value: new THREE.Vector2(1, 1) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime, uGrain, uVignette, uFringe;
    uniform vec2 uRes;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec2 c = vUv - 0.5;
      float r = length(c);
      vec2 off = c * uFringe * r * 4.0;
      vec3 col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      col *= 1.0 - uVignette * smoothstep(0.35, 0.9, r);
      col += (hash(floor(vUv * uRes) + fract(uTime * 7.0) * 113.0) - 0.5) * uGrain;
      gl_FragColor = vec4(col, 1.0);
    }`,
};

// --- Buildings -------------------------------------------------------------

function makeHut({ w = 4, d = 3.4, h = 2.2, roofH = 2.3, over = 1.1, wall = '#c98b5a', glow }) {
  const g = new THREE.Group();
  const lift = 0.55;
  const wood = mat('#8a5a3b');
  const deckMat = mat('#b07a4f');

  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, lift + 0.6, 6), wood);
    post.position.set(sx * (w / 2 + 0.3), lift / 2 - 0.3, sz * (d / 2 + 0.55) + 0.3);
    g.add(post);
  }
  const deck = new THREE.Mesh(new THREE.BoxGeometry(w + 1.1, 0.18, d + 1.6), deckMat);
  deck.position.set(0, lift, 0.3);
  g.add(deck);

  const walls = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(wall));
  walls.position.set(0, lift + h / 2 + 0.09, -0.2);
  g.add(walls);

  const front = -0.2 + d / 2 + 0.035;
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.6, 0.07), wood);
  door.position.set(0, lift + 0.89, front);
  g.add(door);
  for (const sx of [-1, 1]) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.7, 0.07), glow);
    win.position.set(sx * w * 0.3, lift + h * 0.62, front);
    g.add(win);
    const side = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.7, 0.8), glow);
    side.position.set(sx * (w / 2 + 0.035), lift + h * 0.62, -0.2);
    g.add(side);
  }

  // Porch railing
  const railMat = wood;
  const rz = 0.3 + (d + 1.6) / 2 - 0.08;
  for (const sx of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry((w + 1.1) / 2 - 0.7, 0.08, 0.08), railMat);
    rail.position.set(sx * ((w + 1.1) / 4 + 0.35), lift + 0.7, rz);
    g.add(rail);
    for (let i = 0; i < 3; i++) {
      const baluster = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.7, 0.07), railMat);
      baluster.position.set(sx * (0.7 + i * ((w + 1.1) / 2 - 0.75) / 2), lift + 0.35, rz);
      g.add(baluster);
    }
  }

  // Thatched pyramid roof in two layers
  const rad = (w / 2 + over) * Math.SQRT2;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(rad, roofH, 4, 1), mat('#d8ae68'));
  roof.rotation.y = Math.PI / 4;
  roof.scale.z = (d / 2 + over + 0.3) / (w / 2 + over);
  roof.position.set(0, lift + h + roofH / 2 + 0.05, 0.1);
  const roof2 = new THREE.Mesh(new THREE.ConeGeometry(rad * 0.62, roofH * 0.62, 4, 1), mat('#bf9351'));
  roof2.rotation.y = Math.PI / 4;
  roof2.scale.z = roof.scale.z;
  roof2.position.set(0, lift + h + roofH * 0.78, 0.1);
  g.add(roof, roof2);

  // Porch lantern
  const lantern = new THREE.Mesh(new THREE.OctahedronGeometry(0.16), glow);
  lantern.position.set(w / 2 - 0.2, lift + h - 0.25, front + 0.6);
  g.add(lantern);
  return shadowed(g);
}

// --- Palms -----------------------------------------------------------------

function frondGeometry(L = 3.2, N = 10) {
  const pos = [];
  const idx = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const x = t * L;
    const y = 0.55 * t - 1.7 * t * t;
    const w = 0.6 * Math.pow(Math.max(0, Math.sin(Math.PI * Math.min(1, t * 1.04))), 0.8) + 0.02;
    pos.push(x, y + 0.07, 0, x, y - 0.14 * w, w, x, y - 0.14 * w, -w);
  }
  for (let i = 0; i < N; i++) {
    const a = i * 3, b = (i + 1) * 3;
    idx.push(a, a + 1, b, b, a + 1, b + 1, a, b, a + 2, b, b + 2, a + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

const PALM = {
  frond: frondGeometry(),
  frondShort: frondGeometry(2.4, 8),
  leafA: mat('#3f9d4a', { side: THREE.DoubleSide }),
  leafB: mat('#2f7f3d', { side: THREE.DoubleSide }),
  trunkA: mat('#9b6b43'),
  trunkB: mat('#7d5434'),
  nut: mat('#5a3a1f'),
};

function makePalm(height, lean, seed) {
  const r = rng(seed);
  const g = new THREE.Group();
  const curve = new THREE.QuadraticBezierCurve3(new V3(0, 0, 0), new V3(lean * 0.15, height * 0.55, 0), new V3(lean, height, 0));
  const segs = 10;
  const up = new V3(0, 1, 0);
  for (let i = 0; i < segs; i++) {
    const p0 = curve.getPoint(i / segs);
    const p1 = curve.getPoint((i + 1) / segs);
    const len = p0.distanceTo(p1);
    const rad = 0.24 * (1 - (i / segs) * 0.45);
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.86, rad, len * 1.04, 7), i % 2 ? PALM.trunkA : PALM.trunkB);
    seg.position.copy(p0).add(p1).multiplyScalar(0.5);
    seg.quaternion.setFromUnitVectors(up, p1.clone().sub(p0).normalize());
    g.add(seg);
  }
  const crown = new THREE.Group();
  crown.position.copy(curve.getPoint(1));
  const n = 8;
  for (let i = 0; i < n; i++) {
    const holder = new THREE.Group();
    holder.rotation.y = (i / n) * Math.PI * 2 + r() * 0.4;
    const leaf = new THREE.Mesh(i % 3 === 0 ? PALM.frondShort : PALM.frond, i % 2 ? PALM.leafA : PALM.leafB);
    leaf.rotation.z = (r() - 0.3) * 0.5;
    holder.add(leaf);
    crown.add(holder);
  }
  for (let i = 0; i < 3; i++) {
    const nut = new THREE.Mesh(new THREE.IcosahedronGeometry(0.17, 0), PALM.nut);
    const a = (i / 3) * Math.PI * 2;
    nut.position.set(Math.cos(a) * 0.22, -0.25, Math.sin(a) * 0.22);
    crown.add(nut);
  }
  g.add(crown);
  g.userData = { crown, phase: r() * 10 };
  return shadowed(g);
}

// --- Props -----------------------------------------------------------------

function makeJetty() {
  const g = new THREE.Group();
  const plank = mat('#a8774d');
  const post = mat('#6e4a30');
  const x = 2.5, z0 = 9, z1 = 25;
  for (let z = z0; z < z1; z += 0.55) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(2, 0.12, 0.48), plank);
    p.position.set(x + (Math.sin(z * 7) * 0.04), 0.82, z);
    g.add(p);
  }
  for (let z = z0 + 1; z <= z1; z += 2.6) {
    for (const s of [-1, 1]) {
      const pp = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 2.8, 6), post);
      pp.position.set(x + s * 1.05, -0.4, z);
      g.add(pp);
    }
  }
  return shadowed(g);
}

function makeBoat() {
  const g = new THREE.Group();
  const geo = new THREE.BoxGeometry(1.5, 0.6, 3.6, 1, 1, 4);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i), y = p.getY(i);
    const taper = z > 0.9 ? 1 - ((z - 0.9) / 0.9) * 0.85 : 1;
    p.setX(i, p.getX(i) * taper * (y < 0 ? 0.7 : 1));
    if (z > 1.7) p.setY(i, y + 0.15);
  }
  geo.computeVertexNormals();
  const hull = new THREE.Mesh(geo, mat('#f6f1e6'));
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.1, 2.2), mat('#ff7a59'));
  stripe.position.set(0, 0.1, -0.3);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.08, 0.4), mat('#a8774d'));
  seat.position.set(0, 0.22, -0.4);
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.06, 1.2), mat('#2ec4c4'));
  canopy.position.set(0, 1.2, -0.7);
  g.add(hull, stripe, seat, canopy);
  for (const sx of [-1, 1]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1, 4), mat('#6e4a30'));
    pole.position.set(sx * 0.55, 0.7, -0.7);
    g.add(pole);
  }
  return shadowed(g);
}

function makeLounger(color) {
  const g = new THREE.Group();
  const wood = mat('#b98a5c');
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.12, 1.6), wood);
  base.position.y = 0.32;
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.1, 0.8), wood);
  back.position.set(0, 0.58, -0.92);
  back.rotation.x = 0.7;
  const towel = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.04, 1.3), mat(color));
  towel.position.set(0, 0.4, 0.05);
  g.add(base, back, towel);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.3, 0.07), wood);
    leg.position.set(sx * 0.3, 0.15, sz * 0.65);
    g.add(leg);
  }
  return shadowed(g);
}

function makeUmbrella(color) {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.4, 5), mat('#efe6d5'));
  pole.position.y = 1.2;
  const top = new THREE.Mesh(new THREE.ConeGeometry(1.5, 0.6, 8, 1), mat(color));
  top.position.y = 2.4;
  g.add(pole, top);
  return shadowed(g);
}

function makeFirepit(glow) {
  const g = new THREE.Group();
  const stone = mat('#8d8a85');
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const s = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), stone);
    s.position.set(Math.cos(a) * 0.65, 0.1, Math.sin(a) * 0.65);
    g.add(s);
  }
  const logMat = mat('#5d3b22');
  for (let i = 0; i < 3; i++) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.9, 5), logMat);
    log.rotation.set(Math.PI / 2 - 0.4, (i / 3) * Math.PI, 0);
    log.position.y = 0.2;
    g.add(log);
  }
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.9, 6), glow);
  flame.position.y = 0.55;
  g.add(flame);
  // Seating logs
  for (const a of [0.4, 2.2, 4.1]) {
    const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 1.3, 6), logMat);
    seat.rotation.set(0, -a, Math.PI / 2);
    seat.position.set(Math.cos(a) * 1.7, 0.2, Math.sin(a) * 1.7);
    g.add(seat);
  }
  g.userData.flame = flame;
  return shadowed(g);
}

function makeIslet(scale, seed) {
  const g = new THREE.Group();
  const sand = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 10), mat('#ecd5a3'));
  sand.scale.set(5 * scale, 1.2 * scale, 4 * scale);
  sand.position.y = -0.5 * scale;
  g.add(sand);
  const r = rng(seed);
  for (let i = 0; i < 2 + Math.floor(r() * 2); i++) {
    const palm = makePalm(4 + r() * 2.5, 0.8 + r(), seed + i * 13);
    palm.position.set((r() - 0.5) * 4 * scale, 0.4 * scale, (r() - 0.5) * 2.5 * scale);
    palm.rotation.y = r() * Math.PI * 2;
    palm.scale.setScalar(scale);
    g.add(palm);
  }
  return g;
}

function makeCloud(r, material) {
  const g = new THREE.Group();
  const n = 4 + Math.floor(r() * 4);
  for (let i = 0; i < n; i++) {
    const s = 2.5 + r() * 3.5;
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 2), material);
    puff.position.set((i - n / 2) * 3.2 + r() * 2, r() * 1.8, (r() - 0.5) * 3);
    puff.scale.y = 0.65;
    g.add(puff);
  }
  return g;
}

function makeBird(material) {
  const g = new THREE.Group();
  const wingGeo = new THREE.BufferGeometry();
  wingGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.25, 0, 0, 0.25, 1.1, 0, 0.05], 3));
  wingGeo.computeVertexNormals();
  const left = new THREE.Mesh(wingGeo, material);
  const right = new THREE.Mesh(wingGeo, material);
  right.scale.x = -1;
  g.add(left, right);
  g.userData = { left, right };
  return g;
}

// --- Glass bubbles -------------------------------------------------------------

const BUBBLES = [
  // x, y, z, radius
  [20, 4.6, 19, 1.9],
  [-15, 5.5, 13, 2.3],
  [17, 3.4, 9, 1.4],
  [-5, 9, -13, 2.9],
  [14, 1.9, 22, 1.1],
  [-21, 3.2, -2, 1.7],
  [5, 12, 5, 1.2],
  [24, 6.5, -13, 2.5],
  [-9, 2.4, 22, 0.9],
];

// ---------------------------------------------------------------------------

export function createWorld(canvas, { reducedMotion = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  if (!renderer.getContext()) throw new Error('WebGL unavailable');
  const small = Math.min(window.innerWidth, window.innerHeight) < 700;
  const maxDpr = small ? 1.5 : 1.75;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, maxDpr));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog('#fde3d6', 70, 330);
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 1200);

  // Lights — soft, blurred shadows for a dreamy feel.
  const hemi = new THREE.HemisphereLight('#e9e6ff', '#f5d6bd', 1.1);
  const sun = new THREE.DirectionalLight('#fff0dc', 2.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 1, far: 160 });
  sun.shadow.radius = 7;
  sun.shadow.blurSamples = 12;
  sun.shadow.bias = -0.0004;
  const fireLight = new THREE.PointLight('#ff8a3d', 0, 14, 1.6);
  scene.add(hemi, sun, sun.target, fireLight);

  const glow = new THREE.MeshStandardMaterial({ color: '#2c4b55', emissive: '#ffb45c', emissiveIntensity: 0, roughness: 0.4, flatShading: true });
  const flameMat = new THREE.MeshStandardMaterial({ color: '#ff9a3d', emissive: '#ff7a1a', emissiveIntensity: 0.8, flatShading: true });

  // Planar reflection target for the mirror water.
  const reflectRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  const textureMatrix = new THREE.Matrix4();
  const mirrorCam = new THREE.PerspectiveCamera();
  const clipBelowWater = new THREE.Plane(new V3(0, 1, 0), 0.05);

  const sky = makeSky();
  const ocean = makeOcean(reflectRT.texture, textureMatrix);
  scene.add(sky, ocean, makeIsland());

  const place = (obj, x, z, rotY = 0, yOff = 0) => {
    obj.position.set(x, groundY(x, z) + yOff, z);
    obj.rotation.y = rotY;
    scene.add(obj);
    return obj;
  };

  place(makeHut({ w: 5, d: 4, h: 2.4, roofH: 2.6, wall: '#c98b5a', glow }), 0, -2.5, 0, -0.05);
  place(makeHut({ w: 3, d: 2.6, h: 1.9, roofH: 2, over: 0.9, wall: '#d79a63', glow }), -7, 2, 0.6, -0.05);
  place(makeHut({ w: 3, d: 2.6, h: 1.9, roofH: 2, over: 0.9, wall: '#cf8f5c', glow }), 7.2, 1.2, -0.55, -0.05);

  const palms = [];
  const palmSpots = [
    [-165, 9.6, 6.8], [-125, 9.2, 6], [-82, 10.2, 7.2], [-42, 9.4, 5.6],
    [0, 10.2, 6.6], [32, 9.6, 5.4], [138, 9.8, 7], [172, 9.2, 5.8], [-8, 4.5, 5.2], [-150, 4.8, 6.2],
  ];
  palmSpots.forEach(([deg, rad, h], i) => {
    const a = THREE.MathUtils.degToRad(deg);
    const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
    const palm = makePalm(h, 1.1 + (i % 3) * 0.4, 100 + i * 17);
    place(palm, x, z, -Math.atan2(z, x), -0.1);
    palms.push(palm);
  });

  scene.add(makeJetty());
  const boat = makeBoat();
  boat.position.set(5.6, 0, 21);
  boat.rotation.y = 0.25;
  scene.add(boat);

  place(makeLounger('#2ec4c4'), 5.2, 8.6, 0.35);
  place(makeLounger('#ff7a59'), 6.8, 7.8, 0.45);
  place(makeUmbrella('#ff7a59'), 6.1, 7.4);
  place(makeLounger('#f6f1e6'), -6.4, 8.2, -0.4);
  place(makeUmbrella('#2ec4c4'), -7.2, 7.6);

  const fire = place(makeFirepit(flameMat), -3.5, 7, 0);
  fireLight.position.set(-3.5, groundY(-3.5, 7) + 1.2, 7);

  const timeUniform = { value: 0 };
  scene.add(
    makeGrass(small ? 5000 : 11000, timeUniform, [
      [0, -2.2, 4.2], [-7, 2, 2.6], [7.2, 1.2, 2.6], [-3.5, 7, 2.4],
    ]),
  );

  const rockMat = mat('#a49c95', { flatShading: false });
  const rr = rng(7);
  for (let i = 0; i < 10; i++) {
    const a = rr() * Math.PI * 2;
    const rad = 11.5 + rr() * 2.5;
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.3 + rr() * 0.6, 1), rockMat);
    rock.position.set(Math.cos(a) * rad, -0.05, Math.sin(a) * rad);
    rock.rotation.set(rr() * 3, rr() * 3, 0);
    rock.scale.y = 0.7;
    if (Math.abs(rock.position.x - 2.5) > 2 || rock.position.z < 9) scene.add(shadowed(rock));
  }

  [[-75, -55, 1.1, 3], [92, -28, 0.9, 5], [-48, 95, 0.8, 9], [60, 120, 0.7, 11]].forEach(([x, z, s, seed]) => {
    const islet = makeIslet(s, seed);
    islet.position.set(x, 0, z);
    scene.add(islet);
  });

  const cloudMat = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.45, roughness: 1, fog: false });
  const clouds = [];
  const cr = rng(42);
  for (let i = 0; i < 12; i++) {
    const c = makeCloud(cr, cloudMat);
    c.userData = { angle: cr() * Math.PI * 2, radius: 90 + cr() * 140, speed: 0.004 + cr() * 0.006 };
    c.position.y = 38 + cr() * 22;
    clouds.push(c);
    scene.add(c);
  }

  const birdMat = new THREE.MeshBasicMaterial({ color: '#4a4660', side: THREE.DoubleSide });
  const birds = [];
  for (let i = 0; i < 6; i++) {
    const b = makeBird(birdMat);
    b.userData.orbit = { r: 16 + i * 2.2, h: 13 + (i % 3) * 2.5, speed: 0.12 + (i % 4) * 0.025, phase: i * 1.1 };
    b.scale.setScalar(0.7);
    birds.push(b);
    scene.add(b);
  }

  const motes = makeMotes(small ? 260 : 520);
  scene.add(motes);

  // Iridescent glass bubbles drifting around the island.
  const bubbleMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    metalness: 0,
    roughness: 0.03,
    transmission: 1,
    thickness: 4.5,
    ior: 1.45,
    attenuationColor: '#efe4ff',
    attenuationDistance: 10,
    specularIntensity: 1,
    iridescence: 1,
    iridescenceIOR: 1.28,
    iridescenceThicknessMinimum: 180,
    iridescenceThicknessMaximum: 620,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    envMapIntensity: 2.6,
  });
  const bubbleGeo = new THREE.SphereGeometry(1, 48, 32);
  const bubbles = BUBBLES.slice(0, small ? 5 : BUBBLES.length).map(([x, y, z, r], i) => {
    const m = new THREE.Mesh(bubbleGeo, bubbleMat);
    m.scale.setScalar(r);
    m.position.set(x, y, z);
    m.userData = { base: new V3(x, y, z), phase: i * 1.7, r };
    scene.add(m);
    return m;
  });

  // Environment map rendered from the sky, so the glass and water pick up its colours.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const envSky = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), skyMaterial);
  const envSea = new THREE.Mesh(new THREE.CircleGeometry(400, 32), new THREE.MeshBasicMaterial({ color: '#5a7fc8' }));
  envSea.rotation.x = -Math.PI / 2;
  envSea.position.y = -12;
  // Bright HDR "studio" lights so the glass catches crisp highlights.
  const envSunMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const envSun = new THREE.Mesh(new THREE.SphereGeometry(30, 16, 8), envSunMat);
  const envPanel = new THREE.Mesh(new THREE.PlaneGeometry(160, 60), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 4.8, 4.6), side: THREE.DoubleSide }));
  envPanel.position.set(-180, 160, 120);
  envPanel.lookAt(0, 0, 0);
  envScene.add(envSky, envSea, envSun, envPanel);
  let envRT = null;
  let envTod = -1;
  function updateEnvironment(t) {
    if (envRT && Math.abs(t - envTod) < 0.06) return;
    envTod = t;
    envSea.material.color.copy(ocean.material.uniforms.uDeep.value);
    envSunMat.color.copy(sun.color).multiplyScalar(8);
    envSun.position.copy(sunDir).multiplyScalar(400);
    const next = pmrem.fromScene(envScene, 0.02, 0.1, 1000);
    bubbleMat.envMap = next.texture;
    scene.environment = next.texture;
    envRT?.dispose();
    envRT = next;
  }
  scene.environmentIntensity = 0.3;

  // Post-processing chain: bloom → tone mapping → film grain & vignette.
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.38, 0.75, 0.82);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const film = new ShaderPass(FilmShader);
  composer.addPass(film);

  // --- Time of day ---------------------------------------------------------

  const C = (hex) => new THREE.Color(hex);
  const day = Object.fromEntries(Object.entries(PALETTE.day).map(([k, v]) => [k, typeof v === 'string' ? C(v) : v]));
  const dusk = Object.fromEntries(Object.entries(PALETTE.sunset).map(([k, v]) => [k, typeof v === 'string' ? C(v) : v]));
  const sunDir = new V3();

  function applyTimeOfDay(t) {
    const mix = (k, target) => target.copy(day[k]).lerp(dusk[k], t);
    const su = skyMaterial.uniforms;
    mix('zenith', su.uZenith.value);
    mix('horizon', su.uHorizon.value);
    mix('sun', su.uSun.value);
    mix('horizon', scene.fog.color);
    mix('sun', sun.color);
    mix('hemiSky', hemi.color);
    mix('hemiGround', hemi.groundColor);
    mix('cloud', cloudMat.color);
    mix('cloud', cloudMat.emissive);
    mix('mote', motes.material.uniforms.uColor.value);
    sun.intensity = lerp(day.sunI, dusk.sunI, t);
    hemi.intensity = lerp(day.hemiI, dusk.hemiI, t);

    const el = THREE.MathUtils.degToRad(lerp(38, 4.5, t));
    const az = THREE.MathUtils.degToRad(lerp(35, -135, t));
    sunDir.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az));
    su.uSunDir.value.copy(sunDir);
    sun.position.copy(sunDir).multiplyScalar(70);

    const ou = ocean.material.uniforms;
    mix('deep', ou.uDeep.value);
    mix('shallow', ou.uShallow.value);
    ou.uSunColor.value.copy(sun.color);
    ou.uSunDir.value.copy(sunDir);

    const g = smooth(0.45, 0.95, t);
    glow.emissiveIntensity = g * 2.6;
    glow.color.set(g > 0.5 ? '#3a2a1a' : '#2c4b55');
    flameMat.emissiveIntensity = 0.8 + g * 2.6;
    fireLight.intensity = g * 22;
    bloom.strength = lerp(0.38, 0.6, t);
    updateEnvironment(t);
  }

  // --- Reflections ---------------------------------------------------------

  const dir = new V3();
  const bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  function renderReflection(cam) {
    cam.getWorldDirection(dir);
    dir.y = -dir.y;
    mirrorCam.position.set(cam.position.x, -cam.position.y, cam.position.z);
    mirrorCam.up.set(0, 1, 0);
    mirrorCam.lookAt(dir.add(mirrorCam.position));
    mirrorCam.fov = Math.min(cam.fov + 18, 110);
    mirrorCam.aspect = cam.aspect;
    mirrorCam.near = cam.near;
    mirrorCam.far = cam.far;
    mirrorCam.updateProjectionMatrix();
    mirrorCam.updateMatrixWorld();
    textureMatrix.copy(bias).multiply(mirrorCam.projectionMatrix).multiply(mirrorCam.matrixWorldInverse);

    ocean.visible = false;
    sky.position.copy(mirrorCam.position);
    renderer.clippingPlanes = [clipBelowWater];
    renderer.setRenderTarget(reflectRT);
    renderer.clear();
    renderer.render(scene, mirrorCam);
    renderer.setRenderTarget(null);
    renderer.clippingPlanes = [];
    ocean.visible = true;
    sky.position.copy(cam.position);
  }

  // --- Camera --------------------------------------------------------------

  const frames = KEYFRAMES.map((k) => ({ pos: new V3(...k.pos), target: new V3(...k.target) }));
  const camPos = frames[0].pos.clone();
  const camTarget = frames[0].target.clone();
  const desiredPos = new V3();
  const desiredTarget = new V3();
  let progress = 0;
  let tod = 0;
  let todShown = -1;
  const orbit = { yaw: 0, pitch: 0, yawGoal: 0, pitchGoal: 0, lastInput: -1e9 };
  const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
  let width = 1, height = 1;

  function computeDesired(f) {
    const i = clamp(Math.floor(f), 0, frames.length - 1);
    const j = Math.min(i + 1, frames.length - 1);
    const t = smooth(0, 1, f - i);
    desiredPos.lerpVectors(frames[i].pos, frames[j].pos, t);
    desiredTarget.lerpVectors(frames[i].target, frames[j].target, t);
    const aspect = width / height;
    if (aspect < 1) {
      const k = lerp(1.45, 1, clamp((aspect - 0.45) / 0.55, 0, 1));
      desiredPos.sub(desiredTarget).multiplyScalar(k).add(desiredTarget);
    }
  }

  const offset = new V3();
  const spherical = new THREE.Spherical();
  function applyOrbit(pos, target) {
    offset.copy(pos).sub(target);
    spherical.setFromVector3(offset);
    spherical.theta += orbit.yaw + pointer.sx * 0.12;
    spherical.phi = clamp(spherical.phi - orbit.pitch - pointer.sy * 0.05, 0.15, Math.PI / 2 - 0.04);
    offset.setFromSpherical(spherical);
    pos.copy(target).add(offset);
  }

  function frameHero(amount) {
    const portrait = width / height < 0.9;
    const ox = portrait ? 0 : -0.2 * width * amount;
    const oy = portrait ? 0.16 * height * amount : 0;
    if (Math.abs(ox) + Math.abs(oy) < 0.5) camera.clearViewOffset();
    else camera.setViewOffset(width, height, ox, oy, width, height);
  }

  function sizeTargets(w, h, dpr) {
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    composer.setPixelRatio(dpr);
    composer.setSize(w, h);
    const rs = small ? 0.4 : 0.5;
    reflectRT.setSize(Math.round(w * dpr * rs), Math.round(h * dpr * rs));
    film.uniforms.uRes.value.set(w * dpr * 0.6, h * dpr * 0.6);
  }

  function resize() {
    width = canvas.clientWidth || window.innerWidth;
    height = canvas.clientHeight || window.innerHeight;
    sizeTargets(width, height, Math.min(window.devicePixelRatio, maxDpr));
    camera.aspect = width / height;
    camera.fov = width / height < 0.8 ? 55 : 42;
    camera.updateProjectionMatrix();
  }

  // --- Animation -----------------------------------------------------------

  const timer = new THREE.Timer();
  let elapsed = 0;

  function animateWorld(dt) {
    elapsed += dt * (reducedMotion ? 0.35 : 1);
    const t = elapsed;
    timeUniform.value = t;
    ocean.material.uniforms.uTime.value = t;
    motes.material.uniforms.uTime.value = t;
    film.uniforms.uTime.value = t;
    for (const p of palms) {
      const { crown, phase } = p.userData;
      crown.rotation.z = Math.sin(t * 0.9 + phase) * 0.05;
      crown.rotation.x = Math.cos(t * 0.7 + phase) * 0.03;
    }
    for (const b of bubbles) {
      const { base, phase, r } = b.userData;
      b.position.set(
        base.x + Math.sin(t * 0.21 + phase) * 1.2,
        base.y + Math.sin(t * 0.5 + phase) * 0.6,
        base.z + Math.cos(t * 0.17 + phase) * 1.2,
      );
      b.rotation.y = t * 0.1 + phase;
      const wob = 1 + Math.sin(t * 1.3 + phase) * 0.015;
      b.scale.set(r * wob, r / wob, r * wob);
    }
    boat.position.y = 0.05 + Math.sin(t * 1.1) * 0.06;
    boat.rotation.z = Math.sin(t * 0.9) * 0.03;
    boat.rotation.x = Math.cos(t * 0.8) * 0.02;
    const flame = fire.userData.flame;
    flame.scale.set(1 + Math.sin(t * 13) * 0.08, 1 + Math.sin(t * 9.3) * 0.18, 1 + Math.cos(t * 11) * 0.08);
    for (const c of clouds) {
      const u = c.userData;
      u.angle += u.speed * dt;
      c.position.x = Math.cos(u.angle) * u.radius;
      c.position.z = Math.sin(u.angle) * u.radius;
      c.rotation.y = -u.angle;
    }
    for (const b of birds) {
      const o = b.userData.orbit;
      const a = t * o.speed + o.phase;
      b.position.set(Math.cos(a) * o.r, o.h + Math.sin(t * 0.8 + o.phase) * 0.8, Math.sin(a) * o.r);
      b.rotation.y = -a;
      const flap = Math.sin(t * 7 + o.phase * 3) * 0.55;
      b.userData.left.rotation.z = flap;
      b.userData.right.rotation.z = -flap;
    }
  }

  function draw() {
    camera.updateMatrixWorld();
    renderReflection(camera);
    sky.position.copy(camera.position);
    composer.render();
  }

  function frame(timestamp) {
    timer.update(timestamp);
    const dt = Math.min(timer.getDelta(), 0.1);
    animateWorld(dt);

    if (performance.now() - orbit.lastInput > 2500) {
      orbit.yawGoal *= Math.exp(-dt * 0.6);
      orbit.pitchGoal *= Math.exp(-dt * 0.6);
    }
    const k = 1 - Math.exp(-dt * (reducedMotion ? 10 : 2.6));
    orbit.yaw += (orbit.yawGoal - orbit.yaw) * Math.min(1, k * 2);
    orbit.pitch += (orbit.pitchGoal - orbit.pitch) * Math.min(1, k * 2);
    pointer.sx += (pointer.x - pointer.sx) * k;
    pointer.sy += (pointer.y - pointer.sy) * k;

    computeDesired(progress);
    // Slow "breathing" drift so the shot never feels frozen.
    if (!reducedMotion) {
      desiredPos.x += Math.sin(elapsed * 0.23) * 0.7;
      desiredPos.y += Math.sin(elapsed * 0.31) * 0.35;
    }
    applyOrbit(desiredPos, desiredTarget);
    camPos.lerp(desiredPos, k);
    camTarget.lerp(desiredTarget, k);
    camera.position.copy(camPos);
    camera.lookAt(camTarget);
    frameHero(1 - smooth(0, 0.8, progress));

    // "Dive in": the first scroll plunges the camera through a pastel mist.
    const dive = Math.sin(Math.PI * clamp(progress / 1.1, 0, 1));
    scene.fog.near = lerp(70, 4, dive);
    scene.fog.far = lerp(330, 48, dive);

    const todGoal = smooth(1.4, 5, progress);
    tod += (todGoal - tod) * k;
    if (Math.abs(tod - todShown) > 0.001) {
      applyTimeOfDay(tod);
      todShown = tod;
    }
    draw();
  }

  // Render a still of a named viewpoint and return it as a JPEG data URL.
  function snapshot(name, w = 640, h = 440) {
    const v = VIEWS[name];
    if (!v) return null;
    sizeTargets(w, h, 1);
    camera.clearViewOffset();
    camera.aspect = w / h;
    camera.fov = 42;
    camera.updateProjectionMatrix();
    camera.position.set(...v.pos);
    camera.lookAt(new V3(...v.target));
    scene.fog.near = 70;
    scene.fog.far = 330;
    applyTimeOfDay(v.tod);
    draw();
    const url = canvas.toDataURL('image/jpeg', 0.86);
    todShown = -1;
    resize();
    return url;
  }

  let running = false;
  function start() {
    if (running) return;
    running = true;
    timer.update();
    renderer.setAnimationLoop(frame);
  }

  resize();
  applyTimeOfDay(0);
  animateWorld(0);

  return {
    start,
    resize,
    snapshot,
    renderOnce: frame,
    setProgress(f) {
      progress = clamp(f, 0, frames.length - 1);
    },
    setPointer(x, y) {
      pointer.x = x;
      pointer.y = y;
    },
    drag(dx, dy) {
      orbit.yawGoal = clamp(orbit.yawGoal - dx * 0.006, -Math.PI, Math.PI);
      orbit.pitchGoal = clamp(orbit.pitchGoal + dy * 0.003, -0.35, 0.5);
      orbit.lastInput = performance.now();
    },
    pause() {
      running = false;
      renderer.setAnimationLoop(null);
    },
  };
}
