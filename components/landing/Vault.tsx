"use client";
// The landing page's one 3D scene: a vault door ringed by a week of hours (168 bars) with three locks.
// One continuous timeline T, read from the scroll position, drives every channel (camera, explode,
// locks, door, slice), so scenes flow into each other instead of switching:
//   0 hero · 1 the spike · 2→3 how it works (the vault comes apart, watches a week, locks, closes, opens)
//   3 proof (the vault rises out of frame and stops rendering) · 6 close (it comes back, open).
// No prices anywhere: bars are hours, not a chart.
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smoother = (t: number) => { t = clamp(t); return t * t * t * (t * (t * 6 - 15) + 10); };
const expoOut = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
type Keys = [number, number][];
/** A keyframe track: eased (smootherstep) between keys, so motion settles on every key. */
const at = (keys: Keys, T: number) => {
  if (T <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [t1, v1] = keys[i];
    if (T <= t1) { const [t0, v0] = keys[i - 1]; return v0 + (v1 - v0) * smoother((T - t0) / Math.max(1e-6, t1 - t0)); }
  }
  return keys[keys.length - 1][1];
};

const HOURS = 168;
const SPIKE_AT = 22;
const R = 2;
const LOCK_R = [1.72, 1.3, 0.88];
const SCENE_T: Record<string, number> = { hero: 0, spike: 1, how: 2, proof: 3.4, agent: 4, chain: 5, close: 6 };

// ---- The timeline. Every channel is a function of T. ----
const K = {
  dist: [[0, 13.2], [0.9, 13], [1.12, 11.8], [1.5, 12], [1.95, 13.6], [2.15, 17.2], [2.22, 17], [2.44, 15.6], [2.5, 13.6], [2.66, 13.6], [2.72, 14], [2.82, 14.4], [2.92, 13.8], [3.0, 14.6], [6, 16]] as Keys,
  yaw: [[0, -0.52], [1, -0.42], [1.15, -0.3], [1.95, -0.42], [2.15, -0.9], [2.22, -0.88], [2.44, -0.74], [2.5, -0.72], [2.66, -0.62], [2.74, -0.38], [2.82, -0.26], [3.0, -0.34], [6, -0.46]] as Keys,
  pitch: [[0, -0.07], [1.15, 0.06], [1.95, 0.02], [2.15, 0.17], [2.44, 0.12], [2.7, 0.06], [3.0, 0.02], [6, -0.05]] as Keys,
  tx: [[0, 0], [0.94, 0], [1.12, 0.9], [1.5, 0.9], [1.95, 0], [2.86, 0], [3.0, 0.35], [6, 0.25]] as Keys,
  ty: [[0, 0], [0.94, 0], [1.12, 1.0], [1.5, 1.0], [1.95, 0], [2.44, 0], [2.5, 0.85], [2.58, 0.6], [2.66, 0.4], [2.74, 0], [6, 0]] as Keys,
  tz: [[0, 0], [2.0, 0], [2.15, 2.7], [2.44, 2.7], [2.5, 2.37], [2.58, 3.37], [2.66, 4.37], [2.74, 2.2], [2.82, 0.2], [3.0, 0.7], [6, 0.6]] as Keys,
  laneX: [[0, 0.2], [0.9, 0.2], [1.12, 0.22], [1.5, 0.22], [1.95, 0.2], [2.15, 0.25], [2.44, 0.25], [2.5, 0.27], [2.66, 0.27], [2.84, 0.23], [3.0, 0.21], [6, 0.25]] as Keys,
  explode: [[2.0, 0], [2.15, 1], [2.72, 1], [2.82, 0]] as Keys,
  fill: [[2.18, 0], [2.45, 1]] as Keys,
  spike: [[0.92, 0], [1.06, 1], [1.42, 1], [1.62, 0]] as Keys,
  flash: [[0.95, 0], [1.06, 1.6], [1.16, 0.5], [1.42, 0.4], [1.62, 0]] as Keys,
  turn: [[2.81, 0], [2.87, 1]] as Keys,
  door: [[2.86, 0], [2.97, 1]] as Keys,
  slice: [[2.91, 0], [3.02, 1]] as Keys,
  presence: [[0, 1], [3.0, 1], [3.32, 0], [5.82, 0], [6.0, 1]] as Keys,
};
const lockKeys = (i: number): Keys => [[2.47 + 0.08 * i, 0], [2.53 + 0.08 * i, 1]];
const STEP_AT = [2.0, 2.2, 2.46, 2.72, 3.0];
/** Reduced motion: the vault rests in one state per beat instead of scrubbing. */
function restT(T: number) {
  if (T < 0.6) return 0;
  if (T < 1.85) return 1.25;
  if (T < 2.0) return 1.95;
  if (T < 2.2) return 2.16;
  if (T < 2.46) return 2.45;
  if (T < 2.72) return 2.7;
  if (T < 3.17) return 3.0;
  if (T < 5.9) return 4;
  return 6;
}

