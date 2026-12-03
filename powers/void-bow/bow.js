/* The Void Bow, the codex's page for the bow (www.divyarann.com/void-bow/; from the prototype of 23 November 2026 in artwork/codex/directions/bow_live_2026-11-23/).
   Built into site/void-bow/ by tools/build_site_v2.py, which also writes the page from index.src.html; it opens only for a reader who has read Chapter Eight.
   One fixed three.js canvas behind the page; the author's bow (void_bow_hero.glb, from the Tripo original, Draco, 163k triangles) lit by a small
   studio baked into the environment; the scroll moves the camera through cues pinned to the page's sections; the bow builds itself from the grip
   outward (Ch 8 L189), the string comes into being (L191), a hold draws it and the arrow gathers and screams (L195-197), the release sends it
   away with a ring of violet and gold (L207-213), and the last section takes the bow away (L221). One clock drives everything.
   Test switches: ?perf=1 (frame rate), ?q=0|1|2 (quality level), ?still=1 (no motion), ?draw=0.8 (hold the draw at that amount). */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";

const Q = new URLSearchParams(location.search);
const root = document.documentElement;
const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches || Q.has("still");
if (Q.has("perf")) root.classList.add("show-perf");
const canvas = document.getElementById("bow");
const PHONE = navigator.maxTouchPoints > 0 && Math.min(screen.width, screen.height) < 820;

// the bow's measurements (bow_meta.json, made with the GLB): metres, Y up; the string runs between the tips on the -x side, the arrow flies to +x
const TOP = new THREE.Vector3(-0.2133, 0.9297, 0.0011), BOT = new THREE.Vector3(-0.2126, -0.9316, -0.0006);
const GRIP_X = 0.055, DRAW_LEN = 0.62, HALF = 0.95;
const VIOLET = new THREE.Color("#9b6bff"), GOLD = new THREE.Color("#ffc46b");

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
} catch (e) { root.classList.add("no-gl", "loaded"); throw e; }
renderer.outputColorSpace = THREE.SRGBColorSpace;
const HD = true;                                      // the high-detail model and maps (the prototype's ?hd=0 model is not shipped)
renderer.toneMapping = Q.get("tm") === "agx" ? THREE.AgXToneMapping : THREE.ACESFilmicToneMapping;   // ACES keeps the bow black and the violet rich (AgX, ?tm=agx, washed it to lavender)
renderer.toneMappingExposure = 1.0;
let dprMax = Math.min(devicePixelRatio || 1, PHONE ? 1.5 : 2), dpr = dprMax;   // phones: 1.5 (the governor steps down from there if frames run late)
let level = Q.has("q") ? +Q.get("q") : 2;            // 2 full, 1 lower resolution, 0 no bloom

const scene = new THREE.Scene();
scene.background = new THREE.Color("#010005");
const camera = new THREE.PerspectiveCamera(30, 1, 0.02, 400);

// ---------------- the studio, baked into the environment (a dark room, one off-axis softbox, two strip lights, a violet rim) ----------------
const studio = new THREE.Scene();
studio.background = new THREE.Color("#020104");
const panel = (w, h, power, pos, col = "#ffffff") => {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(power), side: THREE.DoubleSide }));
  m.position.set(...pos); m.lookAt(0, 0, 0); studio.add(m); return m;
};
panel(6, 4, 3.2, [-6, 5, 6]);                 // key softbox, off axis
panel(0.5, 9, 7, [7, 1, 2.5]);                // strip light: the edge line
panel(0.5, 9, 5, [-3, 0, -7]);                // strip light behind
panel(8, 2, 1.6, [0, -6, 2], "#7a52ff");      // a violet bounce from below, the bow's own light in the room
if (HD) { panel(0.35, 8, 5, [-5.5, 1, -4.5], "#8d63ff"); panel(3, 0.3, 4, [2, 6.5, -2]); }   // a violet rim from behind and a hair light above
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(studio, 0.02).texture;
scene.environmentIntensity = 0.9;
const key = new THREE.DirectionalLight("#fff4e8", 0.5); key.position.set(-3, 4, 4); scene.add(key);

// dust in the dark, for depth
const dust = (() => {
  const n = PHONE ? 260 : 520, p = new Float32Array(n * 3), s = new Float32Array(n);
  for (let i = 0; i < n; i++) { p[i * 3] = (Math.random() - 0.5) * 7; p[i * 3 + 1] = (Math.random() - 0.5) * 5; p[i * 3 + 2] = (Math.random() - 0.5) * 7; s[i] = Math.random(); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(p, 3)); g.setAttribute("seed", new THREE.BufferAttribute(s, 1));
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: { value: 0 }, uPx: { value: 1 } },
    vertexShader: `attribute float seed; uniform float uTime, uPx; varying float vA;
      void main(){ vec3 q = position; q.y += mod(uTime*0.02*(0.4+seed) + seed*5.0, 5.0) - 2.5 - position.y*0.0; q.x += sin(uTime*0.1+seed*20.0)*0.05;
        vec4 mv = modelViewMatrix*vec4(q,1.0); gl_Position = projectionMatrix*mv; gl_PointSize = uPx*(1.0+2.0*seed)*(3.0/-mv.z); vA = 0.25+0.5*seed; }`,
    fragmentShader: `varying float vA; void main(){ float d = length(gl_PointCoord-0.5); gl_FragColor = vec4(vec3(0.75,0.68,1.0), vA*smoothstep(0.5,0.0,d)*0.5); }` });
  const pts = new THREE.Points(g, m); scene.add(pts); return m;
})();

// ---------------- post: bloom (glints only), ACES, grain ----------------
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: PHONE ? 0 : 4 }));
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.75, 0.6, 0.9);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const grain = new ShaderPass({ uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uAmt: { value: 0.045 }, uVig: { value: 0.55 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime, uAmt, uVig; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)) + uTime*17.0)*43758.5453); }
    void main(){ vec4 c = texture2D(tDiffuse, vUv); float v = smoothstep(0.95, 0.25, length(vUv-0.5)*1.25); c.rgb *= mix(1.0-uVig, 1.0, v); c.rgb += (h(vUv*1000.0)-0.5)*uAmt; gl_FragColor = c; }` });
composer.addPass(grain);

// ---------------- the bow ----------------
const U = { uTime: { value: 0 }, uForm: { value: 0 }, uVein: { value: 1.6 }, uFlow: { value: 1 }, uViolet: { value: VIOLET.clone() }, uGold: { value: GOLD.clone() } };
let bow = null, bowMat = null;
// the high-detail maps (make_hd.py and pack_hd.py): normals baked from the full 960k-triangle model, and AO, roughness and metalness in one texture
const TL = new THREE.TextureLoader();
const hdTex = (f, colour) => { const t = TL.load(f); t.flipY = false; t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 8; return t; };
const HDMAPS = HD ? { normal: hdTex(PHONE ? "hd/bow_normal_2k.jpg" : "hd/bow_normal_4k.jpg"), orm: hdTex("hd/bow_orm_2k.jpg") } : null;
function bowMaterial(map) {
  const m = new THREE.MeshPhysicalMaterial({ map, color: "#c9c4d4", metalness: 0.55, roughness: 0.36, clearcoat: 0.35, clearcoatRoughness: 0.25, sheen: 0.2, sheenColor: new THREE.Color("#6b4dd6") });
  if (HDMAPS) Object.assign(m, { normalMap: HDMAPS.normal, normalScale: new THREE.Vector2(1, -1), aoMap: HDMAPS.orm, aoMapIntensity: 1, roughnessMap: HDMAPS.orm, metalnessMap: HDMAPS.orm,
    roughness: 1, metalness: 0.85, color: new THREE.Color("#a9a3b6"), clearcoat: 0.7, clearcoatRoughness: 0.1, envMapIntensity: 1.1 });   // black glass-stone: a dark body under a sharp clear coat
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = "varying vec3 vObj;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvObj = position;");
    sh.fragmentShader = "uniform float uTime, uForm, uVein, uFlow; uniform vec3 uViolet, uGold; varying vec3 vObj;\n" + sh.fragmentShader
      .replace("#include <clipping_planes_fragment>", `#include <clipping_planes_fragment>
        // it builds itself from the grip outward: a fragment exists once the forming front has passed it
        float fd = abs(vObj.y) / ${HALF.toFixed(3)} + 0.04 * sin(vObj.x * 60.0 + vObj.z * 50.0);
        float edge = uForm * 1.12 - fd;
        if (edge < 0.0) discard;`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        {
          // the violet veins: where the texture is violet (blue over green and red), with light that moves along them
          vec3 tc = texture2D(map, vMapUv).rgb;
          float vm = smoothstep(0.06, 0.2, tc.b - max(tc.g, tc.r * 0.9)) * smoothstep(0.12, 0.3, tc.b);
          float flow = 0.45 + 0.55 * sin(vObj.y * 22.0 - uTime * 2.4 * uFlow + sin(vObj.x * 37.0 + vObj.z * 29.0) * 2.0);
          flow *= 0.7 + 0.3 * sin(vObj.y * 7.0 + uTime * 0.9 * uFlow);
          totalEmissiveRadiance += uViolet * vm * (0.35 + flow) * uVein;
          // the burning front while it forms
          float burn = smoothstep(0.09, 0.0, edge) * step(uForm, 0.999);
          totalEmissiveRadiance += mix(uViolet * 6.0, uGold * 9.0, smoothstep(0.03, 0.0, edge)) * burn;
        }`);
  };
  return m;
}

