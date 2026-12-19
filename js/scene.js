/* =========================================================
   WebGL scene: a black hole.
   Event horizon, Doppler-beamed accretion disk, lensed far-side arc
   and photon ring, infalling matter, gravitational lensing of the
   starfield and grid, and spacetime that sinks into a gravity well.
   The camera and the hole's temperature follow scroll.
   ========================================================= */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Pass } from 'three/addons/postprocessing/Pass.js';

const canvas = document.getElementById('scene');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const isMobile = matchMedia('(max-width: 820px)').matches || (navigator.maxTouchPoints > 1 && innerWidth < 1100);

function signalReady() {
  window.__sceneReady = true;
  window.dispatchEvent(new Event('scene-ready'));
}
function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch (e) { return false; }
}

/* Draws a second scene on top of what the composer has so far (after lensing). */
class OverlayPass extends Pass {
  constructor(scene, camera) { super(); this.scene = scene; this.camera = camera; this.needsSwap = false; }
  render(renderer, writeBuffer, readBuffer) {
    const ac = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(this.renderToScreen ? null : readBuffer);
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
    renderer.autoClear = ac;
  }
}

/* Shared GLSL: value noise + fbm */
const NOISE = /* glsl */`
  float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p){
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p){
    float v = 0.0, a = 0.5;
    for (int i = 0; i < OCT; i++) { v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
    return v;
  }
`;

