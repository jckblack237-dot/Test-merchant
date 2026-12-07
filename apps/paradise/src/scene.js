import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// ---------------------------------------------------------------------------
// One hero object carries the brand: the Paradise bungalow on its own sand
// islet, sitting on mirror-calm water. A giant 3D "PARADISE" wordmark is woven
// through it (some letters in front, some behind). As the visitor scrolls,
// the camera orbits the object and slides it into whichever half of the
// screen has no text, while the light moves from soft morning to sunset.
// ---------------------------------------------------------------------------

const V3 = THREE.Vector3;
const lerp = THREE.MathUtils.lerp;
const clamp = THREE.MathUtils.clamp;
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// The camera orbits one hero object: the bungalow on its islet. Each page
// section has a stop that sets the viewing angle, how far away we are, which
// half of the screen the object sits in (side: -1 left, 0 centre, 1 right,
// always the half without text) and the time of day.
const FOCUS = new V3(0, 2.1, 0);
const STOPS = [
  { az: 20, el: 12, dist: 25, side: 0, tod: 0 }, // home
  { az: 55, el: 12, dist: 29, side: -1, tod: 0.1 }, // about (text right)
  { az: 115, el: 17, dist: 32, side: 1, tod: 0.2 }, // rooms (text left)
  { az: 175, el: 11, dist: 29, side: -1, tod: 0.35 }, // amenities (text right)
  { az: 250, el: 46, dist: 37, side: 1, tod: 0.5 }, // gallery (text left)
  { az: 405, el: 8, dist: 29, side: -1, tod: 1 }, // book (text right)
  { az: 460, el: 18, dist: 35, side: 1, tod: 0.85 }, // contact (text left)
];