// the string: two thin cylinders from the tips to the nocking point
const strMat = new THREE.MeshBasicMaterial({ color: new THREE.Color("#d9ccff").multiplyScalar(1.6), transparent: true, opacity: 0 });
const strA = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 1, 6, 1, true), strMat), strB = strA.clone();
scene.add(strA, strB);
const nock = new THREE.Vector3();
function placeSeg(m, a, b) { m.position.copy(a).add(b).multiplyScalar(0.5); m.scale.set(1, a.distanceTo(b), 1); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); }

// the arrow: a point that gathers between the fingers, then lengthens (light, not wood)
// ---------------- the arrow (Ch 8: "heat and sound and pressure folding into a single point, and the point lengthened, and it was an arrow,
// violet, so bright it had no edges") and the ring ("it had travelled around the arrow as a sheath of pressure and light. At the point of impact
// it opened in every direction at once, violet at the core and gold at its edge" ... "the returning edge reached Samyukt and divided around him") ----------------
const ADD = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
const glowTex = (() => { const c = document.createElement("canvas"); c.width = c.height = 128; const x = c.getContext("2d");
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.18, "rgba(255,255,255,.55)"); g.addColorStop(0.45, "rgba(255,255,255,.12)"); g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g; x.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
const glow = (col, k) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: new THREE.Color(col).multiplyScalar(k), ...ADD })); s.visible = false; scene.add(s); return s; };
const nockGlow = glow("#b38cff", 5), releaseFlash = glow("#e6dcff", 9), impactFlash = glow("#c9a6ff", 10), impactGold = glow("#ffcf86", 6);

// a beam of light with no edges: the core burns where the surface faces the eye and melts away towards the silhouette
const beamMat = () => new THREE.ShaderMaterial({ ...ADD, uniforms: { uTime: U.uTime, uViolet: U.uViolet, uA: { value: 0 }, uHot: { value: 5 }, uRun: { value: 1 }, uCrackle: { value: 1 } },
  vertexShader: `varying vec3 vN, vV; varying float vY; void main(){ vY = position.y + 0.5; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `uniform float uTime, uA, uHot, uRun, uCrackle; uniform vec3 uViolet; varying vec3 vN, vV; varying float vY;
    void main(){
      float f = abs(dot(normalize(vN), normalize(vV))), core = pow(f, 4.0), soft = pow(f, 1.5);
      float n = 1.0 - 0.2 * uCrackle + 0.2 * uCrackle * sin(vY * 90.0 - uTime * 70.0 * uRun) * sin(vY * 31.0 + uTime * 23.0);
      float ends = smoothstep(0.0, 0.08, vY) * smoothstep(1.0, 0.8, vY);
      vec3 c = mix(uViolet, vec3(1.0, 0.96, 1.0), core * 0.85) * uHot * (soft * 0.5 + core) * n;
      gl_FragColor = vec4(c * uA * ends, 1.0);
    }` });
const unitBeam = new THREE.CylinderGeometry(1, 1, 1, 24, 1, true);
const arrowMat = beamMat(), arrow = new THREE.Mesh(unitBeam, arrowMat); arrow.rotation.z = -Math.PI / 2; arrow.visible = false; scene.add(arrow);
const threadMat = beamMat(); threadMat.uniforms.uCrackle.value = 0; const thread = new THREE.Mesh(unitBeam, threadMat); thread.rotation.z = -Math.PI / 2; thread.visible = false; scene.add(thread);
// the sheath of pressure round the drawn arrow: a trembling envelope, bright only at its edges, gold on its rim
const sheathMat = new THREE.ShaderMaterial({ ...ADD, side: THREE.DoubleSide, uniforms: { uTime: U.uTime, uViolet: U.uViolet, uGold: U.uGold, uA: { value: 0 } },
  vertexShader: `uniform float uTime; varying vec3 vN, vV; varying float vY;
    void main(){ vY = position.y + 0.5; vec3 p = position; float w = 1.0 + 0.18 * sin(vY * 40.0 - uTime * 26.0) + 0.1 * sin(vY * 13.0 + uTime * 9.0);
      p.xz *= w * smoothstep(0.0, 0.25, vY) * smoothstep(1.0, 0.55, vY); vec4 mv = modelViewMatrix * vec4(p, 1.0);
      vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `uniform float uA; uniform vec3 uViolet, uGold; varying vec3 vN, vV; varying float vY;
    void main(){ float f = abs(dot(normalize(vN), normalize(vV))), rim = pow(1.0 - f, 3.0), edge = pow(1.0 - f, 9.0);
      vec3 c = uViolet * rim * 1.6 + uGold * edge * 2.2; gl_FragColor = vec4(c * uA, 1.0); }` });
const sheath = new THREE.Mesh(unitBeam, sheathMat); sheath.rotation.z = -Math.PI / 2; sheath.visible = false; scene.add(sheath);

// the gathering: streaks of light falling inward from all round to the point between his fingers
const GU = { uTime: U.uTime, uViolet: U.uViolet, uC: { value: new THREE.Vector3() }, uA: { value: 0 }, uR: { value: 0.42 } };
const gatherFx = (() => {
  const n = PHONE ? 70 : 140, pos = new Float32Array(n * 6), dir = new Float32Array(n * 6), seed = new Float32Array(n * 2), end = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { const v = new THREE.Vector3().randomDirection(), s = Math.random();
    for (let k = 0; k < 2; k++) { dir.set([v.x, v.y, v.z], (i * 2 + k) * 3); seed[i * 2 + k] = s; end[i * 2 + k] = k; } }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("aDir", new THREE.BufferAttribute(dir, 3));
  g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1)); g.setAttribute("aEnd", new THREE.BufferAttribute(end, 1));
  const m = new THREE.ShaderMaterial({ ...ADD, uniforms: GU,
    vertexShader: `attribute vec3 aDir; attribute float aSeed, aEnd; uniform float uTime, uR; uniform vec3 uC; varying float vA, vE;
      void main(){ float ph = fract(uTime * (0.55 + 0.5 * aSeed) + aSeed * 17.0); float r = uR * (0.35 + 0.65 * aSeed) * pow(1.0 - ph, 1.7);
        float len = 0.03 + 0.16 * (1.0 - ph) * ph * 4.0; vec3 p = uC + aDir * (r + (1.0 - aEnd) * len);
        vA = smoothstep(0.0, 0.25, ph) * smoothstep(1.0, 0.85, ph); vE = aEnd; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform float uA; uniform vec3 uViolet; varying float vA, vE; void main(){ gl_FragColor = vec4(mix(uViolet * 2.0, vec3(1.6, 1.5, 1.8), vE) * vA * vE * uA * 1.6, 1.0); }` });
  const l = new THREE.LineSegments(g, m); l.frustumCulled = false; scene.add(l); return l;
})();