function init() {
  /* ---------- Renderer, scenes, camera ---------- */
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !isMobile, powerPreference: 'high-performance' });
  // The canvas's size comes from CSS (100lvh, the full screen with the address bar hidden), so it does not
  // change when a phone's address bar slides in and out while scrolling. Only a real resize changes it.
  let VW = canvas.clientWidth || innerWidth, VH = canvas.clientHeight || innerHeight;

  // Resolution adapts to each screen: up to 2.5x on phones (2x on phones with 4 GB of memory or less;
  // with the glow on top, more is not visible on a phone but costs smoothness) and up to 2x on desktops,
  // never more than 4K (3840 x 2160 pixels) in total. If a device can't keep its frame rate,
  // `quality` steps it down on its own (see tick()).
  const MAX_PIXELS = 3840 * 2160;
  const lowMemory = (navigator.deviceMemory || 8) <= 4;
  let quality = 1;
  function pickDPR() {
    const cap = Math.min(window.devicePixelRatio || 1, isMobile ? (lowMemory ? 2 : 2.5) : 2);
    const budget = Math.sqrt(MAX_PIXELS / (VW * VH));
    return Math.max(1, Math.min(cap, budget) * quality);
  }
  let DPR = pickDPR();
  renderer.setPixelRatio(DPR);
  renderer.setSize(VW, VH, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;

  const scene = new THREE.Scene();          // background: stars, grid, streaks (gets lensed)
  scene.background = new THREE.Color('#030308');
  const holeScene = new THREE.Scene();      // the black hole itself, drawn on top

  const camera = new THREE.PerspectiveCamera(isMobile ? 68 : 56, VW / VH, 0.1, 400);
  camera.position.set(0, 0, 13);

  const SPIN = 0.035;  // disk rotation speed: very slow and heavy
  const defines = { OCT: isMobile ? 3 : 5, SPIN: SPIN.toFixed(3) };
  const uniforms = {
    uTime: { value: 0 },
    uMix: { value: 0 },          // 0 = cool (white/cyan/violet), 1 = hot (gold/orange/red)
    uScroll: { value: 0 },
    uVel: { value: 0 },
    uPixel: { value: DPR },
    uGain: { value: 0.7 },
    uFace: { value: 0 },        // 0 = disk seen nearly edge-on, 1 = seen from above
    uBH: { value: new THREE.Vector3() },
    uCoolHot: { value: new THREE.Color('#eafcff') },
    uCoolMid: { value: new THREE.Color('#00e5ff') },
    uCoolOut: { value: new THREE.Color('#3b2bff') },
    uWarmHot: { value: new THREE.Color('#fff1d6') },
    uWarmMid: { value: new THREE.Color('#ff9a2e') },
    uWarmOut: { value: new THREE.Color('#ff2e63') },
  };
  const PALETTE = /* glsl */`
    uniform vec3 uCoolHot, uCoolMid, uCoolOut, uWarmHot, uWarmMid, uWarmOut; uniform float uMix;
    vec3 palHot(){ return mix(uCoolHot, uWarmHot, uMix); }
    vec3 palMid(){ return mix(uCoolMid, uWarmMid, uMix); }
    vec3 palOut(){ return mix(uCoolOut, uWarmOut, uMix); }
  `;

  /* ---------- Black hole ---------- */
  const R_IN = 1.9;      // inner edge of the disk (horizon radius = 1)
  const R_OUT = 6.4;

  const bh = new THREE.Group();            // moved and scaled by the scroll keyframes
  holeScene.add(bh);
  const tilt = new THREE.Group();          // disk tilt, so we look slightly down onto it
  tilt.rotation.set(0.3, 0, -0.12);
  bh.add(tilt);

  // Event horizon
  bh.add(new THREE.Mesh(new THREE.SphereGeometry(1, 64, 48), new THREE.MeshBasicMaterial({ color: 0x000000 })));

  // Accretion disk
  const disk = new THREE.Mesh(
    new THREE.RingGeometry(R_IN, R_OUT, isMobile ? 160 : 320, 12),
    new THREE.ShaderMaterial({
      defines,
      uniforms: { ...uniforms, uIn: { value: R_IN }, uOut: { value: R_OUT } },
      vertexShader: /* glsl */`
        varying vec2 vLocal; varying vec3 vWorld; varying vec3 vTan;
        void main(){
          vLocal = position.xy;
          vec4 w = modelMatrix * vec4(position, 1.0);
          vWorld = w.xyz;
          vec2 t2 = normalize(vec2(-position.y, position.x));
          vTan = normalize((modelMatrix * vec4(t2, 0.0, 0.0)).xyz);
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */`
        uniform float uTime; uniform float uVel; uniform float uIn; uniform float uOut; uniform float uGain;
        varying vec2 vLocal; varying vec3 vWorld; varying vec3 vTan;
        ${PALETTE}
        ${NOISE}
        void main(){
          float r = length(vLocal);
          float phi = atan(vLocal.y, vLocal.x);
          float omega = SPIN * pow(r / uIn, -1.5);              // Keplerian: inner orbits faster
          float a = phi - uTime * omega * (1.0 + uVel * 0.25);
          vec2 p = vec2(cos(a), sin(a)) * r;
          float n1 = fbm(p * 1.1);
          float n2 = fbm(p * 3.2 + n1 * 2.0);
          float n = n1 * 0.55 + n2 * 0.45;
          float lanes = 0.5 + 0.5 * sin(r * 15.0 + n * 8.0);
          float dens = n * (0.45 + 0.75 * lanes);

          float t = clamp((r - uIn) / (uOut - uIn), 0.0, 1.0);
          float heat = pow(1.0 - t, 2.0);
          vec3 col = mix(palOut(), palMid(), smoothstep(0.0, 0.55, heat));
          col = mix(col, palHot(), smoothstep(0.55, 1.0, heat));

          // relativistic beaming: the side moving toward the camera is brighter
          vec3 toCam = normalize(cameraPosition - vWorld);
          float dop = 1.0 + 0.6 * dot(vTan, toCam);
          float beam = pow(max(dop, 0.05), 2.2);

          float inner = smoothstep(uIn, uIn + 0.22, r);
          float outer = 1.0 - smoothstep(uOut * 0.45, uOut, r);
          float I = (0.12 + heat * 1.6) * dens * inner * outer * beam;
          gl_FragColor = vec4(col * I * uGain, 1.0);
        }`,
      transparent: true, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false,
    })
  );
  disk.rotation.x = -Math.PI / 2;
  tilt.add(disk);

  // Infalling matter: particles spiralling in (positions computed on the GPU)
  const FALL = isMobile ? 600 : 1800;
  const fSeed = new Float32Array(FALL * 4);
  for (let i = 0; i < FALL * 4; i++) fSeed[i] = Math.random();
  const fGeo = new THREE.BufferGeometry();
  fGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(FALL * 3), 3));
  fGeo.setAttribute('aSeed', new THREE.BufferAttribute(fSeed, 4));
  const infall = new THREE.Points(fGeo, new THREE.ShaderMaterial({
    defines,
    uniforms: { ...uniforms, uIn: { value: R_IN }, uOut: { value: R_OUT } },
    vertexShader: /* glsl */`
      uniform float uTime; uniform float uIn; uniform float uOut; uniform float uPixel; uniform float uVel;
      attribute vec4 aSeed; varying float vHeat; varying float vA;
      void main(){
        float life = fract(uTime * (0.0012 + aSeed.y * 0.0025) * (1.0 + uVel * 0.3) + aSeed.x);
        float r = mix(uOut * 1.05, 1.05, pow(life, 1.7));
        float ang = aSeed.z * 6.2831 + uTime * SPIN * pow(r / uIn, -1.5) + life * 10.0;
        float h = (aSeed.w - 0.5) * 0.06 * r;
        vec3 p = vec3(cos(ang) * r, h, -sin(ang) * r);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        vHeat = 1.0 - (r - 1.0) / (uOut - 1.0);
        vA = smoothstep(0.0, 0.08, life) * (1.0 - smoothstep(0.93, 1.0, life));
        gl_PointSize = min((0.8 + vHeat * 2.2) * uPixel * (14.0 / max(-mv.z, 0.1)), 9.0 * uPixel);
      }`,
    fragmentShader: /* glsl */`
      varying float vHeat; varying float vA;
      ${PALETTE}
      void main(){
        float d = length(gl_PointCoord - 0.5);
        float a = (1.0 - smoothstep(0.0, 0.5, d)) * vA;
        vec3 col = mix(palMid(), palHot(), vHeat);
        gl_FragColor = vec4(col * a * (0.5 + vHeat * 1.4), 1.0);
      }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  tilt.add(infall);

  // Lensed far side of the disk + photon ring: a camera-facing sheet around the horizon
  const halo = new THREE.Mesh(
    new THREE.PlaneGeometry(9, 9, 1, 1),
    new THREE.ShaderMaterial({
      defines,
      uniforms: { ...uniforms },
      vertexShader: `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */`
        uniform float uTime; uniform float uGain; uniform float uFace; varying vec2 vP;
        ${PALETTE}
        ${NOISE}
        void main(){
          float r = length(vP);
          float s = vP.y / max(r, 1e-3);
          float side = vP.x / max(r, 1e-3);
          float ang = atan(vP.y, vP.x);
          float a = ang + uTime * 0.02;
          vec2 q = vec2(cos(a), sin(a)) * r * 2.2;
          float n = 0.45 + 0.75 * fbm(q + vec2(uTime * 0.0025, 0.0));
          float beam = 1.0 - 0.5 * side;                         // matches the disk's bright side

          float photon = exp(-pow((r - 1.03) / 0.016, 2.0));
          float arcTop = exp(-pow((r - 1.42) / 0.26, 2.0)) * smoothstep(-0.35, 0.85, s);
          float arcBot = exp(-pow((r - 1.16) / 0.09, 2.0)) * smoothstep(0.1, 0.9, -s) * 0.75;
          float glow = exp(-max(r - 1.0, 0.0) * 2.2) * 0.07;

          vec3 col = palHot() * photon * 0.9 * (0.75 + 0.25 * beam)
                   + mix(palMid(), palHot(), 0.55) * (arcTop + arcBot) * n * 1.05 * beam * (1.0 - uFace)
                   + palMid() * glow;
          float mask = smoothstep(0.985, 1.01, r) * (1.0 - smoothstep(3.6, 4.5, r));
          gl_FragColor = vec4(col * mask * uGain, 1.0);
        }`,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    })
  );
  holeScene.add(halo);

  /* ---------- Starfield tunnel ---------- */
  const COUNT = isMobile ? 1100 : 4500;
  const LEN = 160;
  const tPos = new Float32Array(COUNT * 3);
  const tSeed = new Float32Array(COUNT);
  for (let i = 0; i < COUNT; i++) {
    const ang = Math.random() * Math.PI * 2;
    const rad = 9 + Math.pow(Math.random(), 0.6) * 40;
    tPos[i * 3] = Math.cos(ang) * rad;
    tPos[i * 3 + 1] = Math.sin(ang) * rad * 0.75;
    tPos[i * 3 + 2] = Math.random() * LEN;
    tSeed[i] = Math.random();
  }
  const tGeo = new THREE.BufferGeometry();
  tGeo.setAttribute('position', new THREE.BufferAttribute(tPos, 3));
  tGeo.setAttribute('aSeed', new THREE.BufferAttribute(tSeed, 1));
  scene.add(new THREE.Points(tGeo, new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uLen: { value: LEN } },
    vertexShader: /* glsl */`
      uniform float uTime; uniform float uScroll; uniform float uLen; uniform float uVel; uniform float uPixel;
      attribute float aSeed; varying float vSeed; varying float vFade;
      void main(){
        vec3 p = position;
        p.z = mod(p.z + uTime * (0.1 + aSeed * 0.2) + uScroll * 0.05, uLen) - uLen + 16.0;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float tw = 0.55 + 0.45 * sin(uTime * 3.0 + aSeed * 40.0);
        gl_PointSize = min((1.0 + aSeed * 2.2) * tw * uPixel * (70.0 / max(-mv.z, 0.1)) * (1.0 + uVel * 1.4), 18.0 * uPixel);
        vSeed = aSeed;
        vFade = smoothstep(-uLen + 16.0, -uLen + 50.0, p.z) * (1.0 - smoothstep(6.0, 16.0, p.z));
      }`,
    fragmentShader: /* glsl */`
      varying float vSeed; varying float vFade;
      ${PALETTE}
      void main(){
        float d = length(gl_PointCoord - 0.5);
        float a = 1.0 - smoothstep(0.0, 0.5, d);
        vec3 col = mix(vec3(0.85, 0.92, 1.0), palMid(), step(0.8, vSeed) * 0.8);
        gl_FragColor = vec4(col * a * vFade * ${isMobile ? '0.6' : '0.85'}, 1.0);
      }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  })));

  /* ---------- Warp streaks that stretch with scroll speed ---------- */
  const S = isMobile ? 50 : 140;
  const sPos = new Float32Array(S * 6);
  const streaks = [];
  for (let i = 0; i < S; i++) {
    const ang = Math.random() * Math.PI * 2;
    const rad = 7 + Math.random() * 20;
    streaks.push({ x: Math.cos(ang) * rad, y: Math.sin(ang) * rad * 0.75, z: -Math.random() * 130, s: 0.6 + Math.random() });
  }
  const streakGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(sPos, 3));
  const streakMat = new THREE.LineBasicMaterial({ color: 0x9fefff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  scene.add(new THREE.LineSegments(streakGeo, streakMat));

  /* ---------- Spacetime grid bending into a gravity well ---------- */
  const grid = new THREE.Mesh(
    new THREE.PlaneGeometry(300, 300, isMobile ? 110 : 180, isMobile ? 110 : 180),
    new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uWell: { value: 6.5 } },
      vertexShader: /* glsl */`
        uniform vec3 uBH; uniform float uWell;
        varying vec2 vXZ; varying float vDip; varying float vDist;
        void main(){
          vec4 w = modelMatrix * vec4(position, 1.0);
          float d = distance(w.xz, uBH.xz);
          float dip = uWell / (1.0 + d * d * 0.05);
          w.y -= dip;
          vXZ = w.xz; vDip = dip; vDist = length(w.xz - cameraPosition.xz);
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */`
        varying vec2 vXZ; varying float vDip; varying float vDist;
        ${PALETTE}
        // anti-aliased: widen to at least one pixel (and dim to match), then fade out where lines get
        // denser than the pixels, which is what showed up as crawling dots near the horizon
        float line(float x, float w){
          float d = 0.5 - abs(fract(x) - 0.5);
          float fw = fwidth(x);
          float a = (1.0 - smoothstep(0.0, w + fw, d)) * (w / (w + fw));
          return a * (1.0 - smoothstep(0.2, 0.45, fw));
        }
        void main(){
          vec2 g = vXZ / 2.4;
          float l = max(line(g.x, 0.04), line(g.y, 0.04));
          float fade = exp(-vDist * 0.022);
          float well = 0.35 + vDip * 0.28;
          vec3 base = mix(uCoolMid, palMid(), 0.35);
          vec3 col = mix(base, palHot(), clamp(vDip * 0.1, 0.0, 0.55));
          gl_FragColor = vec4(col * l * fade * well * 0.7, 1.0);
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    })
  );
  grid.rotation.x = -Math.PI / 2;
  grid.position.y = -6.2;
  scene.add(grid);

  /* ---------- Post-processing ---------- */
  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(DPR);
  composer.setSize(VW, VH);
  composer.addPass(new RenderPass(scene, camera));

  // Gravitational lensing of the background (thin-lens approximation) around the hole
  const lensPass = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      uCenter: { value: new THREE.Vector2(0.5, 0.5) },
      uRs: { value: 0.06 },
      uAspect: { value: VW / VH },
      uOn: { value: 1 },
      uE: { value: 1.75 },
    },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      uniform sampler2D tDiffuse; uniform vec2 uCenter; uniform float uRs; uniform float uAspect; uniform float uOn; uniform float uE;
      varying vec2 vUv;
      void main(){
        vec2 p = (vUv - uCenter) * vec2(uAspect, 1.0);
        float r = length(p);
        float E = uRs * uE;
        float fall = exp(-r / (E * 9.0));
        float defl = (E * E) / max(r, 1e-4) * fall * uOn;
        vec2 q = p - (p / max(r, 1e-4)) * defl;
        vec2 suv = uCenter + q / vec2(uAspect, 1.0);
        vec3 col = texture2D(tDiffuse, suv).rgb;
        // light piles up near the Einstein radius
        col *= 1.0 + 0.25 * exp(-pow((r - E) / (E * 0.35), 2.0)) * uOn;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  composer.addPass(lensPass);
  composer.addPass(new OverlayPass(holeScene, camera));

  const BLOOM = isMobile ? 0.75 : 0.9;
  const bloom = new UnrealBloomPass(new THREE.Vector2(VW, VH), BLOOM, 0.55, 0.3);
  if (isMobile) {
    // The glow is soft anyway, so on phones it is worked out at half resolution: about a quarter of
    // the work for the same look
    const setBloomSize = bloom.setSize.bind(bloom);
    bloom.setSize = (w, h) => setBloomSize(Math.max(2, Math.round(w / 2)), Math.max(2, Math.round(h / 2)));
  }
  composer.addPass(bloom);

  const finalPass = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uVel: { value: 0 }, uFx: { value: isMobile ? 0 : 1 }, uCenter: { value: new THREE.Vector2() }, uRs: { value: 0 }, uAspect: { value: 1 }, uOn: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      uniform sampler2D tDiffuse; uniform float uTime; uniform float uVel; uniform float uFx;
      uniform vec2 uCenter; uniform float uRs; uniform float uAspect; uniform float uOn;
      varying vec2 vUv;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){
        vec2 uv = vUv;
        vec2 dir = uv - 0.5;
        float amt = 0.0015 + uVel * 0.011;
        float slice = step(0.986 - uVel * 0.05, h(vec2(floor(uv.y * 40.0), floor(uTime * 12.0))));
        uv.x += slice * (h(vec2(uTime, uv.y)) - 0.5) * 0.035 * uVel * uFx;
        vec3 col;
        col.r = texture2D(tDiffuse, uv + dir * amt).r;
        col.g = texture2D(tDiffuse, uv).g;
        col.b = texture2D(tDiffuse, uv - dir * amt).b;
        // keep the shadow black: remove bloom spill inside the horizon, but keep the bright disk crossing in front
        float hr = length((vUv - uCenter) * vec2(uAspect, 1.0));
        float shadow = (1.0 - smoothstep(uRs * 0.78, uRs * 0.98, hr)) * uOn;
        float lum = dot(col, vec3(0.299, 0.587, 0.114));
        col *= mix(1.0, 0.1, shadow * (1.0 - smoothstep(0.55, 1.5, lum)));
        col *= mix(0.5, 1.0, 1.0 - smoothstep(0.25, 0.95, length(dir)));
        col += (h(uv * 900.0 + uTime) - 0.5) * 0.022 * uFx;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  ['uCenter', 'uRs', 'uAspect', 'uOn'].forEach((n) => { finalPass.uniforms[n] = lensPass.uniforms[n]; });
  composer.addPass(finalPass);
  composer.addPass(new OutputPass());

  /* ---------- Scroll choreography ---------- */
  // Each section has a camera (pos, look) and a place for the hole given in screen space:
  // screen = [x, y] in -1..1, z = world depth, size = horizon radius as a share of viewport height,
  // view = how far we look down onto the disk (radians), mix = cool (0) to hot (1).
  const desktopKeys = {
    top:        { pos: [0, 0.6, 13],   look: [1.6, 0.6, 0],  screen: [0.5, 0.5],   z: -6, size: 0.08,  view: 0.24, mix: 0.85 }, // refit by fitHero()
    stats:      { pos: [-1, 1.2, 12],  look: [1.2, 0.4, 0],  screen: [0.55, 0.42], z: -6, size: 0.075, view: 0.26, mix: 0.7 },
    about:      { pos: [-3, 1.8, 11],  look: [0.6, 0.3, 0],  screen: [0.66, 0.55], z: -6, size: 0.065, view: 0.28, mix: 0.45 },
    experience: { pos: [0, 3, 10],     look: [0, 0, -2],     screen: [0.1, -0.08], z: -8, size: 0.07,  view: 1.2,  mix: 0.2 },
    projects:   { pos: [2.5, 0.4, 12], look: [-1.4, 0.3, 0], screen: [0.58, 0.52], z: -6, size: 0.075, view: 0.26, mix: 1.0 },
    skills:     { pos: [0, 5, 18],     look: [0, 0, 0],      screen: [-0.45, -0.2], z: -3, size: 0.06, view: 0.32, mix: 0.0 },
    education:  { pos: [-2, 1.8, 13],  look: [1.8, 0.4, 0],  screen: [0, -0.52],   z: -5, size: 0.07,  view: 0.22, mix: 0.3 },
    contact:    { pos: [0, 1.0, 12],   look: [0, 0.4, 0],    screen: [0, 0.1],     z: -4, size: 0.2,   view: 0.2,  mix: 0.85 },
  };
  const mobileKeys = {
    top:        { pos: [0, 0.4, 13],  look: [0, 0, 0],     screen: [0.38, 0.7],  z: -5, size: 0.05,  view: 0.24, mix: 0.85 },
    stats:      { pos: [0, 0.6, 12],  look: [0, 0.5, 0],   screen: [0.3, 0.55],  z: -5, size: 0.045, view: 0.26, mix: 0.7 },
    about:      { pos: [-1, 1.2, 12], look: [0, 0, 0],     screen: [0.55, 0.8],  z: -5, size: 0.04,  view: 0.28, mix: 0.45 },
    experience: { pos: [0, 3, 11],    look: [0, 0, -2],    screen: [0, 0.1],     z: -8, size: 0.05,  view: 1.2,  mix: 0.2 },
    projects:   { pos: [1, 0.4, 13],  look: [0, 0.5, 0],   screen: [0.3, 0.68],  z: -5, size: 0.045, view: 0.26, mix: 1.0 },
    skills:     { pos: [0, 5, 19],    look: [0, 0, 0],     screen: [0, -0.15],   z: -3, size: 0.04,  view: 0.32, mix: 0.0 },
    education:  { pos: [0, 1.2, 14],  look: [0, 0, 0],     screen: [0, 0.5],     z: -5, size: 0.045, view: 0.22, mix: 0.3 },
    contact:    { pos: [0, 0.8, 13],  look: [0, 0, 0],     screen: [0, 0.2],     z: -4, size: 0.1,   view: 0.2,  mix: 0.85 },
  };
  let keys = isMobile ? mobileKeys : desktopKeys;

  // Turn a key's screen-space placement into a world position and scale for this viewport.
  const keyCam = new THREE.PerspectiveCamera();
  function placeKey(k) {
    keyCam.fov = camera.fov; keyCam.aspect = VW / VH; keyCam.near = 0.1; keyCam.far = 400;
    keyCam.updateProjectionMatrix();
    keyCam.position.fromArray(k.pos);
    keyCam.lookAt(new THREE.Vector3().fromArray(k.look));
    keyCam.updateMatrixWorld();
    const ray = new THREE.Vector3(k.screen[0], k.screen[1], 0.5).unproject(keyCam).sub(keyCam.position).normalize();
    const w = keyCam.position.clone().addScaledVector(ray, (k.z - keyCam.position.z) / ray.z);
    const pxPerUnit = (VH / 2) / (w.distanceTo(keyCam.position) * Math.tan(THREE.MathUtils.degToRad(keyCam.fov / 2)));
    k.bh = [w.x, w.y, w.z];
    k.scale = (k.size * VH) / pxPerUnit;
  }

  // On desktop, park the hero hole in the free space above the terminal, sized to fit it.
  function fitHero() {
    if (keys !== desktopKeys) return;
    const term = document.querySelector('.hero__grid > .terminal');
    if (!term) return;
    const r = term.getBoundingClientRect();
    const navH = 70;
    const space = r.top + scrollY - navH;
    if (space < 180) return;
    const k = desktopKeys.top;
    k.screen = [((r.left + r.right) / 2) / VW * 2 - 1, 1 - (navH + space * 0.5) / VH * 2];
    k.size = Math.min(0.11, (space * 0.19) / VH);
  }

  const ids = Object.keys(desktopKeys);
  let anchors = [];
  function measure() {
    anchors = ids.map((id) => {
      const el = document.getElementById(id);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { id, y: r.top + scrollY - VH * 0.35 };
    }).filter(Boolean);
    if (anchors.length) anchors[0].y = 0;
    fitHero();
    Object.values(keys).forEach(placeKey);
  }
  measure();

  const v3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
  const k0 = keys.top;
  const target = { pos: v3(k0.pos), look: v3(k0.look), bh: v3(k0.bh), scale: k0.scale, mix: k0.mix, view: k0.view };
  const current = { pos: target.pos.clone(), look: target.look.clone(), bh: target.bh.clone(), scale: target.scale, mix: target.mix, view: target.view };
  const ease = (t) => t * t * (3 - 2 * t);
  const A = new THREE.Vector3(), B = new THREE.Vector3();

  function computeTarget(y) {
    let i = 0;
    while (i < anchors.length - 1 && y >= anchors[i + 1].y) i++;
    const a = anchors[i], b = anchors[Math.min(i + 1, anchors.length - 1)];
    const t = a === b ? 0 : ease(Math.min(1, Math.max(0, (y - a.y) / Math.max(1, b.y - a.y))));
    const ka = keys[a.id], kb = keys[b.id];
    target.pos.copy(A.fromArray(ka.pos)).lerp(B.fromArray(kb.pos), t);
    target.look.copy(A.fromArray(ka.look)).lerp(B.fromArray(kb.look), t);
    target.bh.copy(A.fromArray(ka.bh)).lerp(B.fromArray(kb.bh), t);
    target.scale = THREE.MathUtils.lerp(ka.scale, kb.scale, t);
    target.mix = THREE.MathUtils.lerp(ka.mix, kb.mix, t);
    target.view = THREE.MathUtils.lerp(ka.view, kb.view, t);
  }

  /* ---------- Input ---------- */
  const mouse = new THREE.Vector2();
  const mouseS = new THREE.Vector2();
  let lastInput = 0;
  addEventListener('pointermove', (e) => {
    mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    lastInput = performance.now();
  }, { passive: true });
  // a finger on the screen or any scroll switches to full frame rate straight away
  const wake = () => { lastInput = performance.now(); };
  addEventListener('scroll', wake, { passive: true });
  addEventListener('touchstart', wake, { passive: true });

  let lastY = scrollY, vel = 0, burst = 0;
  addEventListener('scene-burst', () => { burst = 1; });

  addEventListener('resize', () => {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
    if (w === VW && h === VH) return;   // address bar or zoom: the canvas did not change, so nothing to redo
    VW = w; VH = h;
    const nowMobile = matchMedia('(max-width: 820px)').matches;
    keys = nowMobile ? mobileKeys : desktopKeys;
    camera.aspect = VW / VH;
    camera.updateProjectionMatrix();
    renderer.setSize(VW, VH, false);
    applyDPR();
    lensPass.uniforms.uAspect.value = VW / VH;
    measure();
  });
  addEventListener('load', measure);
  let measureQueued = 0;
  new ResizeObserver(() => {
    if (!measureQueued) measureQueued = requestAnimationFrame(() => { measureQueued = 0; measure(); });
  }).observe(document.body);

  /* ---------- Loop ---------- */
  const clock = new THREE.Clock();
  const timeScale = reduceMotion ? 0.15 : 1;
  let elapsed = 0, running = true, first = true;
  let perfTime = 0, perfExpected = 0, slowWindows = 0, lastFrame = 0, gliding = false;
  function applyDPR() {
    DPR = pickDPR();
    renderer.setPixelRatio(DPR);
    composer.setPixelRatio(DPR);
    composer.setSize(VW, VH);
    uniforms.uPixel.value = DPR;
  }
  const ndc = new THREE.Vector3(), edge = new THREE.Vector3(), up = new THREE.Vector3(), toHole = new THREE.Vector3(), fwd = new THREE.Vector3();

  document.addEventListener('visibilitychange', () => {
    running = !document.hidden;
    if (running) { clock.getDelta(); requestAnimationFrame(tick); }
  });

  function tick(now) {
    if (!running) return;
    // Smooth while anything moves, light when still: while you scroll or touch, or the camera is
    // still gliding to its next spot, phones draw 60 frames a second (also on 120 Hz screens) and
    // desktops draw at the screen's rate. When everything is still, 30 a second saves battery.
    const idle = !gliding && vel < 0.02 && burst < 0.02 && now - lastInput > 600;
    const gap = idle ? 1000 / 31 : (isMobile ? 1000 / 62 : 0);
    if (now - lastFrame < gap) { requestAnimationFrame(tick); return; }
    lastFrame = now;

    const raw = clock.getDelta();
    const dt = Math.min(raw, 0.05);

    // Adaptive quality, checked every 2.5 s: two slow checks in a row (well below the target frame
    // rate) and the scene renders 25% fewer pixels per side, down to 1x at the lowest.
    if (raw < 0.5) {
      perfTime += raw; perfExpected += Math.max(gap, 1000 / 60) / 1000;
      if (perfTime > 2.5) {
        slowWindows = perfTime / perfExpected > 1.35 ? slowWindows + 1 : 0;
        perfTime = perfExpected = 0;
        if (slowWindows >= 2 && DPR > 1) {
          slowWindows = 0;
          quality *= 0.75;
          applyDPR();
        }
      }
    }
    elapsed += dt * timeScale;
    uniforms.uTime.value = elapsed;

    const y = scrollY;
    const dy = Math.abs(y - lastY);
    lastY = y;
    vel += (Math.min(dy / 60, 1) - vel) * 0.08;
    burst *= 0.94;
    const v = reduceMotion ? 0 : Math.min(1, vel + burst * 0.8) * (isMobile ? 0.35 : 1);
    uniforms.uVel.value = v;
    uniforms.uScroll.value = y;

    computeTarget(y);
    const k = reduceMotion ? 1 : 1 - Math.pow(0.003, dt);
    current.pos.lerp(target.pos, k);
    current.look.lerp(target.look, k);
    current.bh.lerp(target.bh, k);
    current.scale += (target.scale - current.scale) * k;
    current.mix += (target.mix - current.mix) * k;
    current.view += (target.view - current.view) * k;
    uniforms.uFace.value = THREE.MathUtils.smoothstep(current.view, 0.35, 1.1);
    uniforms.uMix.value = current.mix;

    mouseS.lerp(mouse, 0.05);
    camera.position.set(current.pos.x + mouseS.x * 0.8, current.pos.y + mouseS.y * 0.5, current.pos.z);
    camera.lookAt(current.look);

    // the hole
    bh.position.copy(current.bh);
    bh.scale.setScalar(current.scale);
    // turn the disk to face the camera and keep a steady viewing angle onto it, wherever the hole is
    const dx = camera.position.x - current.bh.x, dz = camera.position.z - current.bh.z;
    bh.rotation.y = Math.atan2(dx, dz);
    const elev = Math.atan2(camera.position.y - current.bh.y, Math.hypot(dx, dz));
    tilt.rotation.x = current.view - elev + mouseS.y * 0.05;
    tilt.rotation.z = -0.12 + mouseS.x * 0.05;
    uniforms.uBH.value.copy(current.bh);
    gliding = current.pos.distanceToSquared(target.pos) > 1e-4 || current.bh.distanceToSquared(target.bh) > 1e-4
      || Math.abs(current.scale - target.scale) > 1e-3;

    halo.position.copy(current.bh);
    halo.quaternion.copy(camera.quaternion);
    halo.rotateZ(tilt.rotation.z);
    halo.scale.setScalar(current.scale);

    // where the hole sits on screen, for the lens
    ndc.copy(current.bh).project(camera);
    camera.getWorldDirection(fwd);
    const inFront = toHole.copy(current.bh).sub(camera.position).dot(fwd) > 0;
    up.set(0, 1, 0).applyQuaternion(camera.quaternion).multiplyScalar(current.scale);
    edge.copy(current.bh).add(up).project(camera);
    lensPass.uniforms.uCenter.value.set(ndc.x * 0.5 + 0.5, ndc.y * 0.5 + 0.5);
    lensPass.uniforms.uRs.value = Math.abs(edge.y - ndc.y) * 0.5;
    lensPass.uniforms.uOn.value = inFront ? 1 : 0;

    // warp streaks
    const len = 0.4 + v * 9;
    for (let i = 0; i < S; i++) {
      const s = streaks[i];
      s.z += dt * timeScale * (1.2 + v * 50) * s.s;
      if (s.z > 14) s.z = -120 - Math.random() * 20;
      const o = i * 6;
      sPos[o] = sPos[o + 3] = s.x;
      sPos[o + 1] = sPos[o + 4] = s.y;
      sPos[o + 2] = s.z;
      sPos[o + 5] = s.z - len * s.s;
    }
    streakGeo.attributes.position.needsUpdate = true;
    streakMat.opacity = 0.05 + v * 0.7;

    bloom.strength = BLOOM + v * 0.5;
    finalPass.uniforms.uTime.value = elapsed;
    finalPass.uniforms.uVel.value = v;
    composer.render();

    if (first) { first = false; signalReady(); }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

/* ---------- Start (after every const/class above is defined) ---------- */
if (!webglAvailable()) {
  document.documentElement.classList.add('no-webgl');
  signalReady();
} else {
  try { init(); } catch (err) {
    console.warn('3D scene disabled:', err);
    document.documentElement.classList.add('no-webgl');
    signalReady();
  }
}