// Fixed viewpoints used to render preview images for rooms and the gallery.
export const VIEWS = {
  bungalow: { pos: [5, 2.7, 7.8], target: [0.3, 1.9, -1.2], tod: 0.1 },
  garden: { pos: [-9.5, 4.6, 2], target: [0.3, 1.8, -1.2], tod: 0.05 },
  ocean: { pos: [0.3, 2.2, 1.9], target: [0.5, 0.9, 10], tod: 0.3 },
  aerial: { pos: [0.01, 21, 8], target: [0, 0, 0.6], tod: 0.08 },
  jetty: { pos: [0.7, 1.5, 13], target: [0.3, 1.8, -1], tod: 0.85 },
  beach: { pos: [-6.5, 1.3, 5.8], target: [1.5, 1.1, 0.5], tod: 0.25 },
  palm: { pos: [-0.5, 1.1, 7.2], target: [-3.4, 3.6, 1.6], tod: 0.15 },
  firepit: { pos: [0.8, 1.7, 6.2], target: [-1.7, 0.6, 3], tod: 1 },
  sunset: { pos: [9, 1.8, 9], target: [-12, 3, -12], tod: 1 },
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

// The islet: a sand dome with a grassy rise behind the bungalow.
const SAND_R = 5.6;
const GRASS = { x: 0.3, z: -1.2, r: 3.9 };
function sandY(x, z) {
  const s = 1 - (Math.hypot(x, z) / SAND_R) ** 2;
  return s > 0 ? -0.5 + 1.3 * Math.sqrt(s) : -1;
}
function grassY(x, z) {
  const g = 1 - (Math.hypot(x - GRASS.x, z - GRASS.z) / GRASS.r) ** 2;
  return g > 0 ? 0.3 + 0.62 * Math.sqrt(g) : -1;
}
function groundY(x, z) {
  return Math.max(sandY(x, z), grassY(x, z));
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
  float damp(vec2 p) { return smoothstep(4.5, 16.0, length(p)) * 0.8 + 0.2; }
  vec3 swell(vec2 p) {
    return (wave(p, vec2(1.0, 0.3), 0.24, 0.8, 0.1)
          + wave(p, vec2(-0.4, 1.0), 0.41, 1.2, 0.05)
          + wave(p, vec2(0.7, -0.7), 0.9, 1.8, 0.018)) * damp(p);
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

        float lagoon = 1.0 - smoothstep(5.2, 17.0, d);
        vec3 base = mix(uDeep, uShallow, lagoon) * (max(dot(n, L), 0.0) * 0.35 + 0.65);

        vec2 ruv = vRefl.xy / vRefl.w + n.xz * 0.12;
        vec3 refl = texture2D(uReflect, ruv).rgb;
        float fres = pow(1.0 - max(dot(n, V), 0.0), 3.0);
        float mirror = clamp(mix(0.25, 0.82, smoothstep(5.0, 20.0, d)) + fres * 0.25, 0.0, 0.94);
        vec3 col = mix(base, refl, mirror);

        vec3 H = normalize(L + V);
        col += uSunColor * pow(max(dot(n, H), 0.0), 220.0) * 2.2;

        float ring = sin(d * 3.4 - uTime * 1.2) * 0.5 + 0.5;
        float foam = smoothstep(0.7, 1.0, ring) * (1.0 - smoothstep(5.3, 6.4, d)) * smoothstep(4.85, 5.2, d);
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

// --- Islet ----------------------------------------------------------------

function makeIslet() {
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
  const sand = new THREE.Mesh(bump(new THREE.SphereGeometry(1, 80, 32), 0.02, 1), mat('#f6e2c2', { flatShading: false }));
  sand.scale.set(SAND_R, 1.3, SAND_R);
  sand.position.y = -0.5;
  const grass = new THREE.Mesh(bump(new THREE.SphereGeometry(1, 56, 20), 0.04, 4), mat('#7fba5e', { flatShading: false }));
  grass.scale.set(GRASS.r, 0.62, GRASS.r);
  grass.position.set(GRASS.x, 0.3, GRASS.z);
  const wet = new THREE.Mesh(new THREE.RingGeometry(4.9, 6.3, 96), mat('#e4caa0', { flatShading: false }));
  wet.rotation.x = -Math.PI / 2;
  wet.position.y = 0.02;
  g.add(sand, grass, wet);
  return shadowed(g, false, true);
}

function makeJetty(glow) {
  const g = new THREE.Group();
  const plank = mat('#a8774d');
  const post = mat('#6e4a30');
  const x = 0.4, z0 = 4.4, z1 = 10.2;
  for (let z = z0; z < z1; z += 0.42) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.1, 0.36), plank);
    p.position.set(x + Math.sin(z * 7) * 0.03, 0.62, z);
    g.add(p);
  }
  for (let z = z0 + 0.8; z <= z1; z += 2) {
    for (const s of [-1, 1]) {
      const pp = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.2, 6), post);
      pp.position.set(x + s * 0.72, -0.4, z);
      g.add(pp);
    }
  }
  const lampPost = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.6, 6), post);
  lampPost.position.set(x + 0.62, 1.4, z1 - 0.2);
  const lamp = new THREE.Mesh(new THREE.OctahedronGeometry(0.14), glow);
  lamp.position.set(x + 0.62, 2.25, z1 - 0.2);
  g.add(lampPost, lamp);
  return shadowed(g);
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
    const rad = Math.sqrt(r()) * (GRASS.r - 0.2);
    const x = GRASS.x + Math.cos(a) * rad;
    const z = GRASS.z + Math.sin(a) * rad;
    const gy = grassY(x, z);
    if (gy < groundY(x, z) - 0.01) continue;
    if (avoid.some(([ax, az, ar]) => Math.hypot(x - ax, z - az) < ar)) continue;
    pos.set(x, gy - 0.05, z);
    q.setFromAxisAngle(up, r() * Math.PI);
    const h = 0.22 + r() * 0.36;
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

  // Steps down from the porch
  const deckFront = 0.3 + (d + 1.6) / 2;
  for (let i = 0; i < 2; i++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.14, 0.4), deckMat);
    step.position.set(0, lift * (0.62 - i * 0.38), deckFront + 0.2 + i * 0.38);
    g.add(step);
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

// --- Wordmark ----------------------------------------------------------------
//
// The headline is built from 3D letters in the same scene as the object, so
// real depth decides what overlaps: some letters sit in front of the bungalow
// and palms, others behind them. Positive depth = toward the camera.
const LETTER_DEPTHS = [1.6, -1.2, -4.2, 4.4, 5.4, -4.6, -1.4, 1.8];