// the ring: a shell of light opening from the point of impact, torn at its edge, violet at the core and gold at the front
const shockMat = new THREE.ShaderMaterial({ ...ADD, side: THREE.DoubleSide, uniforms: { uTime: U.uTime, uViolet: U.uViolet, uGold: U.uGold, uA: { value: 0 }, uThin: { value: 1 } },
  vertexShader: `varying vec3 vN, vV, vO; void main(){ vO = position; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `uniform float uTime, uA, uThin; uniform vec3 uViolet, uGold; varying vec3 vN, vV, vO;
    float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
    float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y), mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
    void main(){
      float f = abs(dot(normalize(vN), normalize(vV)));
      float shell = pow(1.0 - f, mix(2.0, 5.0, uThin)), front = pow(1.0 - f, mix(7.0, 16.0, uThin));
      float torn = vn(vO * 7.0 + uTime * 1.5) * 0.65 + vn(vO * 19.0 - uTime * 2.0) * 0.35;
      float a = shell * smoothstep(0.25, 0.7, torn) + front * 0.8;
      vec3 c = uViolet * shell * 1.9 * (0.6 + torn) + uGold * front * 3.0;
      gl_FragColor = vec4(c * uA * (0.35 + 0.65 * a), 1.0);
    }` });
const shock = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), shockMat); shock.visible = false; scene.add(shock);

// what is left of the thing at the point of impact: embers flung out that go to dust before they land
const DU = { uTime: { value: 0 }, uViolet: U.uViolet, uGold: U.uGold, uC: { value: new THREE.Vector3() }, uPx: { value: 1 } };
const debris = (() => {
  const n = PHONE ? 260 : 600, p = new Float32Array(n * 3), dir = new Float32Array(n * 3), s = new Float32Array(n);
  for (let i = 0; i < n; i++) { const v = new THREE.Vector3().randomDirection(); v.x = Math.abs(v.x) * 1.6 + 0.2; dir.set([v.x, v.y, v.z], i * 3); s[i] = Math.random(); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(p, 3)); g.setAttribute("aDir", new THREE.BufferAttribute(dir, 3)); g.setAttribute("aSeed", new THREE.BufferAttribute(s, 1));
  const m = new THREE.ShaderMaterial({ ...ADD, uniforms: DU,
    vertexShader: `attribute vec3 aDir; attribute float aSeed; uniform float uTime, uPx; uniform vec3 uC; varying float vA, vS;
      void main(){ float t = uTime; float sp = 4.0 + 14.0 * aSeed * aSeed; float d = sp * (1.0 - exp(-t * 1.6)) / 1.6;
        vec3 p = uC + aDir * d + vec3(0.0, -1.2 * t * t, 0.0); vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
        float life = 0.6 + 1.6 * aSeed; vA = smoothstep(0.0, 0.03, t) * clamp(1.0 - t / life, 0.0, 1.0); vS = aSeed;
        gl_PointSize = uPx * (2.0 + 5.0 * aSeed) * (24.0 / -mv.z) * (1.0 - 0.5 * clamp(t / life, 0.0, 1.0)); }`,
    fragmentShader: `uniform vec3 uViolet, uGold; varying float vA, vS; void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, d);
      gl_FragColor = vec4(mix(uGold * 3.0, uViolet * 2.5, vS) * a * vA, 1.0); }` });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.visible = false; scene.add(pts); return pts;
})();
const arrowLight = new THREE.PointLight(VIOLET, 0, 1.2, 2); scene.add(arrowLight);
const IMPACT_X = GRIP_X + 14, ARROW_V = 900;          // where it strikes, down range; x = nock + 900 t^2: there in about an eighth of a second
const T_HIT = Math.sqrt((IMPACT_X - (TOP.x - DRAW_LEN)) / ARROW_V);
const waveR = (s) => 17 * (1 - Math.exp(-s * 1.05));  // the ring's radius s seconds after impact: fast, then slowing; back at the bow in about 1.9 s

// the screen-space bend: the ring's front refracts what is behind it, with a little colour split; the drawn arrow shimmers like heat
const DS = { tDiffuse: { value: null }, uC: { value: new THREE.Vector2(0.5, 0.5) }, uR: { value: 0 }, uW: { value: 0.04 }, uAmt: { value: 0 }, uAsp: { value: 1 },
  uH: { value: new THREE.Vector2() }, uHR: { value: 0.1 }, uHA: { value: 0 }, uTime: { value: 0 } };
const distort = new ShaderPass({ uniforms: DS,
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 uC, uH; uniform float uR, uW, uAmt, uAsp, uHR, uHA, uTime; varying vec2 vUv;
    void main(){ vec2 uv = vUv, off = vec2(0.0);
      if (uAmt > 0.0) { vec2 d = uv - uC; d.x *= uAsp; float r = length(d), x = (r - uR) / uW; vec2 dir = d / max(r, 1e-4); dir.x /= uAsp; off += dir * x * exp(-x * x) * uAmt; }
      if (uHA > 0.0) { vec2 d = uv - uH; d.x *= uAsp; float f = exp(-dot(d, d) / (uHR * uHR)); off += vec2(sin(uv.y * 170.0 + uTime * 40.0), cos(uv.x * 150.0 + uTime * 33.0)) * uHA * f; }
      gl_FragColor = vec4(texture2D(tDiffuse, uv + off * 1.3).r, texture2D(tDiffuse, uv + off).g, texture2D(tDiffuse, uv + off * 0.7).b, 1.0); }` });
distort.enabled = false; composer.insertPass(distort, 1);
const sm = (e0, e1, x) => { const k = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return k * k * (3 - 2 * k); };
let kick = 0, waveHit = false, fireCam = 0;