// Stage colour (oklch(0.145 0.006 255)) as linear RGB, pre-inverted through ACES so the rendered
// background lands exactly on the page's CSS background.
function stageLinear(): [number, number, number] {
  const L = 0.145, C = 0.006, h = (255 * Math.PI) / 180;
  const a = C * Math.cos(h), b = C * Math.sin(h);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const tgt = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  const aces = (c: number[]) => {
    const v = c.map((x) => x / 0.6);
    const i = [0.59719 * v[0] + 0.35458 * v[1] + 0.04823 * v[2], 0.076 * v[0] + 0.90834 * v[1] + 0.01566 * v[2], 0.0284 * v[0] + 0.13383 * v[1] + 0.83777 * v[2]];
    const f = i.map((x) => (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.432951) + 0.238081));
    return [1.60475 * f[0] - 0.53108 * f[1] - 0.07367 * f[2], -0.10208 * f[0] + 1.10813 * f[1] - 0.00605 * f[2], -0.00327 * f[0] - 0.07276 * f[1] + 1.07602 * f[2]];
  };
  let x = [...tgt];
  for (let k = 0; k < 40; k++) { const y = aces(x); x = x.map((xi, j) => Math.max(1e-5, xi * (tgt[j] / Math.max(1e-6, y[j])))); }
  return [x[0], x[1], x[2]];
}

function brushedTexture(size = 512) {
  const c = document.createElement("canvas"); c.width = c.height = size;
  const x = c.getContext("2d")!;
  x.fillStyle = "#c4c4c4"; x.fillRect(0, 0, size, size);
  for (let r = 1; r < size * 0.72; r += 0.75) {
    const v = (140 + Math.random() * 115) | 0;
    x.strokeStyle = `rgba(${v},${v},${v},0.38)`; x.lineWidth = 0.9;
    x.beginPath(); x.arc(size / 2, size / 2, r, 0, Math.PI * 2); x.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8;
  return t;
}
function radialTexture(stops: [number, string][], size = 256) {
  const c = document.createElement("canvas"); c.width = c.height = size;
  const x = c.getContext("2d")!;
  const g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([o, col]) => g.addColorStop(o, col));
  x.fillStyle = g; x.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
/** A machined ring (or disc when ri = 0) with chamfered edges and planar UVs for the turned finish. */
function annulus(ro: number, ri: number, depth: number, bevel = 0.018) {
  const s = new THREE.Shape(); s.absarc(0, 0, ro, 0, Math.PI * 2, false);
  if (ri > 0) { const hole = new THREE.Path(); hole.absarc(0, 0, ri, 0, Math.PI * 2, true); s.holes.push(hole); }
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 128 });
  g.translate(0, 0, -depth / 2);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / (2 * ro) + 0.5, p.getY(i) / (2 * ro) + 0.5);
  return g;
}
/** A quarter of a token disc: the released slice. Centred on its own centroid. */
function quarter(r: number, depth: number) {
  const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(r, 0); s.absarc(0, 0, r, 0, Math.PI / 2, false); s.lineTo(0, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 4, curveSegments: 64 });
  const c = (4 * r) / (3 * Math.PI);
  g.translate(-c, -c, -depth / 2);
  return { g, c };
}
/** A softbox studio for reflections: key top-left, cool rim strip right, warm kicker, floor bounce. */
function studio() {
  const s = new THREE.Scene();
  s.add(new THREE.Mesh(new THREE.BoxGeometry(40, 40, 40), new THREE.MeshBasicMaterial({ color: 0x07080a, side: THREE.BackSide })));
  const panel = (w: number, h: number, col: string, k: number, pos: [number, number, number]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(...pos); m.lookAt(0, 0, 0); s.add(m);
  };
  panel(14, 7, "#fff3e6", 3.4, [-7, 9, 7]);
  panel(2.2, 16, "#cfe0ff", 2.4, [10, 1, -4]);
  panel(16, 1.4, "#ffffff", 1.1, [0, -7, 9]);
  panel(3, 11, "#ffb06a", 1.3, [-11, -1, -3]);
  panel(6, 6, "#ffffff", 0.6, [4, 3, 12]);
  return s;
}