async function buildLetters(text, ink) {
  try {
    await document.fonts.load('700 200px Fraunces');
  } catch {
    /* fall back to whatever serif is available */
  }
  const fontPx = 220;
  const font = `700 ${fontPx}px Fraunces, Georgia, serif`;
  const measure = document.createElement('canvas').getContext('2d');
  measure.font = font;
  const pad = Math.round(fontPx * 0.12);
  return [...text].map((ch, i) => {
    const adv = measure.measureText(ch).width;
    const c = document.createElement('canvas');
    c.width = Math.ceil(adv + pad * 2);
    c.height = Math.ceil(fontPx * 1.3);
    const ctx = c.getContext('2d');
    ctx.font = font;
    ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'round';
    // A thin cream outline keeps dark letters legible over the wooden walls.
    // (kept below the bloom threshold so the word doesn't glow).
    ctx.lineWidth = fontPx * 0.026;
    ctx.strokeStyle = 'rgb(226, 214, 200)';
    ctx.strokeText(ch, pad, fontPx);
    ctx.fillStyle = ink;
    ctx.fillText(ch, pad, fontPx);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const material = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      alphaTest: 0.35,
      depthWrite: true,
      fog: false,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(c.width / fontPx, c.height / fontPx), material);
    mesh.renderOrder = 2;
    return { mesh, adv: adv / fontPx, depth: LETTER_DEPTHS[i % LETTER_DEPTHS.length] };
  });
}

// --- Glass bubbles: small satellites drifting around the object -------------

const BUBBLES = [
  // angle (deg), radius, height, size
  [150, 7.2, 4.4, 0.95],
  [20, 7.6, 2.8, 0.7],
  [235, 7.4, 6.4, 1.1],
  [300, 8.2, 5.4, 0.8],
  [80, 8.6, 1.6, 0.5],
  [195, 8.8, 1.9, 0.6],
];

// ---------------------------------------------------------------------------