// ---------------- the ribbons: streamers of violet light round the bow (the author's sketch, 23 November) ----------------
// loops coiled round each tip, a pair swept off each limb, a small loop at the grip; they unfurl once the bow has formed,
// flutter on one clock, tighten and burn brighter with the draw, and blow out at the shot
const RU = { uTime: U.uTime, uGrow: { value: 0 }, uOn: { value: 0 }, uWild: { value: 1 }, uHot: { value: 1 }, uW: { value: 0.021 }, uViolet: U.uViolet };
const ribbonMat = new THREE.ShaderMaterial({ uniforms: RU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  vertexShader: `attribute vec3 aTan, aSide; attribute float aS, aEdge, aPh; uniform float uTime, uWild, uW, uHalo;
    varying float vS, vEdge, vPh;
    void main(){
      float s = aS, t = uTime;
      float amp = (0.006 + 0.045 * s * s) * uWild;
      vec3 p = position + vec3(sin(s*9.0 - t*1.7 + aPh), 0.7*sin(s*7.0 - t*1.3 + aPh*1.7), sin(s*11.0 - t*2.1 + aPh*0.6)) * amp;
      float a = s * 2.6 + sin(t * 0.8 + aPh) * 0.9;                     // the ribbon twists along its length
      vec3 side = aSide * cos(a) + cross(aTan, aSide) * sin(a);
      float w = uW * smoothstep(0.0, 0.16, s) * pow(max(0.0, 1.0 - s), 0.6) * (0.75 + 0.25 * sin(s*14.0 - t*2.0 + aPh));
      p += side * w * aEdge * mix(1.0, 3.4, uHalo);          // the halo pass is a wider, fainter copy
      vS = s; vEdge = aEdge; vPh = aPh;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
    }`,
  fragmentShader: `uniform float uTime, uGrow, uOn, uHot, uHalo; uniform vec3 uViolet; varying float vS, vEdge, vPh;
    void main(){
      float grow = smoothstep(uGrow, uGrow - 0.08, vS);                  // it unfurls from where it starts
      if (grow <= 0.0) discard;
      float e = abs(vEdge), core = exp(-e*e*(uHalo > 0.5 ? 2.2 : 7.0)), rim = smoothstep(1.0, 0.55, e);
      float flow = 0.5 + 0.5 * sin(vS * 34.0 - uTime * 4.5 + vPh);       // light running along it
      float tail = pow(max(0.0, 1.0 - vS), 0.8) * smoothstep(0.0, 0.18, vS);
      float a = rim * (0.3 + 0.7 * core) * (0.45 + 0.55 * flow) * tail * grow * uOn;
      if (uHalo > 0.5) a = core * core * (0.45 + 0.55 * flow) * tail * grow * uOn * 0.13 / max(1.0, uHot * 0.4);
      vec3 c = mix(uViolet, vec3(0.95, 0.9, 1.0), uHalo > 0.5 ? 0.0 : core * 0.6) * uHot;
      gl_FragColor = vec4(c * a, 1.0);
    }` });
const haloMat = ribbonMat.clone(); haloMat.uniforms = { ...RU, uHalo: { value: 1 } }; ribbonMat.uniforms.uHalo = { value: 0 };
const ribbons = new THREE.Group(); scene.add(ribbons);
// sparks shed by the ribbons, drifting off and going out
const SPU = { uTime: U.uTime, uOn: { value: 0 }, uHot: RU.uHot, uPx: { value: 1 }, uViolet: U.uViolet };
const sparkMat = new THREE.ShaderMaterial({ uniforms: SPU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: `attribute vec3 aDir; attribute float aSeed; uniform float uTime, uPx; varying float vA;
    void main(){
      float ph = fract(uTime * (0.12 + 0.1 * aSeed) + aSeed * 7.0);
      vec3 p = position + aDir * ph * (0.12 + 0.2 * aSeed) + vec3(0.0, ph * 0.05, 0.0);
      vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
      gl_PointSize = uPx * (1.5 + 2.5 * aSeed) * (1.0 - ph * 0.6) * (2.2 / -mv.z);
      vA = sin(3.14159 * ph) * (0.4 + 0.6 * aSeed);
    }`,
  fragmentShader: `uniform float uOn, uHot; uniform vec3 uViolet; varying float vA;
    void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, d); gl_FragColor = vec4(mix(uViolet, vec3(1.0), a * 0.5) * uHot * 0.6 * a * vA * uOn, 1.0); }` });
