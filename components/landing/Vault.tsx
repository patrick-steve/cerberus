"use client";
// The landing page's one 3D scene: a vault door ringed by a week of hours (168 bars) with three locks.
// One continuous timeline T, read from the scroll position, drives every channel (camera, explode,
// locks, door, slice), so scenes flow into each other instead of switching:
//   0 hero · 2→3 how it works (the vault comes apart, watches a week, locks, closes, opens) · 6 close (open).
// It is centred in a slot in each of those sections and scrolls with them; leader lines tie each step of
// "How Cerberus works" to the part that does it, projected from 3D every frame.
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
const R = 2;
const LOCK_R = [1.72, 1.3, 0.88];

// ---- The timeline. Every channel is a function of T. ----
// T: 0 hero (closed, locks turning) · 2→3 how it works (comes apart, watches a week, locks, closes, opens) · 6 close (open).
// Between those the vault is off screen: each of its three scenes carries it in and out with its own section.
const K = {
  dist: [[0, 13.2], [1.6, 13.6], [1.95, 13.6], [2.15, 16.6], [2.46, 16.0], [2.72, 15.4], [2.82, 14.6], [3.0, 14.6], [5.5, 16], [6, 16]] as Keys,
  yaw: [[0, -0.52], [1.6, -0.42], [1.95, -0.42], [2.15, -0.86], [2.46, -0.74], [2.72, -0.62], [2.82, -0.3], [3.0, -0.34], [5.5, -0.46], [6, -0.46]] as Keys,
  pitch: [[0, -0.07], [1.6, 0.02], [1.95, 0.02], [2.15, 0.16], [2.46, 0.12], [2.72, 0.08], [3.0, 0.02], [5.5, -0.05], [6, -0.05]] as Keys,
  tx: [[0, 0], [2.86, 0], [3.0, 0.35], [6, 0.25]] as Keys,
  tz: [[0, 0], [2.0, 0], [2.15, 2.2], [2.72, 2.2], [2.82, 0.2], [3.0, 0.7], [6, 0.6]] as Keys,
  explode: [[2.0, 0], [2.15, 1], [2.72, 1], [2.82, 0]] as Keys,
  fill: [[2.18, 0], [2.45, 1]] as Keys,
  turn: [[2.81, 0], [2.87, 1]] as Keys,
  door: [[2.86, 0], [2.97, 1]] as Keys,
  slice: [[2.91, 0], [3.02, 1]] as Keys,
};
const lockKeys = (i: number): Keys => [[2.47 + 0.08 * i, 0], [2.53 + 0.08 * i, 1]];
const STEP_AT = [2.0, 2.2, 2.46, 2.72, 3.0];
// Callouts: each step's leader line draws on as its step starts; Lock, Watch and Hold retract into the vault as
// the layers click back together; Pay out rides the handle, then moves to the released slice as the door opens.
const CO_KEYS: Record<string, Keys> = {
  lock: [[2.02, 0], [2.12, 1], [2.72, 1], [2.79, 0]],
  watch: [[2.2, 0], [2.28, 1], [2.72, 1], [2.79, 0]],
  hold: [[2.46, 0], [2.54, 1], [2.72, 1], [2.79, 0]],
  release: [[2.72, 0], [2.79, 1]],
};
const CO_STEP: Record<string, number> = { lock: 1, watch: 2, hold: 3, release: 4 };
/** Reduced motion: the vault rests in one state per beat instead of scrubbing. */
function restT(T: number) {
  if (T < 1.5) return 0;
  if (T < 2.0) return 1.95;
  if (T < 2.2) return 2.16;
  if (T < 2.46) return 2.45;
  if (T < 2.72) return 2.7;
  if (T < 3.6) return 3.0;
  return 6;
}