export function createWorld(canvas, { reducedMotion = false, wordmark = 'PARADISE' } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  if (!renderer.getContext()) throw new Error('WebGL unavailable');
  const small = Math.min(window.innerWidth, window.innerHeight) < 700;
  const maxDpr = small ? 1.5 : 1.75;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog('#fde3d6', 60, 280);
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 1200);

  const hemi = new THREE.HemisphereLight('#e9e6ff', '#f5d6bd', 1.1);
  const sun = new THREE.DirectionalLight('#fff0dc', 2.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 120 });
  sun.shadow.radius = 5;
  sun.shadow.blurSamples = 12;
  sun.shadow.bias = -0.0004;
  const fireLight = new THREE.PointLight('#ff8a3d', 0, 9, 1.6);
  scene.add(hemi, sun, sun.target, fireLight);

  const glow = new THREE.MeshStandardMaterial({ color: '#2c4b55', emissive: '#ffb45c', emissiveIntensity: 0, roughness: 0.4, flatShading: true });
  const flameMat = new THREE.MeshStandardMaterial({ color: '#ff9a3d', emissive: '#ff7a1a', emissiveIntensity: 0.8, flatShading: true });

  // Planar reflection for the mirror water.
  const reflectRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  const textureMatrix = new THREE.Matrix4();
  const mirrorCam = new THREE.PerspectiveCamera();
  const clipBelowWater = new THREE.Plane(new V3(0, 1, 0), 0.05);

  const sky = makeSky();
  const ocean = makeOcean(reflectRT.texture, textureMatrix);
  scene.add(sky, ocean, makeIslet());

  // --- The hero object: bungalow, palms, jetty and a few beach props ---------
  const place = (obj, x, z, rotY = 0, yOff = 0) => {
    obj.position.set(x, groundY(x, z) + yOff, z);
    obj.rotation.y = rotY;
    scene.add(obj);
    return obj;
  };
  place(makeHut({ w: 3.8, d: 3.2, h: 2.2, roofH: 2.5, over: 1, wall: '#c98b5a', glow }), GRASS.x, GRASS.z, 0, -0.05);

  const palms = [];
  [
    [-3.4, 1.4, 6.4, 2.4, 11],
    [3.5, -2.4, 5.2, 1.3, 23],
    [-2.5, -3.3, 4, 0.9, 37],
  ].forEach(([x, z, h, lean, seed]) => {
    palms.push(place(makePalm(h, lean, seed), x, z, -Math.atan2(z, x), -0.08));
  });

  scene.add(makeJetty(glow));
  place(makeLounger('#2ec4c4'), 2.7, 2.7, 0.5);
  place(makeLounger('#ff7a59'), 3.7, 1.9, 0.75);
  place(makeUmbrella('#ff7a59'), 3.5, 2.9);
  const fire = place(makeFirepit(flameMat), -1.7, 3, 0);
  fire.scale.setScalar(0.75);
  fireLight.position.set(-1.7, groundY(-1.7, 3) + 1, 3);

  const rockMat = mat('#a49c95', { flatShading: false });
  const rr = rng(7);
  for (let i = 0; i < 7; i++) {
    const a = rr() * Math.PI * 2;
    if (Math.abs(a - Math.PI / 2) < 0.35) continue; // keep the jetty clear
    const rad = 5 + rr() * 1.2;
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22 + rr() * 0.4, 1), rockMat);
    rock.position.set(Math.cos(a) * rad, -0.02, Math.sin(a) * rad);
    rock.rotation.set(rr() * 3, rr() * 3, 0);
    rock.scale.y = 0.7;
    scene.add(shadowed(rock));
  }

  const timeUniform = { value: 0 };
  scene.add(
    makeGrass(small ? 2600 : 5200, timeUniform, [
      [GRASS.x, GRASS.z, 2.9],
      [-3.4, 1.4, 0.5],
      [3.5, -2.4, 0.5],
      [-2.5, -3.3, 0.5],
    ]),
  );

  // --- Quiet backdrop ------------------------------------------------------
  const cloudMat = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.45, roughness: 1, fog: false });
  const clouds = [];
  const cr = rng(42);
  for (let i = 0; i < 7; i++) {
    const c = makeCloud(cr, cloudMat);
    c.userData = { angle: cr() * Math.PI * 2, radius: 120 + cr() * 120, speed: 0.003 + cr() * 0.004 };
    c.position.y = 40 + cr() * 20;
    clouds.push(c);
    scene.add(c);
  }

  const birdMat = new THREE.MeshBasicMaterial({ color: '#4a4660', side: THREE.DoubleSide });
  const birds = [];
  for (let i = 0; i < 3; i++) {
    const b = makeBird(birdMat);
    b.userData.orbit = { r: 11 + i * 2.5, h: 9 + i * 1.6, speed: 0.14 + i * 0.03, phase: i * 2.1 };
    b.scale.setScalar(0.45);
    birds.push(b);
    scene.add(b);
  }

  const motes = makeMotes(small ? 160 : 320);
  motes.scale.set(0.45, 0.6, 0.45);
  scene.add(motes);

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
  const bubbles = BUBBLES.slice(0, small ? 4 : BUBBLES.length).map(([deg, rad, y, r], i) => {
    const m = new THREE.Mesh(bubbleGeo, bubbleMat);
    m.scale.setScalar(r);
    m.userData = { angle: THREE.MathUtils.degToRad(deg), rad, y, r, phase: i * 1.7 };
    scene.add(m);
    return m;
  });

  // --- Wordmark ------------------------------------------------------------
  const word = new THREE.Group();
  scene.add(word);
  let letters = [];
  let wordOpacity = 0; // fades in once the font is ready
  const ink = '#16323c';
  buildLetters(wordmark, ink).then((ls) => {
    letters = ls;
    for (const l of letters) word.add(l.mesh);
  });

  // --- Environment map from the sky, plus bright "studio" lights for glass ---
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const envSky = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), skyMaterial);
  const envSea = new THREE.Mesh(new THREE.CircleGeometry(400, 32), new THREE.MeshBasicMaterial({ color: '#5a7fc8' }));
  envSea.rotation.x = -Math.PI / 2;
  envSea.position.y = -12;
  const envSunMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const envSun = new THREE.Mesh(new THREE.SphereGeometry(30, 16, 8), envSunMat);
  const envPanel = new THREE.Mesh(new THREE.PlaneGeometry(160, 60), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 4.8, 4.6), side: THREE.DoubleSide }));
  envPanel.position.set(-180, 160, 120);
  envPanel.lookAt(0, 0, 0);
  envScene.add(envSky, envSea, envSun, envPanel);
  let envRT = null;
  let envTod = -1;
  scene.environmentIntensity = 0.3;

  // --- Post-processing -----------------------------------------------------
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
    sun.position.copy(sunDir).multiplyScalar(50);

    const ou = ocean.material.uniforms;
    mix('deep', ou.uDeep.value);
    mix('shallow', ou.uShallow.value);
    ou.uSunColor.value.copy(sun.color);
    ou.uSunDir.value.copy(sunDir);

    const g = smooth(0.45, 0.95, t);
    glow.emissiveIntensity = g * 2.6;
    glow.color.set(g > 0.5 ? '#3a2a1a' : '#2c4b55');
    flameMat.emissiveIntensity = 0.8 + g * 2.6;
    fireLight.intensity = g * 14;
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
    mirrorCam.fov = Math.min(cam.fov + 24, 120);
    mirrorCam.aspect = cam.aspect;
    mirrorCam.near = cam.near;
    mirrorCam.far = cam.far;
    mirrorCam.updateProjectionMatrix();
    mirrorCam.updateMatrixWorld();
    textureMatrix.copy(bias).multiply(mirrorCam.projectionMatrix).multiply(mirrorCam.matrixWorldInverse);

    const wordVisible = word.visible;
    ocean.visible = false;
    word.visible = false;
    sky.position.copy(mirrorCam.position);
    renderer.clippingPlanes = [clipBelowWater];
    renderer.setRenderTarget(reflectRT);
    renderer.clear();
    renderer.render(scene, mirrorCam);
    renderer.setRenderTarget(null);
    renderer.clippingPlanes = [];
    ocean.visible = true;
    word.visible = wordVisible;
    sky.position.copy(cam.position);
  }

  // --- Camera rig ----------------------------------------------------------
  let progress = 0;
  let heroScrub = 0;
  let width = 1, height = 1;
  const rig = { ...STOPS[0], fly: 0 };
  const goal = { ...STOPS[0], fly: 0 };
  const orbit = { yaw: 0, pitch: 0, yawGoal: 0, pitchGoal: 0, lastInput: -1e9 };
  const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
  const DEG = Math.PI / 180;

  function stopAt(f) {
    const i = clamp(Math.floor(f), 0, STOPS.length - 1);
    const j = Math.min(i + 1, STOPS.length - 1);
    const t = smooth(0, 1, f - i);
    for (const k of ['az', 'el', 'dist', 'side', 'tod']) goal[k] = lerp(STOPS[i][k], STOPS[j][k], t);
  }

  const portrait = () => width / height < 0.9;

  function placeCamera(az, el, dist) {
    const a = az * DEG, e = el * DEG;
    camera.position.set(
      FOCUS.x + dist * Math.sin(a) * Math.cos(e),
      FOCUS.y + dist * Math.sin(e),
      FOCUS.z + dist * Math.cos(a) * Math.cos(e),
    );
    camera.lookAt(FOCUS);
  }

  // Slide the object into its half of the screen (or lift it above the
  // bottom text on tall phones) by offsetting the projection.
  function frameObject(side, heroAmount) {
    let ox = 0, oy = 0;
    if (portrait()) oy = 0.05 * height * heroAmount;
    else ox = -side * 0.24 * width;
    if (Math.abs(ox) + Math.abs(oy) < 0.5) camera.clearViewOffset();
    else camera.setViewOffset(width, height, ox, oy, width, height);
  }

  // Lay the letters out across the screen, facing the camera, then scatter
  // them as the visitor scrolls away from the hero.
  // fly (0..1) is the pinned-hero scroll: letters part from the middle out and
  // stream toward — then past — the camera as it pushes in.
  function layoutWord(baseDist, fly) {
    const fade = 1 - smooth(0.04, 0.45, progress);
    const opacity = fade * wordOpacity;
    word.visible = opacity > 0.01 && letters.length > 0;
    if (!word.visible) return;
    const D = baseDist;
    const camD = camera.position.distanceTo(FOCUS);
    const visibleW = 2 * D * Math.tan((camera.fov * DEG) / 2) * camera.aspect;
    const total = letters.reduce((s, l) => s + l.adv, 0) * 1.04;
    const S = (visibleW * (portrait() ? 0.94 : 0.9)) / total;
    word.position.copy(FOCUS).add(new V3(0, portrait() ? 0.2 : 0.35, 0));
    word.quaternion.copy(camera.quaternion);
    const spread = 1 - fade;
    let cursor = -total / 2;
    const mid = (letters.length - 1) / 2;
    letters.forEach((l, i) => {
      const k = (D - l.depth) / D; // keep every letter the same size on screen
      const cx = cursor + (l.adv * 1.04) / 2;
      cursor += l.adv * 1.04;
      const dirn = i < letters.length / 2 ? -1 : 1;
      // Middle letters go first, the outer ones follow.
      const delay = (Math.abs(i - mid) / mid) * 0.3;
      const f = smooth(delay, delay + 0.65, fly);
      const pass = f * f * (camD + 6); // ease-in toward and beyond the camera
      const part = 1 + f * 0.9;
      l.mesh.position.set(
        (cx * S * part + dirn * spread * S * 1.6) * k,
        ((i % 2 ? 1 : -1) * spread * S * 0.9 + (i % 2 ? 1 : -1) * f * S * 0.35) * k,
        l.depth + pass,
      );
      l.mesh.scale.setScalar(S * k);
      l.mesh.rotation.z = (i - mid) * 0.06 * spread + (i - mid) * 0.05 * f;
      l.mesh.rotation.y = dirn * f * 0.5;
      l.mesh.material.opacity = opacity * (1 - smooth(0.82, 1, f));
    });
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
    camera.fov = width / height < 0.8 ? 52 : 40;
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
      const u = b.userData;
      const a = u.angle + t * 0.05;
      b.position.set(Math.cos(a) * u.rad, u.y + Math.sin(t * 0.5 + u.phase) * 0.4, Math.sin(a) * u.rad);
      const wob = 1 + Math.sin(t * 1.3 + u.phase) * 0.015;
      b.scale.set(u.r * wob, u.r / wob, u.r * wob);
    }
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
      b.position.set(Math.cos(a) * o.r, o.h + Math.sin(t * 0.8 + o.phase) * 0.5, Math.sin(a) * o.r);
      b.rotation.y = -a;
      const flap = Math.sin(t * 7 + o.phase * 3) * 0.55;
      b.userData.left.rotation.z = flap;
      b.userData.right.rotation.z = -flap;
    }
    if (letters.length) wordOpacity = Math.min(1, wordOpacity + dt * 1.5);
  }

  let todShown = -1;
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
    const k = 1 - Math.exp(-dt * (reducedMotion ? 10 : 2.4));
    orbit.yaw += (orbit.yawGoal - orbit.yaw) * Math.min(1, k * 2);
    orbit.pitch += (orbit.pitchGoal - orbit.pitch) * Math.min(1, k * 2);
    pointer.sx += (pointer.x - pointer.sx) * k;
    pointer.sy += (pointer.y - pointer.sy) * k;

    stopAt(progress);
    goal.fly = heroScrub;
    for (const key of ['az', 'el', 'dist', 'side', 'tod']) rig[key] += (goal[key] - rig[key]) * k;
    rig.fly += (goal.fly - rig.fly) * Math.min(1, k * 1.6);

    const drift = reducedMotion ? 0 : Math.sin(elapsed * 0.11) * 5;
    const aspect = width / height;
    const tall = aspect < 1 ? lerp(progress < 0.5 ? 1.2 : 1.55, 1, clamp((aspect - 0.45) / 0.55, 0, 1)) : 1;
    // Pinned-hero fly-in: swing round and push toward the porch while the
    // letters stream past. It hands over to the section stops as they begin.
    const fly = rig.fly * (1 - smooth(0, 1, progress));
    const push = smooth(0, 1, fly);
    const az = rig.az + orbit.yaw + pointer.sx * 9 + drift + push * 38;
    const el = clamp(lerp(rig.el, 5, push) + orbit.pitch - pointer.sy * 4, 3, 75);
    const dist = rig.dist * tall * lerp(1, 0.5, push);
    placeCamera(az, el, dist);
    frameObject(rig.side, 1 - smooth(0, 0.8, progress));
    layoutWord(STOPS[0].dist * tall, rig.fly);

    if (Math.abs(rig.tod - todShown) > 0.001) {
      applyTimeOfDay(rig.tod);
      todShown = rig.tod;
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
    word.visible = false;
    bubbles.forEach((b) => (b.visible = false));
    applyTimeOfDay(v.tod);
    draw();
    const url = canvas.toDataURL('image/jpeg', 0.86);
    bubbles.forEach((b) => (b.visible = true));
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
      progress = clamp(f, 0, STOPS.length - 1);
    },
    setHeroScrub(v) {
      heroScrub = clamp(v, 0, 1);
    },
    setPointer(x, y) {
      pointer.x = x;
      pointer.y = y;
    },
    drag(dx, dy) {
      orbit.yawGoal = clamp(orbit.yawGoal - dx * 0.3, -180, 180);
      orbit.pitchGoal = clamp(orbit.pitchGoal + dy * 0.12, -10, 30);
      orbit.lastInput = performance.now();
    },
    pause() {
      running = false;
      renderer.setAnimationLoop(null);
    },
  };
}