// three violet lights travel with the coils, so the ribbons light the plates they pass
const ribbonLights = [0.86, 0.03, -0.86].map((y, i) => { const l = new THREE.PointLight(VIOLET, 0, 0.55, 2); l.userData = { y, ph: i * 2.1 }; scene.add(l); return l; });
let ribbonCentre = null;
function buildRibbons(model) {
  // the bow's centre line and thickness, measured from the model (48 bands along its height)
  const N = 48, sx = new Float64Array(N), sz = new Float64Array(N), cnt = new Float64Array(N), th = new Float64Array(N);
  const band = (y) => Math.max(0, Math.min(N - 1, Math.round((y + HALF) / (2 * HALF) * (N - 1))));
  const v = new THREE.Vector3(), pts = [];
  model.updateMatrixWorld(true);
  model.traverse((o) => { if (!o.isMesh) return; const pa = o.geometry.attributes.position;
    for (let i = 0; i < pa.count; i += 3) { v.fromBufferAttribute(pa, i).applyMatrix4(o.matrixWorld); const b = band(v.y); sx[b] += v.x; sz[b] += v.z; cnt[b]++; pts.push(b, v.x, v.z); } });
  for (let b = 0; b < N; b++) if (cnt[b]) { sx[b] /= cnt[b]; sz[b] /= cnt[b]; }
  for (let b = 0; b < N; b++) if (!cnt[b]) { let l = b, r = b; while (l > 0 && !cnt[l]) l--; while (r < N - 1 && !cnt[r]) r++; const s = cnt[l] ? l : r; sx[b] = sx[s]; sz[b] = sz[s]; }
  for (let i = 0; i < pts.length; i += 3) { const b = pts[i]; th[b] = Math.max(th[b], Math.hypot(pts[i + 1] - sx[b], pts[i + 2] - sz[b])); }
  const lerpB = (arr, y) => { const f = Math.max(0, Math.min(N - 1, (y + HALF) / (2 * HALF) * (N - 1))), i = Math.floor(f), j = Math.min(N - 1, i + 1); return arr[i] + (arr[j] - arr[i]) * (f - i); };
  const cx = (y) => lerpB(sx, y), cz = (y) => lerpB(sz, y), rad = (y) => Math.min(0.09, lerpB(th, y)) + 0.025;
  ribbonCentre = { cx, cz, rad };
  const P = (dx, y, dz) => new THREE.Vector3(cx(y) + dx, y, cz(y) + dz);                       // beside the bow
  const W = (y, ang, extra = 0) => { const r = rad(y) + extra; return new THREE.Vector3(cx(y) + Math.cos(ang) * r, y, cz(y) + Math.sin(ang) * r); };   // round it
  const coil = (y0, y1, a0, turns, n) => Array.from({ length: n }, (_, k) => W(y0 + (y1 - y0) * k / (n - 1), a0 + turns * Math.PI * 2 * k / (n - 1), 0.004 * k));

  const paths = [
    // the top tip: a coil round the curl, then a streamer out to the right
    [...coil(0.94, 0.78, -1.2, 1.3, 9), P(0.17, 0.82, 0.03), P(0.29, 0.89, -0.02), P(0.39, 0.86, 0.02), P(0.43, 0.78, 0.0)],
    // the upper limb: a pair swept across the front and out, curling down
    [P(-0.17, 0.43, 0.02), P(-0.07, 0.38, 0.06), W(0.33, Math.PI / 2, 0.006), P(0.1, 0.3, 0.05), P(0.24, 0.29, 0.0), P(0.36, 0.25, -0.04), P(0.42, 0.17, -0.02), P(0.4, 0.09, 0.03), P(0.33, 0.06, 0.04)],
    [P(-0.13, 0.37, -0.01), P(-0.05, 0.32, 0.05), W(0.27, Math.PI / 2, 0.012), P(0.1, 0.24, 0.04), P(0.22, 0.22, -0.01), P(0.31, 0.18, -0.03), P(0.35, 0.1, 0.0), P(0.31, 0.03, 0.03)],
    // the grip: a small loop round it
    [...coil(0.12, -0.06, 1.6, 1.15, 8), P(0.15, -0.1, 0.03), P(0.24, -0.07, 0.04)],
    // the lower limb: a pair swept down and out
    [P(-0.13, -0.05, 0.03), P(-0.04, -0.11, 0.06), W(-0.16, Math.PI / 2, 0.006), P(0.12, -0.21, 0.04), P(0.25, -0.27, 0.0), P(0.33, -0.37, -0.03), P(0.34, -0.49, 0.0), P(0.29, -0.57, 0.03)],
    [P(-0.09, -0.11, 0.0), P(-0.02, -0.17, 0.05), W(-0.22, Math.PI / 2, 0.012), P(0.13, -0.28, 0.03), P(0.23, -0.35, -0.01), P(0.28, -0.45, -0.02), P(0.26, -0.54, 0.02)],
    // the bottom tip: a coil round the curl, then a streamer down and back
    [...coil(-0.94, -0.78, 1.2, -1.3, 9), P(0.1, -0.85, 0.04), P(0.02, -0.95, 0.02), P(-0.12, -1.01, -0.02), P(-0.21, -1.05, 0.0)],
  ];
  const SEG = PHONE ? 90 : 150, sp = [], sd_ = [], ss = [];
  paths.forEach((cp, ri) => {
    const curve = new THREE.CatmullRomCurve3(cp, false, "centripetal");
    const n = SEG + 1, pos = new Float32Array(n * 6), tan = new Float32Array(n * 6), side = new Float32Array(n * 6), s = new Float32Array(n * 2), edge = new Float32Array(n * 2), ph = new Float32Array(n * 2), idx = [];
    let sd = null;
    for (let i = 0; i < n; i++) {
      const u = i / SEG, p = curve.getPointAt(u), tg = curve.getTangentAt(u).normalize();
      // the side vector carried along the curve (parallel transport), so the ribbon does not flip
      if (!sd) { sd = new THREE.Vector3(0, 0, 1).cross(tg); if (sd.lengthSq() < 1e-4) sd.set(1, 0, 0).cross(tg); sd.normalize(); }
      else sd.sub(tg.clone().multiplyScalar(sd.dot(tg))).normalize();
      for (let k = 0; k < 2; k++) { const j = i * 2 + k;
        pos.set([p.x, p.y, p.z], j * 3); tan.set([tg.x, tg.y, tg.z], j * 3); side.set([sd.x, sd.y, sd.z], j * 3);
        s[j] = u; edge[j] = k ? 1 : -1; ph[j] = ri * 1.37 + 0.4; }
      if (i < SEG) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("aTan", new THREE.BufferAttribute(tan, 3)); g.setAttribute("aSide", new THREE.BufferAttribute(side, 3));
    g.setAttribute("aS", new THREE.BufferAttribute(s, 1)); g.setAttribute("aEdge", new THREE.BufferAttribute(edge, 1)); g.setAttribute("aPh", new THREE.BufferAttribute(ph, 1)); g.setIndex(idx);
    const m = new THREE.Mesh(g, ribbonMat); m.frustumCulled = false; m.renderOrder = 3; ribbons.add(m);
    const h = new THREE.Mesh(g, haloMat); h.frustumCulled = false; h.renderOrder = 2; ribbons.add(h);
    // sparks: points along the outer two thirds, each drifting off sideways from the ribbon
    const k = PHONE ? 30 : 70;
    for (let i = 0; i < k; i++) { const u = 0.25 + 0.7 * Math.random(), p = curve.getPointAt(u), tg = curve.getTangentAt(u);
      const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).cross(tg).normalize();
      sp.push(p.x, p.y, p.z); sd_.push(dir.x, dir.y, dir.z); ss.push(Math.random()); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(sp, 3)); g.setAttribute("aDir", new THREE.Float32BufferAttribute(sd_, 3)); g.setAttribute("aSeed", new THREE.Float32BufferAttribute(ss, 1));
  const sparks = new THREE.Points(g, sparkMat); sparks.frustumCulled = false; sparks.renderOrder = 4; ribbons.add(sparks);
}
const RIBBONS = Q.get("ribbons") !== "0";
let ribbonT = -1;

// ---------------- the camera script: cues pinned to the sections ----------------
// az: degrees round the bow (0 = its side, -90 = behind the archer), el: degrees up, fit: metres of bow to fill the screen's height, side: shift on screen (share of width)
const SHOTS = {
  hero:   { tx: 0.0,  ty: 0.0,  az: 8,   el: 3,  fit: 2.25, side: 0.2 },
  close:  { tx: 0.06, ty: 0.3, az: 24,  el: 8, fit: 0.75, side: -0.2 },
  string: { tx: -0.1, ty: 0.0,  az: 62,  el: 5,  fit: 2.15, side: 0.2 },
  draw:   { tx: -0.12, ty: -0.22, az: -58, el: 7,  fit: 2.55, side: 0.0 },
  around: { tx: 0.0,  ty: 0.0,  az: 168, el: 14, fit: 2.35, side: -0.18 },
  gone:   { tx: 0.0,  ty: 0.0,  az: 0,   el: 2,  fit: 2.6,  side: 0.18 },
};
const secs = [...document.querySelectorAll("main > section")];
let anchors = [];
function measure() {
  anchors = [];
  for (const s of secs) {
    const top = s.getBoundingClientRect().top + scrollY, h = s.offsetHeight, shot = SHOTS[s.dataset.shot];
    if (s.id === "draw") { anchors.push({ y: top, shot, id: "draw" }); anchors.push({ y: top + h - innerHeight, shot, id: "draw" }); }
    else anchors.push({ y: top + h / 2 - innerHeight / 2, shot, id: s.dataset.shot });
  }
}
const ease = (t) => t * t * (3 - 2 * t);
function shotAt(y) {
  if (y <= anchors[0].y) return { ...anchors[0].shot, at: 0 };
  for (let i = 0; i < anchors.length - 1; i++) {
    const a = anchors[i], b = anchors[i + 1];
    if (y <= b.y) {
      const t = ease((y - a.y) / Math.max(1, b.y - a.y)), o = {};
      for (const k in a.shot) o[k] = a.shot[k] + (b.shot[k] - a.shot[k]) * t;
      return { ...o, at: i + t };
    }
  }
  return { ...anchors[anchors.length - 1].shot, at: anchors.length - 1 };
}
const cam = { tx: 0, ty: 0, az: 8, el: 3, fit: 2.25, side: 0.2 };
function applyCamera(dt, shake) {
  const s = shotAt(scrollY), k = REDUCED ? 1 : 1 - Math.exp(-dt * 3.2);
  if (fireCam > 0.001) { s.tx += fireCam * 5.2; s.ty += fireCam * 0.3; s.fit += fireCam * 5.5; s.az += fireCam * 14; s.el += fireCam * 4; s.side = s.side * (1 - fireCam); }
  for (const n in cam) cam[n] += (s[n] - cam[n]) * k;
  // frame by size, not distance: the same cue fills a phone and a monitor the same way (the narrower side wins)
  const vf = THREE.MathUtils.degToRad(camera.fov), aspect = camera.aspect;
  const fitH = cam.fit, fitW = cam.fit * 0.55;
  const dist = Math.max(fitH / (2 * Math.tan(vf / 2)), fitW / (2 * Math.tan(vf / 2) * aspect)) * 1.04;
  const az = THREE.MathUtils.degToRad(cam.az + pointer.x * 6), el = THREE.MathUtils.degToRad(cam.el + pointer.y * 4);
  const t = new THREE.Vector3(cam.tx, cam.ty, 0);
  camera.position.set(t.x + Math.sin(az) * Math.cos(el) * dist, t.y + Math.sin(el) * dist, t.z + Math.cos(az) * Math.cos(el) * dist);
  if (shake > 0) camera.position.add(new THREE.Vector3((Math.random() - 0.5), (Math.random() - 0.5), 0).multiplyScalar(shake * 0.03));
  camera.lookAt(t);
  const W = innerWidth, H = innerHeight, sideK = W < 700 ? 0 : cam.side;
  camera.setViewOffset(W, H, -sideK * W, 0, W, H);
  return s.at;
}

// ---------------- pointer: leans the camera a little and turns the studio ----------------
const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") { pointer.tx = e.clientX / innerWidth * 2 - 1; pointer.ty = -(e.clientY / innerHeight * 2 - 1); } }, { passive: true });

// ---------------- sound (Web Audio, made in code: no audio files) ----------------
const soundBtn = document.getElementById("soundBtn");
let ac = null, master = null, soundOn = false, soundChosen = false, scream = null;
function audio() {
  if (ac) return ac;
  ac = new (window.AudioContext || window.webkitAudioContext)();
  const comp = ac.createDynamicsCompressor(); comp.connect(ac.destination);
  master = ac.createGain(); master.gain.value = 0; master.connect(comp);
  return ac;
}
function noiseBuf() { const b = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; }
let NB = null;
function setSound(on, chosen) {
  soundOn = on; if (chosen) soundChosen = true;
  soundBtn.setAttribute("aria-pressed", on ? "true" : "false"); soundBtn.textContent = on ? "Sound on" : "Sound off";
  if (on) { audio(); ac.resume(); master.gain.setTargetAtTime(0.85, ac.currentTime, 0.2); } else if (ac) master.gain.setTargetAtTime(0, ac.currentTime, 0.1);
}
soundBtn.addEventListener("click", () => setSound(!soundOn, true));
function breath() {             // "a sound like a held breath"
  if (!soundOn) return; NB = NB || noiseBuf();
  const t = ac.currentTime, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = NB; f.type = "bandpass"; f.frequency.setValueAtTime(700, t); f.frequency.linearRampToValueAtTime(1300, t + 0.9); f.Q.value = 0.8;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.35, t + 0.45); g.gain.linearRampToValueAtTime(0.0, t + 1.5);
  s.connect(f).connect(g).connect(master); s.start(t); s.stop(t + 1.6);
}
function screamStart() {        // "a long rising shriek like wire drawn across the sky, and it rose with the draw"
  if (!soundOn || scream) return; NB = NB || noiseBuf();
  const t = ac.currentTime, g = ac.createGain(); g.gain.value = 0; g.connect(master);
  const o1 = ac.createOscillator(), o2 = ac.createOscillator(), bp = ac.createBiquadFilter(), ns = ac.createBufferSource(), nf = ac.createBiquadFilter(), ng = ac.createGain();
  o1.type = "sawtooth"; o2.type = "sine"; bp.type = "bandpass"; bp.Q.value = 9; o1.frequency.value = 320; o2.frequency.value = 641;
  ns.buffer = NB; ns.loop = true; nf.type = "bandpass"; nf.Q.value = 14; nf.frequency.value = 1400; ng.gain.value = 0.5;
  o1.connect(bp); o2.connect(bp); bp.connect(g); ns.connect(nf).connect(ng).connect(g);
  const drone = ac.createOscillator(), dg = ac.createGain(); drone.type = "sine"; drone.frequency.value = 46; dg.gain.value = 0; drone.connect(dg).connect(master);
  [o1, o2, ns, drone].forEach((o) => o.start(t));
  scream = { g, o1, o2, bp, nf, dg, all: [o1, o2, ns, drone] };
}
function screamSet(d) {
  if (!scream) return; const t = ac.currentTime, f = 300 + d * d * 2300;
  scream.o1.frequency.setTargetAtTime(f, t, 0.05); scream.o2.frequency.setTargetAtTime(f * 2.003, t, 0.05); scream.bp.frequency.setTargetAtTime(f * 1.5, t, 0.05); scream.nf.frequency.setTargetAtTime(f * 3, t, 0.05);
  scream.g.gain.setTargetAtTime(0.16 * Math.pow(d, 1.4), t, 0.06); scream.dg.gain.setTargetAtTime(0.5 * d, t, 0.1);
}
function screamStop(fired) {
  if (!scream) return; const t = ac.currentTime, s = scream; scream = null;
  if (fired) { s.o1.frequency.setTargetAtTime(4200, t, 0.15); s.o2.frequency.setTargetAtTime(8400, t, 0.15); s.bp.frequency.setTargetAtTime(6000, t, 0.15); s.g.gain.setTargetAtTime(0.0, t + 0.15, 0.35); }
  else s.g.gain.setTargetAtTime(0, t, 0.12);
  s.dg.gain.setTargetAtTime(0, t, 0.2); s.all.forEach((o) => o.stop(t + 2.5));
}
function boom() {
  if (!soundOn) return; NB = NB || noiseBuf();
  const t = ac.currentTime;
  const o = ac.createOscillator(), g = ac.createGain(); o.type = "sine"; o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(28, t + 1.4);
  g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 1.8); o.connect(g).connect(master); o.start(t); o.stop(t + 1.9);
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g2 = ac.createGain(); s.buffer = NB; f.type = "highpass"; f.frequency.setValueAtTime(5000, t); f.frequency.exponentialRampToValueAtTime(300, t + 0.5);
  g2.gain.setValueAtTime(0.6, t); g2.gain.exponentialRampToValueAtTime(0.001, t + 0.7); s.connect(f).connect(g2).connect(master); s.start(t); s.stop(t + 0.8);
}