// Stage colour (#181818, the page's --stage) as linear RGB, pre-inverted through ACES so the rendered
// background lands exactly on the page's CSS background.
function stageLinear(): [number, number, number] {
  const srgb = 0x18 / 255, lin = srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  const tgt = [lin, lin, lin];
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
      el.closest(".landing")?.setAttribute("data-gl", "off");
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
    const inner = new THREE.PointLight(0xffb366, 0, 10, 1.4); inner.position.set(0.3, 0.2, -0.1); frame.add(inner);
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
    const C_HEAD = new THREE.Color("#ffc46b").multiplyScalar(3.2);
    const tmp = new THREE.Color(), tmp2 = new THREE.Color();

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
    const C_LOCKED = new THREE.Color("#ffab45").multiplyScalar(4), C_OPEN = new THREE.Color("#7fe0b0").multiplyScalar(3.4);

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

    // ---- Scroll → T, and where the vault sits on screen ----
    // Each vault scene has a frame (the element at the top of the screen when the scene is in place) and a slot
    // inside it. The camera is fitted so the vault, over every moment of that scene, stays inside the slot; at run
    // time the vault moves with its frame, so it scrolls in and out with its own section like any other content.
    type Fit = { S: number; ox: number; oy: number };
    type Scene = { name: string; frame: HTMLElement; slot: HTMLElement; Ts: number[]; fit: Fit };
    const sceneDefs: [string, number[]][] = [["hero", [0]], ["how", Array.from({ length: 21 }, (_, i) => 2 + i * 0.05)], ["close", [6]]];
    const scenes: Scene[] = [];
    for (const [name, Ts] of sceneDefs) {
      const sec = document.querySelector<HTMLElement>(`[data-scene='${name}']`);
      const slot = sec?.querySelector<HTMLElement>("[data-slot]");
      const frameEl = slot?.closest<HTMLElement>("[data-frame]");
      if (sec && slot && frameEl) scenes.push({ name, frame: frameEl, slot, Ts, fit: { S: 1, ox: 0, oy: 0 } });
    }
    const howEl = document.querySelector<HTMLElement>("[data-scene='how']");
    let anchors: [number, number][] = [[0, 0]];
    let w = 0, h = 0, mobile = false;

    // Callouts (screen 4): a leader line from a point on a part to its step's label.
    type Co = { name: string; side: string; label: HTMLElement; path: SVGPathElement | null; dot: HTMLElement | null; lx: number; ly: number; lw: number };
    const layer = howEl?.querySelector<HTMLElement>(".co-layer") ?? null;
    const howStage = howEl?.querySelector<HTMLElement>(".l-pin") ?? null;
    let lastOut = "";
    const cos: Co[] = howEl ? Array.from(howEl.querySelectorAll<HTMLElement>("[data-co]")).map((label) => ({
      name: label.dataset.co!, side: label.dataset.side || "l", label,
      path: howEl.querySelector<SVGPathElement>(`[data-line='${label.dataset.co}']`), dot: howEl.querySelector<HTMLElement>(`[data-dot='${label.dataset.co}']`), lx: 0, ly: 0, lw: 0,
    })) : [];

    const SCENE_AT: Record<string, number> = { problem: 1, size: 1.5, proof: 3.4, agent: 4 };
    const measure = () => {
      const vh = window.innerHeight, y0 = window.scrollY;
      const list: [number, number][] = [[0, 0]];
      document.querySelectorAll<HTMLElement>("[data-scene]").forEach((s) => {
        const name = s.dataset.scene!, top = s.getBoundingClientRect().top + y0;
        if (name === "how") { list.push([top, 2]); list.push([top + s.offsetHeight - vh, 3]); }
        else if (name === "close") list.push([top, 6]);
        else if (SCENE_AT[name] !== undefined) list.push([top - (name === "proof" || name === "agent" ? vh * 0.5 : 0), SCENE_AT[name]]);
      });
      list.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
      anchors = list;
      mobile = window.matchMedia("(max-width: 900px)").matches;
      for (const c of cos) {
        c.lx = c.label.offsetLeft; c.ly = c.label.offsetTop; c.lw = c.label.offsetWidth;
        if (mobile) { c.label.style.opacity = ""; c.label.style.pointerEvents = ""; }
      }
      fitAll();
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

    // ---- One moment of the timeline: the parts, then the camera ----
    let pointerX = 0, pointerY = 0, px = 0, py = 0;
    const t0 = performance.now();
    let lastStep = "";
    const target = new THREE.Vector3();
    const pose = (T: number, time: number, dt: number) => {
      const e = at(K.explode, T), fill = at(K.fill, T);
      const turn = at(K.turn, T), dr = at(K.door, T), sl = at(K.slice, T);
      // Hour bars: the week fills clockwise; its leading edge glows (the 15-minute watch).
      const lit = fill * HOURS, watching = fill > 0.001 && fill < 0.999;
      for (let i = 0; i < HOURS; i++) {
        const a = (i / HOURS) * Math.PI * 2;
        const held = clamp(lit - i), head = watching ? Math.exp(-((i - lit) ** 2) / 5) : 0;
        const len = 0.13 + held * 0.13 + head * 0.22;
        tmp.copy(C_DIM).lerp(C_HELD, held);
        if (head > 0.01) tmp.lerp(tmp2.copy(C_HEAD), head * 0.85);
        dummy.position.set(Math.sin(a) * (R + 0.58), Math.cos(a) * (R + 0.58), 0);
        dummy.rotation.set(0, 0, -a); dummy.scale.set(1, len, 1); dummy.updateMatrix();
        bars.setMatrixAt(i, dummy.matrix); bars.setColorAt(i, tmp);
      }
      bars.instanceMatrix.needsUpdate = true;
      if (bars.instanceColor) bars.instanceColor.needsUpdate = true;
      // Explode: the door leaves the collar, then each lock and the handle step out in depth.
      hinge.position.z = 1.1 * e;
      rings.forEach((g, i) => {
        const lock = at(lockKeys(i), T);
        if (!reduce && lock < 1) angle[i] += speed[i] * dt;
        const wrapped = Math.atan2(Math.sin(angle[i]), Math.cos(angle[i]));
        g.rotation.z = wrapped * (1 - smoother(lock));
        g.position.z = 0.27 + (1.0 + 1.0 * i) * e - lock * 0.03;
        lampMats[i].color.copy(C_LOCKED).lerp(C_OPEN, smoother(lock));
      });
      handle.position.z = 0.42 + 4.0 * e;
      handle.rotation.z = -turn * ((Math.PI * 2) / 3);
      hinge.rotation.y = dr * 1.32;
      // Inside: light spills out as the door opens; one quarter slice comes out to the viewer.
      inner.intensity = dr * 9;
      backMat.color.setScalar(0.05 + 0.9 * dr);
      const s = smoother(sl), sz = smoother(clamp(sl * 1.5));
      sliceKey.intensity = s * 6;
      const float = reduce ? 0 : Math.sin(time * 0.9) * 0.05 * s;
      released.position.set(sliceC * 1.05 - s * 0.55, sliceC * 1.05 - s * 1.95 + float, sz * 3.7);
      released.rotation.set(-0.55 * s, -0.32 * s, s * (-0.6 + (reduce ? 0 : Math.sin(time * 0.5) * 0.12)));
      stack.forEach((x) => (x.visible = dr > 0.02 || e > 0.02));
      return sl;
    };
    const setCam = (T: number, f: Fit, oyLive: number, live: boolean, now = 0) => {
      const intro = !live || reduce ? 1 : expoOut(clamp((now - t0) / 2600));
      const dist = at(K.dist, T) * f.S * (1 + 0.28 * (1 - intro));
      const yaw = at(K.yaw, T) + (live ? px * 0.06 - (1 - intro) * 0.35 : 0), pitch = at(K.pitch, T) - (live ? py * 0.04 : 0);
      target.set(at(K.tx, T), 0, at(K.tz, T));
      camera.position.set(target.x + dist * Math.sin(yaw) * Math.cos(pitch), target.y + dist * Math.sin(pitch), target.z + dist * Math.cos(yaw) * Math.cos(pitch));
      camera.lookAt(target);
      const oy = f.oy + oyLive;
      camera.setViewOffset(w, h, -f.ox, -oy, w, h);
      camera.updateMatrixWorld();
      finish.uniforms.uCenter.value.set(0.5 + f.ox / w, 0.5 - oy / h);
      return intro;
    };

    // ---- Fitting: sample points on every part, projected to the screen ----
    const pts: { o: THREE.Object3D; p: THREE.Vector3; slice?: boolean }[] = [];
    const ring = (o: THREE.Object3D, r: number, z: number, n: number) => { for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; pts.push({ o, p: new THREE.Vector3(Math.sin(a) * r, Math.cos(a) * r, z) }); } };
    ring(frame, R + 0.9, 0, 36); ring(door, R, 0.2, 18); rings.forEach((g, i) => ring(g, LOCK_R[i] + 0.1, 0.06, 14)); ring(handle, 0.95, 0.1, 9);
    for (const [x, y] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) pts.push({ o: released, p: new THREE.Vector3(x, y, 0), slice: true });
    const pv = new THREE.Vector3();
    const project = (o: THREE.Object3D, p: THREE.Vector3) => { pv.copy(p).applyMatrix4(o.matrixWorld).project(camera); return [(pv.x + 1) * 0.5 * w, (1 - pv.y) * 0.5 * h] as const; };
    const bbox = (Ts: number[], S: number) => {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const T of Ts) {
        const sl = pose(T, 0, 0);
        setCam(T, { S, ox: 0, oy: 0 }, 0, false);
        scene.updateMatrixWorld();
        for (const q of pts) {
          if (q.slice && sl < 0.01) continue;
          const [x, y] = project(q.o, q.p);
          x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        }
      }
      return { x0, y0, x1, y1 };
    };
    function fitAll() {
      for (const sc of scenes) {
        const fr = sc.frame.getBoundingClientRect(), sr = sc.slot.getBoundingClientRect();
        const box = { x: sr.left - fr.left, y: sr.top - fr.top, w: sr.width, h: sr.height };
        if (box.w < 10 || box.h < 10) continue;
        let S = 1;
        for (let it = 0; it < 6; it++) {
          const b = bbox(sc.Ts, S);
          const k = Math.min((box.w * 0.94) / (b.x1 - b.x0), (box.h * 0.94) / (b.y1 - b.y0));
          S /= k;
          if (Math.abs(k - 1) < 0.004) break;
        }
        const b = bbox(sc.Ts, S);
        sc.fit = { S, ox: box.x + box.w / 2 - (b.x0 + b.x1) / 2, oy: box.y + box.h / 2 - (b.y0 + b.y1) / 2 };
      }
    }

    const resize = () => {
      w = el.clientWidth; h = el.clientHeight;
      const narrow = w < 760;
      dpr = Math.min(window.devicePixelRatio || 1, narrow ? 1.5 : 2);
      renderer.setPixelRatio(dpr); renderer.setSize(w, h, false);
      composer.setPixelRatio(dpr); composer.setSize(w, h);
      bloom.strength = narrow ? 0.42 : 0.5;
      finish.uniforms.uRes.value.set(w * dpr, h * dpr);
      camera.aspect = w / h; camera.fov = narrow ? 34 : 30; camera.updateProjectionMatrix();
      measure();
    };

    // ---- Callouts: projected every frame, written straight to the DOM (no React renders). ----
    const handleTip = new THREE.Vector3(0, 0, 0.24), sliceMid = new THREE.Vector3(0, 0, 0.08);
    const doorPt = new THREE.Vector3(-0.866 * (R - 0.16), 0.5 * (R - 0.16), 0.2);
    const watchA = (30 / HOURS) * Math.PI * 2, watchPt = new THREE.Vector3(Math.sin(watchA) * (R + 0.66), Math.cos(watchA) * (R + 0.66), 0);
    const holdPt = new THREE.Vector3();
    const anchorOf = (name: string, T: number): readonly [number, number] => {
      if (name === "lock") return project(door, doorPt);
      if (name === "watch") return project(frame, watchPt);
      if (name === "hold") { holdPt.set(-0.707 * (LOCK_R[0] + 0.09), -0.707 * (LOCK_R[0] + 0.09), rings[0].position.z + 0.07); return project(door, holdPt); }
      const a = project(handle, handleTip), b = project(released, sliceMid), k = smoother((T - 2.88) / 0.1);
      return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
    };
    const callouts = (T: number, step: number, show: boolean) => {
      if (!layer || !cos.length) return;
      const lr = layer.getBoundingClientRect();
      if (!show || lr.bottom < 0 || lr.top > h) return;
      for (const c of cos) {
        const k = CO_STEP[c.name];
        const draw = reduce ? 1 : at(CO_KEYS[c.name], T);
        const dim = k === step ? 1 : 0.42;
        const [sx, sy] = anchorOf(c.name, T);
        const ax = sx - lr.left, ay = sy - lr.top;
        if (c.dot) {
          c.dot.style.transform = `translate3d(${ax.toFixed(1)}px,${ay.toFixed(1)}px,0) scale(${(0.4 + 0.6 * clamp(draw * 2)).toFixed(3)})`;
          c.dot.style.opacity = (clamp(draw * 3) * dim).toFixed(3);
        }
        if (mobile) continue;
        if (c.path) {
          const inner = c.side === "l" ? c.lx + c.lw : c.lx, outer = c.side === "l" ? c.lx : c.lx + c.lw;
          const elbow = inner + (c.side === "l" ? 28 : -28);
          c.path.setAttribute("d", `M${ax.toFixed(1)},${ay.toFixed(1)}L${elbow.toFixed(1)},${c.ly}L${outer},${c.ly}`);
          c.path.style.strokeDashoffset = (1 - draw).toFixed(4);
          c.path.style.opacity = dim.toFixed(2);
        }
        const vis = reduce ? 1 : clamp((draw - 0.35) / 0.5);
        c.label.style.opacity = (vis * dim).toFixed(3);
        c.label.style.pointerEvents = vis > 0.05 ? "" : "none";
      }
    };

    // ---- Apply one frame ----
    const visibleFrac = (r: DOMRect) => clamp((Math.min(h, r.bottom) - Math.max(0, r.top)) / h);
    const apply = (T: number, now: number, dt: number) => {
      const time = now / 1000;
      // Which vault scene is on screen, and how far it has scrolled from its in-place position.
      let sc: Scene | null = null, best = 0, liveTop = 0;
      for (const s of scenes) {
        const r = s.frame.getBoundingClientRect(), f = visibleFrac(r);
        if (f > best) { best = f; sc = s; liveTop = r.top; }
      }
      if (!reduce) { px += (pointerX - px) * (1 - Math.exp(-dt * 2)); py += (pointerY - py) * (1 - Math.exp(-dt * 2)); }
      let step = 1; for (let k = 1; k < 4; k++) if (T >= STEP_AT[k]) step = k + 1;
      if (howEl && String(step) !== lastStep) { howEl.dataset.step = String(step); lastStep = String(step); }
      // As the How stage scrolls away, its words fade so none linger beside the nav pill.
      if (howStage) {
        const out = mobile || reduce ? "1" : clamp((howStage.getBoundingClientRect().bottom - h * 0.2) / (h * 0.35)).toFixed(3);
        if (out !== lastOut) { howStage.style.setProperty("--out", out); lastOut = out; }
      }
      if (!sc) { el.style.opacity = "0"; return 0; }
      pose(T, time, dt);
      const intro = setCam(T, sc.fit, liveTop, true, now);
      scene.updateMatrixWorld();
      finish.uniforms.uTime.value = reduce ? 0 : time;
      el.style.opacity = (Math.min(intro * 1.15, 1) * smoother(best * 3)).toFixed(3);
      callouts(T, step, sc.name === "how");
      // Test hook (Playwright only): the vault's on-screen box and the callout anchors this frame.
      const probe = window as unknown as { __probe?: boolean; __vaultBox?: unknown };
      if (probe.__probe) {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const q of pts) { if (q.slice && at(K.slice, T) < 0.01) continue; const [x, y] = project(q.o, q.p); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
        probe.__vaultBox = { T, scene: sc.name, x0, y0, x1, y1, anchors: cos.map((c) => [c.name, ...anchorOf(c.name, T)]) };
      }
      return best;
    };

    // ---- Loop: render only while a vault scene is on screen. ----
    let raf = 0, last = performance.now(), visible = true;
    let smoothT = 0;
    let frames = 0, slow = 0;
    const loop = (now: number) => {
      raf = 0;
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const goal = scrollT();
      smoothT += (goal - smoothT) * (1 - Math.exp(-dt * 12));
      const presence = apply(smoothT, now, dt);
      if (presence > 0.001) {
        composer.render(dt);
        // Adaptive quality: if frames run long, lower the pixel ratio (never below 0.8).
        frames++; if (dt > 0.0185) slow++;
        if (frames >= 60) { if (slow > 30 && dpr > 0.8) { dpr = Math.max(0.8, dpr - 0.2); renderer.setPixelRatio(dpr); composer.setPixelRatio(dpr); composer.setSize(w, h); finish.uniforms.uRes.value.set(w * dpr, h * dpr); } frames = 0; slow = 0; }
      }
      if (visible) raf = requestAnimationFrame(loop);
    };
    const still = () => { const T = restT(scrollT()); if (apply(T, performance.now(), 0) > 0.001) composer.render(0); };
    resize();
    smoothT = scrollT();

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
      [brushed, poolTex, shadowTex, backTex, envTex].forEach((t) => t.dispose());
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