const FinishShader = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) }, uCenter: { value: new THREE.Vector2(0.65, 0.5) }, uGrain: { value: 0.03 } },
  vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime; uniform vec2 uRes; uniform vec2 uCenter; uniform float uGrain; varying vec2 vUv;
    float hash(vec2 p){ p = fract(p * vec2(443.897, 441.423)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      vec2 q = (vUv - uCenter) * vec2(uRes.x / uRes.y, 1.0);
      c.rgb *= mix(0.9, 1.0, smoothstep(1.35, 0.4, length(q)));
      float n = hash(floor(vUv * uRes) + fract(uTime) * 97.0) - 0.5;
      c.rgb += n * uGrain * (0.35 + c.rgb);
      gl_FragColor = c;
    }`,
};

export default function Vault() {
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: "high-performance" });
      if (!renderer.capabilities.isWebGL2) throw new Error("webgl2");
    } catch {
      setFailed(true);
      return;
    }
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.setAttribute("aria-hidden", "true");
    el.appendChild(renderer.domElement);

    const bg = stageLinear();
    const bgColor = new THREE.Color().setRGB(bg[0], bg[1], bg[2], THREE.LinearSRGBColorSpace);
    const scene = new THREE.Scene();
    scene.background = bgColor;
    const fog = new THREE.FogExp2(0x000000, 0.018); fog.color.copy(bgColor); scene.fog = fog;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const studioScene = studio();
    const envTex = pmrem.fromScene(studioScene, 0.02).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 1.05;

    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 120);
    const key = new THREE.DirectionalLight(0xfff0e0, 1.05); key.position.set(-6, 7, 8); scene.add(key);
    const rim = new THREE.DirectionalLight(0xa9c2ff, 0.45); rim.position.set(7, 3, -6); scene.add(rim);

    // ---- Materials ----
    const brushed = brushedTexture();
    const graphite = new THREE.MeshPhysicalMaterial({ color: "#3c424b", metalness: 1, roughness: 0.44, roughnessMap: brushed });
    const steel = new THREE.MeshPhysicalMaterial({ color: "#c3c9d1", metalness: 1, roughness: 0.32, roughnessMap: brushed });
    const polished = new THREE.MeshStandardMaterial({ color: "#dfe3e8", metalness: 1, roughness: 0.16 });
    const groove = new THREE.MeshStandardMaterial({ color: "#0d0f12", metalness: 0.6, roughness: 0.7 });
    const gold = new THREE.MeshPhysicalMaterial({ color: "#e9b35a", metalness: 1, roughness: 0.24, roughnessMap: brushed, clearcoat: 1, clearcoatRoughness: 0.06, emissive: "#6b3c0c", emissiveIntensity: 0.55 });
    const goldDark = new THREE.MeshStandardMaterial({ color: "#7a5220", metalness: 1, roughness: 0.4 });

    // ---- The object ----
    const rig = new THREE.Group(); scene.add(rig);
    const frame = new THREE.Group(); rig.add(frame);
    const dummy = new THREE.Object3D();

    // Studio: a pool of light behind the vault and a soft contact shadow under it.
    const poolTex = radialTexture([[0, "rgba(58,64,74,0.9)"], [0.45, "rgba(34,38,45,0.45)"], [1, "rgba(0,0,0,0)"]]);
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, depthWrite: false, fog: false }));
    pool.position.set(0, 0.3, -4.5); scene.add(pool);
    const shadowTex = radialTexture([[0, "rgba(0,0,0,0.75)"], [0.5, "rgba(0,0,0,0.35)"], [1, "rgba(0,0,0,0)"]]);
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(8, 2.6), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2; shadow.position.set(0, -R - 0.85, 0.2); rig.add(shadow);

    // Frame: a machined collar with dial ticks; the week of hour bars sits outside it.
    frame.add(new THREE.Mesh(annulus(R + 0.44, R + 0.06, 0.52), graphite));
    frame.add(new THREE.Mesh(annulus(R + 0.07, R + 0.01, 0.6, 0.01), polished));
    const ticks = new THREE.InstancedMesh(new THREE.BoxGeometry(0.014, 1, 0.02), groove, 84);
    for (let i = 0; i < 84; i++) {
      const a = (i / 84) * Math.PI * 2, long = i % 7 === 0, len = long ? 0.16 : 0.08;
      dummy.position.set(Math.sin(a) * (R + 0.25), Math.cos(a) * (R + 0.25), 0.29);
      dummy.rotation.set(0, 0, -a); dummy.scale.set(1, len, 1); dummy.updateMatrix(); ticks.setMatrixAt(i, dummy.matrix);
    }
    frame.add(ticks);

    // Interior: a warm well, its back wall, and the locked slices (four quarters of one token).
    const well = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.01, R + 0.01, 1.1, 96, 1, true), new THREE.MeshStandardMaterial({ color: "#1b120b", metalness: 0.4, roughness: 0.75, side: THREE.BackSide }));
    well.rotation.x = Math.PI / 2; well.position.z = -0.55; frame.add(well);
    const backTex = radialTexture([[0, "#ffd7a1"], [0.35, "#d9863a"], [0.75, "#4c240b"], [1, "#120803"]]);
    const backMat = new THREE.MeshBasicMaterial({ map: backTex, color: 0x000000 });
    const back = new THREE.Mesh(new THREE.CircleGeometry(R, 96), backMat); back.position.z = -1.08; frame.add(back);
    const inner = new THREE.PointLight(0xffb366, 0, 10, 1.4); inner.position.set(-0.5, 0.1, -0.55); frame.add(inner);
    const SLICE_R = 0.95, SLICE_D = 0.14;
    const { g: sliceGeo, c: sliceC } = quarter(SLICE_R, SLICE_D);
    const makeSlice = () => {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(sliceGeo, gold));
      for (const rr of [0.48, 0.74]) {
        const arc = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.008, 6, 48, Math.PI / 2), goldDark);
        arc.position.set(-sliceC, -sliceC, SLICE_D / 2 + 0.026); g.add(arc);
      }
      const reeds = new THREE.InstancedMesh(new THREE.BoxGeometry(0.012, 0.02, SLICE_D + 0.03), goldDark, 36);
      for (let i = 0; i < 36; i++) {
        const a = ((i + 0.5) / 36) * (Math.PI / 2);
        dummy.position.set(Math.cos(a) * (SLICE_R + 0.022) - sliceC, Math.sin(a) * (SLICE_R + 0.022) - sliceC, 0);
        dummy.rotation.set(0, 0, a); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); reeds.setMatrixAt(i, dummy.matrix);
      }
      g.add(reeds);
      return g;
    };
    const stack: THREE.Group[] = [];
    for (let k = 0; k < 4; k++) {
      const piv = new THREE.Group(); piv.rotation.z = (k * Math.PI) / 2; piv.position.z = -0.8;
      const s = makeSlice(); s.position.set(sliceC * 1.05, sliceC * 1.05, 0); piv.add(s);
      frame.add(piv); stack.push(s);
    }
    const released = stack[0];
    // A small warm key that finds the released slice once it is out of the vault.
    const sliceKey = new THREE.PointLight(0xfff0dc, 0, 6, 1.6); sliceKey.position.set(-1.2, 0.4, 4.4); frame.add(sliceKey);

    // The week: 168 hour bars around the collar, from 12 o'clock, clockwise.
    const barGeo = new THREE.BoxGeometry(0.036, 1, 0.05); barGeo.translate(0, 0.5, 0);
    const bars = new THREE.InstancedMesh(barGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }), HOURS);
    frame.add(bars);
    const C_DIM = new THREE.Color("#2b3038"), C_HELD = new THREE.Color("#7fdcab").multiplyScalar(1.05);
    const C_HEAD = new THREE.Color("#ffc46b").multiplyScalar(3.2), C_SPIKE = new THREE.Color("#ff5a40").multiplyScalar(7);
    const tmp = new THREE.Color(), tmp2 = new THREE.Color();
    const flashTex = radialTexture([[0, "rgba(255,255,255,1)"], [0.2, "rgba(255,170,140,0.75)"], [0.55, "rgba(255,80,50,0.18)"], [1, "rgba(255,60,40,0)"]]);
    const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, color: 0xffffff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
    frame.add(flash);

    // The door swings on a hinge at its right edge, toward the viewer.
    const hinge = new THREE.Group(); hinge.position.x = R; frame.add(hinge);
    const door = new THREE.Group(); door.position.x = -R; hinge.add(door);
    door.add(new THREE.Mesh(annulus(R - 0.02, 0, 0.38, 0.03), graphite));
    for (const rr of [1.97, 1.53, 1.1, 0.66]) {
      const g = new THREE.Mesh(annulus(rr + 0.006, rr - 0.006, 0.02, 0.002), groove); g.position.z = 0.21; door.add(g);
    }

    // Three locks: machined rings with inner teeth, a key notch and a lamp at the notch.
    const rings: THREE.Group[] = [];
    const lampMats: THREE.MeshBasicMaterial[] = [];
    const angle = [0.9, -1.7, 2.6], speed = [0.12, -0.17, 0.23];
    LOCK_R.forEach((rr) => {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(annulus(rr + 0.085, rr - 0.085, 0.12, 0.014), steel));
      const n = Math.round(rr * 34);
      const teeth = new THREE.InstancedMesh(new THREE.BoxGeometry(0.03, 0.09, 0.09), graphite, n);
      for (let t = 0; t < n; t++) {
        const a = (t / n) * Math.PI * 2;
        dummy.position.set(Math.sin(a) * (rr - 0.12), Math.cos(a) * (rr - 0.12), 0);
        dummy.rotation.set(0, 0, -a); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); teeth.setMatrixAt(t, dummy.matrix);
      }
      g.add(teeth);
      const notch = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.2, 0.16), polished); notch.position.set(0, rr, 0.02); g.add(notch);
      const lm = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.055, 24, 16), lm); lamp.position.set(0, rr + 0.17, 0.05); g.add(lamp);
      door.add(g); rings.push(g); lampMats.push(lm);
    });
    const C_LOCKED = new THREE.Color("#ffab45").multiplyScalar(4), C_OPEN = new THREE.Color("#7fe0b0").multiplyScalar(3.4), C_ALERT = new THREE.Color("#ff4a36").multiplyScalar(6);

    // Handle: a three-spoke wheel (three locks, three heads).
    const handle = new THREE.Group(); door.add(handle);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.38, 0.22, 64), polished); hub.rotation.x = Math.PI / 2; handle.add(hub);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.3, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), steel);
    dome.rotation.x = Math.PI / 2; dome.scale.set(1, 0.45, 1); dome.position.z = 0.11; handle.add(dome);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.62, 20), steel);
      spoke.position.set(Math.sin(a) * 0.5, Math.cos(a) * 0.5, 0.05); spoke.rotation.z = -a; handle.add(spoke);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.09, 32, 20), polished);
      knob.position.set(Math.sin(a) * 0.83, Math.cos(a) * 0.83, 0.05); handle.add(knob);
    }

    // ---- Post: bloom on the lamps and hour bars, then a lens finish (vignette and grain). ----
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    const composer = new EffectComposer(renderer, rt);
    composer.addPass(new RenderPass(scene, camera));
    const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.5, 1.15);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
    const finish = new ShaderPass(FinishShader);
    composer.addPass(finish);

    // ---- Scroll → T ----
    const sections = Array.from(document.querySelectorAll<HTMLElement>("[data-scene]"));
    const howEl = document.querySelector<HTMLElement>("[data-scene='how']");
    let anchors: [number, number][] = [[0, 0]];
    let w = 0, h = 0, narrow = false;
    const measure = () => {
      const vh = window.innerHeight, y0 = window.scrollY;
      const list: [number, number][] = [];
      for (const s of sections) {
        const name = s.dataset.scene!, top = s.getBoundingClientRect().top + y0;
        if (name === "hero") list.push([0, 0]);
        else if (name === "how") { list.push([top, 2]); list.push([top + s.offsetHeight - vh, 3]); }
        else list.push([top - (name === "proof" ? vh * 0.55 : name === "close" ? vh * 0.35 : vh * 0.6), SCENE_T[name]]);
      }
      list.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
      anchors = list;
    };
    const scrollT = () => {
      const y = window.scrollY;
      if (y <= anchors[0][0]) return anchors[0][1];
      for (let i = 1; i < anchors.length; i++) {
        const [y1, t1] = anchors[i];
        if (y <= y1) { const [y0, t0] = anchors[i - 1]; return t0 + (t1 - t0) * clamp((y - y0) / Math.max(1, y1 - y0)); }
      }
      return anchors[anchors.length - 1][1];
    };

    const resize = () => {
      w = el.clientWidth; h = el.clientHeight; narrow = w < 760 || w / h < 0.9;
      dpr = Math.min(window.devicePixelRatio || 1, narrow ? 1.5 : 2);
      renderer.setPixelRatio(dpr); renderer.setSize(w, h, false);
      composer.setPixelRatio(dpr); composer.setSize(w, h);
      bloom.strength = narrow ? 0.42 : 0.5;
      finish.uniforms.uRes.value.set(w * dpr, h * dpr);
      camera.aspect = w / h; camera.fov = narrow ? 34 : 30; camera.updateProjectionMatrix();
      measure();
    };
    resize();

    // ---- Apply one moment of the timeline ----
    let pointerX = 0, pointerY = 0, px = 0, py = 0;
    const t0 = performance.now();
    let lastStep = "", lastSp = "";
    const target = new THREE.Vector3();
    const apply = (T: number, now: number, dt: number) => {
      const time = now / 1000;
      const intro = reduce ? 1 : expoOut(clamp((now - t0) / 2600));
      const presence = at(K.presence, T);
      const e = at(K.explode, T), fill = at(K.fill, T), spike = at(K.spike, T), fl = at(K.flash, T);
      const turn = at(K.turn, T), dr = at(K.door, T), sl = at(K.slice, T);

      // Camera on its path, plus a faint pointer parallax and a jolt when the spike hits.
      const aspect = w / h;
      const distScale = narrow ? Math.max(1, 0.78 / aspect) : 1;
      const dist = at(K.dist, T) * distScale * (1 + 0.28 * (1 - intro));
      if (!reduce) { px += (pointerX - px) * (1 - Math.exp(-dt * 2)); py += (pointerY - py) * (1 - Math.exp(-dt * 2)); }
      const yaw = at(K.yaw, T) + px * 0.06 - (1 - intro) * 0.35, pitch = at(K.pitch, T) - py * 0.04;
      const jolt = reduce ? 0 : fl * 0.035;
      target.set(at(K.tx, T) + Math.sin(time * 61) * jolt, at(K.ty, T) + Math.cos(time * 47) * jolt, at(K.tz, T));
      camera.position.set(target.x + dist * Math.sin(yaw) * Math.cos(pitch), target.y + dist * Math.sin(pitch), target.z + dist * Math.cos(yaw) * Math.cos(pitch));
      camera.lookAt(target);
      const laneX = narrow ? 0 : at(K.laneX, T), laneY = narrow ? 0.2 : 0;
      camera.setViewOffset(w, h, -laneX * w, laneY * h, w, h);
      finish.uniforms.uCenter.value.set(0.5 + laneX, 0.5 + laneY);
      finish.uniforms.uTime.value = reduce ? 0 : time;

      // The vault rises out of frame for the proof and comes back for the close.
      rig.position.y = (1 - presence) * 6.5;
      el.style.opacity = (Math.min(intro * 1.15, 1) * smoother(presence * 1.4)).toFixed(3);

      // Hour bars: the week fills clockwise; its leading edge glows (the 15-minute watch).
      const lit = fill * HOURS, watching = fill > 0.001 && fill < 0.999;
      for (let i = 0; i < HOURS; i++) {
        const a = (i / HOURS) * Math.PI * 2;
        const held = clamp(lit - i), head = watching ? Math.exp(-((i - lit) ** 2) / 5) : 0;
        let len = 0.13 + held * 0.13 + head * 0.22;
        tmp.copy(C_DIM).lerp(C_HELD, held);
        if (head > 0.01) tmp.lerp(tmp2.copy(C_HEAD), head * 0.85);
        let thick = 1;
        if (i === SPIKE_AT && spike > 0.001) { len = 0.13 + spike * 1.9; thick = 1 + spike * 1.6; tmp.copy(C_DIM).lerp(C_SPIKE, clamp(spike * 1.5)); }
        dummy.position.set(Math.sin(a) * (R + 0.58), Math.cos(a) * (R + 0.58), 0);
        dummy.rotation.set(0, 0, -a); dummy.scale.set(thick, len, thick); dummy.updateMatrix();
        bars.setMatrixAt(i, dummy.matrix); bars.setColorAt(i, tmp);
      }
      bars.instanceMatrix.needsUpdate = true;
      if (bars.instanceColor) bars.instanceColor.needsUpdate = true;
      const sa = (SPIKE_AT / HOURS) * Math.PI * 2, tip = R + 0.58 + 0.13 + spike * 1.9;
      flash.position.set(Math.sin(sa) * tip, Math.cos(sa) * tip, 0.1);
      flash.scale.setScalar(0.3 + fl * 2.2);
      flash.material.opacity = clamp(fl);
      flash.visible = fl > 0.01;

      // Explode: the door leaves the collar, then each lock and the handle step out in depth.
      hinge.position.z = 1.1 * e;
      rings.forEach((g, i) => {
        const lock = at(lockKeys(i), T);
        if (!reduce && lock < 1) angle[i] += speed[i] * dt * (1 + spike * 5);
        const wrapped = Math.atan2(Math.sin(angle[i]), Math.cos(angle[i]));
        const shudder = reduce ? 0 : spike * 0.035 * Math.sin(time * 38 + i * 2);
        g.rotation.z = wrapped * (1 - smoother(lock)) + shudder;
        g.position.z = 0.27 + (1.0 + 1.0 * i) * e - lock * 0.03;
        lampMats[i].color.copy(C_LOCKED).lerp(C_ALERT, clamp(spike * 1.4)).lerp(C_OPEN, smoother(lock));
      });
      handle.position.z = 0.42 + 4.0 * e;
      handle.rotation.z = -turn * ((Math.PI * 2) / 3);
      hinge.rotation.y = dr * 1.32;

      // Inside: light spills out as the door opens; one quarter slice comes out to the viewer.
      inner.intensity = dr * 14;
      backMat.color.setScalar(0.05 + 0.9 * dr);
      const s = smoother(sl), sz = smoother(clamp(sl * 1.5));
      sliceKey.intensity = s * 9;
      const float = reduce ? 0 : Math.sin(time * 0.9) * 0.05 * s;
      released.position.set(sliceC * 1.05 - s * 0.55, sliceC * 1.05 - s * 1.95 + float, sz * 3.7);
      released.rotation.set(-0.55 * s, -0.32 * s, s * (-0.6 + (reduce ? 0 : Math.sin(time * 0.5) * 0.12)));
      stack.forEach((x) => (x.visible = dr > 0.02 || e > 0.02));

      // Step text follows the same timeline.
      if (howEl) {
        let step = 1; for (let k = 1; k < 4; k++) if (T >= STEP_AT[k]) step = k + 1;
        const sp = clamp((T - STEP_AT[step - 1]) / (STEP_AT[step] - STEP_AT[step - 1])).toFixed(3);
        if (String(step) !== lastStep) { howEl.dataset.step = String(step); lastStep = String(step); }
        if (sp !== lastSp) { howEl.style.setProperty("--sp", sp); lastSp = sp; }
      }
      return presence;
    };

    // ---- Loop: render only while visible and while the vault is on stage. ----
    let raf = 0, last = performance.now(), visible = true;
    let smoothT = scrollT();
    let frames = 0, slow = 0;
    const loop = (now: number) => {
      raf = 0;
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const goal = scrollT();
      smoothT += (goal - smoothT) * (1 - Math.exp(-dt * 12));
      const presence = apply(smoothT, now, dt);
      if (presence > 0.001) {
        composer.render(dt);
        // Adaptive quality: if frames run long, lower the pixel ratio (never below 1).
        frames++; if (dt > 0.0185) slow++;
        if (frames >= 60) { if (slow > 30 && dpr > 0.8) { dpr = Math.max(0.8, dpr - 0.2); renderer.setPixelRatio(dpr); composer.setPixelRatio(dpr); composer.setSize(w, h); finish.uniforms.uRes.value.set(w * dpr, h * dpr); } frames = 0; slow = 0; }
      }
      if (visible) raf = requestAnimationFrame(loop);
    };
    const still = () => { const T = restT(scrollT()); if (apply(T, performance.now(), 0) > 0.001) composer.render(0); };

    const onPointer = (ev: PointerEvent) => { pointerX = ev.clientX / window.innerWidth - 0.5; pointerY = ev.clientY / window.innerHeight - 0.5; };
    const onResize = () => { resize(); if (reduce) still(); };
    const onVis = () => {
      visible = document.visibilityState === "visible";
      if (visible && !reduce && !raf) { last = performance.now(); raf = requestAnimationFrame(loop); }
    };
    const ro = new ResizeObserver(() => { measure(); if (reduce) still(); });
    ro.observe(document.body);
    window.addEventListener("resize", onResize);
    document.addEventListener("visibilitychange", onVis);
    if (reduce) {
      window.addEventListener("scroll", still, { passive: true });
      still();
    } else {
      window.addEventListener("pointermove", onPointer, { passive: true });
      raf = requestAnimationFrame(loop);
    }
    el.dataset.ready = "1";

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", still);
      window.removeEventListener("pointermove", onPointer);
      document.removeEventListener("visibilitychange", onVis);
      for (const sc of [scene, studioScene]) sc.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose()); else mat?.dispose();
      });
      [brushed, poolTex, shadowTex, backTex, flashTex, envTex].forEach((t) => t.dispose());
      composer.dispose(); rt.dispose(); pmrem.dispose(); renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return (
    <div className="vault-stage" ref={host}>
      {failed && (
        <svg className="vault-still" viewBox="0 0 240 240" aria-hidden="true">
          {Array.from({ length: 84 }, (_, i) => {
            const a = (i / 84) * Math.PI * 2, r1 = 112, r2 = i < 50 ? 119 : 116;
            return <line key={i} x1={120 + Math.sin(a) * r1} y1={120 - Math.cos(a) * r1} x2={120 + Math.sin(a) * r2} y2={120 - Math.cos(a) * r2} stroke={i < 50 ? "var(--earned)" : "var(--line)"} strokeWidth="1.6" />;
          })}
          <circle cx="120" cy="120" r="104" fill="var(--raised)" stroke="var(--line)" strokeWidth="6" />
          <circle cx="120" cy="120" r="88" fill="none" stroke="var(--ink-3)" strokeWidth="5" />
          <circle cx="120" cy="120" r="66" fill="none" stroke="var(--ink-3)" strokeWidth="5" />
          <circle cx="120" cy="120" r="44" fill="none" stroke="var(--ink-3)" strokeWidth="5" />
          <circle cx="120" cy="120" r="16" fill="var(--ink-2)" />
          {[88, 66, 44].map((r) => <circle key={r} cx="120" cy={120 - r - 8} r="3.5" fill="var(--lamp)" />)}
        </svg>
      )}
    </div>
  );
}