// ---------------- the draw: a hold with a progress ring ----------------
const holdBtn = document.getElementById("hold"), ringEl = document.getElementById("ring"), holdTxt = document.getElementById("holdTxt"), hint = document.getElementById("hint"), after = document.getElementById("after");
const RING_LEN = 389.6;
let holding = false, draw = Q.has("draw") ? +Q.get("draw") : 0, fired = -1, fireT = 0;
function whump() {               // the returning edge, a low pressure thump
  if (!soundOn) return; NB = NB || noiseBuf();
  const t = ac.currentTime, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = NB; f.type = "lowpass"; f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(70, t + 1.2);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.8, t + 0.04); g.gain.exponentialRampToValueAtTime(0.001, t + 1.4);
  s.connect(f).connect(g).connect(master); s.start(t); s.stop(t + 1.5);
}
function holdStart(e) {
  e.preventDefault(); if (fired >= 0 && fireT < 3.2) return;
  holding = true; holdBtn.setPointerCapture?.(e.pointerId);
  if (!soundChosen && !soundOn) setSound(true, false);   // the same gesture turns the sound on (browsers allow audio only after one)
  if (ac) ac.resume(); screamStart(); hint.textContent = "Keep holding…"; after.classList.remove("in"); fired = -1;
}
function holdEnd() {
  if (!holding) return; holding = false;
  if (draw >= 0.96) { fire(); } else { screamStop(false); hint.textContent = draw > 0.15 ? "Not yet. Hold until the ring is full." : "Press and hold. Let go when the ring is full."; }
}
holdBtn.addEventListener("pointerdown", holdStart);
addEventListener("pointerup", holdEnd); addEventListener("pointercancel", holdEnd);
holdBtn.addEventListener("contextmenu", (e) => e.preventDefault());
holdBtn.addEventListener("keydown", (e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) holdStart(e); });
holdBtn.addEventListener("keyup", (e) => { if (e.key === " " || e.key === "Enter") holdEnd(); });
function fire() {
  fired = 0; fireT = 0; waveHit = false; screamStop(true); boom(); slow = 0.0;
  hint.textContent = ""; setTimeout(() => after.classList.add("in"), 1400);
  setTimeout(() => { if (!holding) hint.textContent = "Hold again to draw again."; }, 4200);
}

// ---------------- loading ----------------
const draco = new DRACOLoader().setDecoderPath("https://cdn.jsdelivr.net/npm/three@0.186.1/examples/jsm/libs/draco/gltf/");
// the site loads the Draco file (0.9 MB); a host that blocks the decoder's download (the claude.ai preview) sets window.DV_PLAIN and gets the plain one (5.3 MB)
const GLB = HD ? (window.DV_PLAIN ? "hd/void_bow_hd.gltf.json" : "hd/void_bow_hd.glb") : window.DV_PLAIN ? "void_bow_hero.gltf.json" : "void_bow_hero.glb";
new GLTFLoader().setDRACOLoader(draco).load(GLB, async (g) => {
  bow = g.scene;
  bow.traverse((o) => { if (o.isMesh) { const map = o.material.map; if (map) { map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = renderer.capabilities.getMaxAnisotropy(); } o.material = bowMat = bowMaterial(map); } });
  scene.add(bow);
  if (RIBBONS) buildRibbons(bow);
  resize(); measure();
  try { await renderer.compileAsync(scene, camera); } catch (e) {}
  root.classList.add("loaded");
  formStart = clock.elapsedTime;
}, undefined, () => { root.classList.add("no-gl", "loaded"); });

// ---------------- reveals, driven by scroll position ----------------
const reveals = [...document.querySelectorAll(".reveal")];
function doReveals() { const lim = innerHeight * 0.86; for (const r of reveals) if (!r.classList.contains("in") && r.getBoundingClientRect().top < lim) r.classList.add("in"); }

// ---------------- size and adaptive quality ----------------
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); composer.setPixelRatio(dpr); composer.setSize(w, h);
  bloom.resolution.set(w * dpr * 0.5, h * dpr * 0.5);
  camera.aspect = w / h; camera.updateProjectionMatrix(); dust.uniforms.uPx.value = dpr * 2.0;
}
addEventListener("resize", () => { resize(); measure(); });
let fpsAcc = 0, fpsN = 0, fpsT = 0, fps = 60;
function govern(dt) {
  fpsAcc += dt; fpsN++;
  if (fpsAcc < 2) return;
  fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0;
  if (fps < 40 && !Q.has("q") && document.visibilityState === "visible" && clock.elapsedTime > 6) {
    if (dpr > 1.01) { dpr = Math.max(1, dpr - 0.25); resize(); }
    else if (level > 0) { level = 0; }
  }
}

// ---------------- one clock ----------------
const clock = new THREE.Clock();
let t = 0, slow = 1, formStart = -1, stringOn = 0, stringShown = false, lastAt = 0;
function frame() {
  requestAnimationFrame(frame);
  const raw = Math.min(clock.getDelta(), 0.05);
  slow += (1 - slow) * (1 - Math.exp(-raw * 1.6));              // after the shot, time comes back slowly (one multiply)
  const ts = (holding ? 1 - 0.6 * draw : 1) * (0.08 + 0.92 * slow);
  const dt = raw * ts;
  t += REDUCED ? 0 : dt;
  pointer.x += (pointer.tx - pointer.x) * (1 - Math.exp(-raw * 3)); pointer.y += (pointer.ty - pointer.y) * (1 - Math.exp(-raw * 3));
  govern(raw);
  doReveals();
  if (!bow) { composer.render(); return; }

  // forming: on load from the grip outward; in the last section it goes again
  const at = lastAt;
  let form = formStart < 0 ? 0 : REDUCED ? 1 : Math.min(1, (clock.elapsedTime - formStart) / 2.6);
  const goneA = anchors.findIndex((a) => a.id === "gone");
  if (goneA > 0 && at > goneA - 0.85) form *= 1 - ease(Math.min(1, Math.max(0, (at - (goneA - 0.85)) / 0.75)));
  U.uForm.value = form; bow.visible = form > 0.03;

  // the string comes into being once the reader reaches its section
  const strA_ = anchors.findIndex((a) => a.id === "string");
  const wantString = form > 0.98 && at > strA_ - 0.35;
  if (wantString && !stringShown) { stringShown = true; breath(); }
  if (!wantString) stringShown = false;
  stringOn += ((wantString ? 1 : 0) - stringOn) * (1 - Math.exp(-raw * (wantString ? 2.2 : 6)));

  // the draw
  if (!Q.has("draw")) {
    if (holding) draw = Math.min(1, draw + raw / 1.7);
    else if (fired >= 0) draw = Math.max(0, draw - raw * 9);
    else draw += (0 - draw) * (1 - Math.exp(-raw * 5));
  }
  const d = ease(draw);
  screamSet(d);
  ringEl.setAttribute("stroke-dashoffset", (RING_LEN * (1 - draw)).toFixed(1));
  holdTxt.textContent = draw >= 0.96 && holding ? "Let go" : "Hold to draw";

  nock.set(TOP.x - d * DRAW_LEN, (TOP.y + BOT.y) / 2, 0);
  placeSeg(strA, TOP, nock); placeSeg(strB, nock, BOT);
  strMat.opacity = stringOn * (0.55 + 0.45 * d) * (form > 0.97 ? 1 : 0);
  U.uVein.value = 2.4 + d * 3.2 + (fired >= 0 ? Math.max(0, 3 - fireT * 2) * 2 : 0) + kick * 5;
  U.uFlow.value = 1 + d * 2.5;

  // the arrow: light falls inward to a point between the fingers, the point lengthens forward through the grip inside a trembling sheath
  const gathK = Math.min(1, d / 0.35), len = Math.max(0, (d - 0.3) / 0.7) * (GRIP_X - nock.x + 0.25);
  GU.uC.value.copy(nock);
  let heat = 0;
  if (fired < 0) {
    GU.uA.value = Math.min(1, d * 4) * (holding ? 0.55 : 0.25);
    nockGlow.visible = d > 0.01; nockGlow.position.copy(nock); nockGlow.scale.setScalar(0.03 + gathK * 0.09 * (1 + 0.12 * Math.sin(t * 47)));
    arrow.visible = len > 0.005; const aw = 0.006 + 0.005 * d; arrow.scale.set(aw, Math.max(0.001, len), aw); arrow.position.set(nock.x + len / 2, nock.y, 0);
    arrowMat.uniforms.uA.value = 1; arrowMat.uniforms.uHot.value = 3.5 + d * 3;
    sheath.visible = len > 0.05; const sw = 0.028 + 0.022 * d; sheath.scale.set(sw, len + 0.12, sw); sheath.position.set(nock.x + len / 2 + 0.04, nock.y, 0);
    sheathMat.uniforms.uA.value = Math.max(0, d - 0.35) * 1.5;
    arrowLight.intensity = d * 0.6; arrowLight.position.copy(nock).x += len * 0.6;
    thread.visible = shock.visible = debris.visible = releaseFlash.visible = impactFlash.visible = impactGold.visible = false;
    heat = d;
  } else {
    fireT = Q.has("fireT") ? +Q.get("fireT") : fireT + raw; fired = fireT;
    GU.uA.value = 0; nockGlow.visible = false; sheath.visible = false;
    // released: gone before the eye can follow ("He did not see the arrow leave. Nobody did.")
    const head = nock.x + 0.3 + fireT * fireT * ARROW_V;
    arrow.visible = fireT < T_HIT; arrow.scale.set(0.012, 2.2, 0.012); arrow.position.set(Math.min(head, IMPACT_X) - 1.1, nock.y, 0); arrowMat.uniforms.uHot.value = 7;
    const rf = Math.max(0, 1 - fireT / 0.4);
    releaseFlash.visible = rf > 0; releaseFlash.position.set(GRIP_X + 0.05, nock.y, 0); releaseFlash.scale.setScalar(0.25 + 1.1 * (1 - rf)); releaseFlash.material.opacity = rf * rf;
    // the thread: "a thread of violet so straight it did not look like motion", from the grip to wherever the arrow has got to
    const far = Math.min(head, 220), from = GRIP_X + 0.02, tl = Math.max(0.01, far - from), tk = Math.max(0, 1 - fireT / 3.6);
    thread.visible = tk > 0; thread.scale.set(0.0035 + 0.006 * tk * tk, tl, 0.0035 + 0.006 * tk * tk); thread.position.set(from + tl / 2, nock.y, 0);
    threadMat.uniforms.uA.value = Math.min(1, fireT * 40) * Math.pow(tk, 1.4); threadMat.uniforms.uHot.value = 4;
    arrowLight.intensity = Math.max(0, 1.4 - fireT * 4); arrowLight.position.set(GRIP_X + 0.3, nock.y, 0);
    // the ring opens at the point of impact in every direction at once
    const s = fireT - T_HIT;
    if (s > 0) {
      const R = waveR(s), hit = shock.position.set(IMPACT_X, nock.y, 0), camD = camera.position.distanceTo(hit);
      shock.visible = true; shock.scale.setScalar(Math.max(0.05, R));
      shockMat.uniforms.uA.value = Math.min(1, s * 8) * Math.max(0, 1 - s / 3.4) * sm(camD * 1.02, camD * 0.7, R);
      shockMat.uniforms.uThin.value = Math.min(1, R / 7);
      const fl = Math.max(0, 1 - s / 0.45);
      impactFlash.visible = impactGold.visible = fl > 0; impactFlash.position.copy(hit); impactGold.position.copy(hit);
      impactFlash.scale.setScalar(1.2 + s * 5); impactFlash.material.opacity = fl * fl * fl; impactGold.scale.setScalar(0.8 + s * 4); impactGold.material.opacity = fl * fl * 0.5;
      debris.visible = s < 2.4; DU.uTime.value = s; DU.uC.value.copy(hit); DU.uPx.value = dpr * (innerHeight / 900);
      // the returning edge reaches the bow and divides around it
      if (R >= IMPACT_X - GRIP_X - 0.4 && !waveHit) { waveHit = true; kick = 1; whump(); }
      // the wave bends the light it passes through (screen space)
      const ndc = hit.clone().project(camera), up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
      const edge = hit.clone().addScaledVector(up, R).project(camera);
      if (ndc.z < 1 && R < camD * 1.05) {
        DS.uC.value.set(ndc.x * 0.5 + 0.5, ndc.y * 0.5 + 0.5); DS.uR.value = Math.abs(edge.y - ndc.y) * 0.5;
        DS.uW.value = 0.02 + DS.uR.value * 0.06; DS.uAmt.value = 0.05 * Math.min(1, s * 6) * Math.max(0, 1 - s / 3) * sm(camD * 1.05, camD * 0.6, R);
      } else DS.uAmt.value = 0;
    }
    if (fireT > 4.5) { fired = -1; waveHit = false; arrow.visible = thread.visible = shock.visible = debris.visible = false; releaseFlash.visible = impactFlash.visible = impactGold.visible = false; DS.uAmt.value = 0; }
  }
  if (fired < 0) DS.uAmt.value = 0;
  // heat shimmer round the drawn arrow
  if (heat > 0.2) { const m = nock.clone(); m.x += len * 0.5; const p = m.project(camera); DS.uH.value.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5); DS.uHA.value = (heat - 0.2) * 0.0035; DS.uHR.value = 0.07 + heat * 0.05; }
  else DS.uHA.value = 0;
  DS.uAsp.value = innerWidth / innerHeight; DS.uTime.value = t; distort.enabled = DS.uAmt.value > 0 || DS.uHA.value > 0;
  kick *= Math.exp(-raw * 2.6);
  fireCam += ((fired >= 0 && fireT < 4.0 ? 1 : 0) - fireCam) * (1 - Math.exp(-raw * (fired >= 0 ? 2.2 : 1.0)));

  const shake = REDUCED ? 0 : (holding ? Math.max(0, d - 0.7) * 0.6 : 0) + (fired >= 0 ? Math.max(0, 0.5 - fireT) * 2.4 : 0) + kick * 1.1;
  lastAt = applyCamera(raw, shake);
  scene.environmentRotation.set(pointer.y * 0.45, -pointer.x * 0.8 + t * 0.02, 0);
  bloom.strength = 0.7 + d * 0.5 + (fired >= 0 ? Math.max(0, 0.9 - fireT) * 0.8 : 0) + kick * 0.4;
  bloom.enabled = level > 0;
  // the ribbons unfurl once the bow has formed, burn brighter and fly tighter with the draw, blow out at the shot, and go with the bow
  if (form >= 0.999 && ribbonT < 0) ribbonT = clock.elapsedTime;
  if (form < 0.5) ribbonT = -1;
  const shotK = fired >= 0 ? Math.max(0, 1 - fireT / 2.5) : 0;
  RU.uGrow.value = ribbonT < 0 ? 0 : REDUCED ? 1.1 : Math.min(1.1, (clock.elapsedTime - ribbonT) / 1.8);
  RU.uOn.value = Math.min(1, form * 1.2);
  RU.uHot.value = 2.2 + d * 1.3 + shotK * 2.2;            // brighter, never white: past about 5 the bloom swallows the bow
  RU.uWild.value = 1 - d * 0.55 + shotK * 1.2 + kick * 4;          // the returning edge whips them
  RU.uW.value = 0.021 * (1 + d * 0.35 + shotK * 0.8);
  ribbons.visible = RU.uOn.value > 0.01 && RU.uGrow.value > 0;
  SPU.uOn.value = RU.uOn.value * Math.min(1, Math.max(0, RU.uGrow.value - 0.6) * 2); SPU.uPx.value = dpr * (innerHeight / 900);
  for (const l of ribbonLights) {
    const on = ribbons.visible ? RU.uOn.value * Math.min(1, RU.uGrow.value) : 0;
    l.intensity = on * (0.03 + 0.025 * RU.uHot.value);
    if (ribbonCentre) { const y = l.userData.y, a = t * 0.9 + l.userData.ph, r = ribbonCentre.rad(y) + 0.05;
      l.position.set(ribbonCentre.cx(y) + Math.cos(a) * r, y + Math.sin(a * 0.7) * 0.05, ribbonCentre.cz(y) + Math.sin(a) * r); }
  }
  U.uTime.value = t; dust.uniforms.uTime.value = t; grain.uniforms.uTime.value = t;
  composer.render();
  if (root.classList.contains("show-perf")) document.getElementById("perf").textContent = `${fps.toFixed(0)} fps · dpr ${dpr.toFixed(2)} · level ${level} · draw ${draw.toFixed(2)}`;
}
resize(); measure(); requestAnimationFrame(frame);
window.DVBow = { get draw() { return draw; }, set draw(v) { draw = v; }, fire, U, RU, ribbons, cam, get fps() { return fps; }, measure };
