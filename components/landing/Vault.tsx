"use client";
// The landing page's one 3D scene: a vault door ringed by a week of hours (168 bars) and three locks.
// Scroll drives the story: a spike hits and the locks stay shut; a week of held hours turns all three;
// the door opens and one quarter-slice comes out. No prices anywhere: bars are hours, not a chart.
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

type Scene = "hero" | "spike" | "how" | "proof" | "agent" | "chain" | "close";
interface T { x: number; y: number; s: number; dim: number; spike: number; fill: number; r: [number, number, number]; door: number; turn: number }

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (v: number) => { const t = clamp(v); return t * t * (3 - 2 * t); };
const HOURS = 168;
const SPIKE_AT = 22; // which hour bar spikes (upper right of the ring)

function targets(scene: Scene, k: number, narrow: boolean): T {
  const side = narrow ? { x: 0, y: 1.75, s: 0.6 } : { x: 2.3, y: -0.05, s: 1 };
  const back = narrow ? { x: 0, y: 1.2, s: 0.55, dim: 0.16 } : { x: 4.3, y: -0.2, s: 0.8, dim: 0.2 };
  const shut: [number, number, number] = [0, 0, 0];
  const open: [number, number, number] = [1, 1, 1];
  switch (scene) {
    case "hero": return { ...side, dim: 1, spike: 0, fill: 0, r: shut, door: 0, turn: 0 };
    case "spike": return { ...side, dim: narrow ? 0.45 : 1, spike: Math.sin(Math.PI * clamp((k - 0.05) / 0.8)), fill: 0, r: shut, door: 0, turn: 0 };
    case "how": {
      const fill = smooth((k - 0.12) / 0.42);
      const r: [number, number, number] = [k > 0.5 ? 1 : 0, k > 0.58 ? 1 : 0, k > 0.66 ? 1 : 0];
      const turn = smooth((k - 0.7) / 0.08);
      const door = smooth((k - 0.76) / 0.16);
      return { ...side, dim: narrow ? 0.45 : 1, spike: 0, fill, r, door, turn };
    }
    case "proof": case "agent": case "chain": return { ...back, spike: 0, fill: 1, r: open, door: 1, turn: 1 };
    case "close": return { ...side, dim: narrow ? 0.5 : 1, spike: 0, fill: 1, r: open, door: 1, turn: 1 };
  }
}

function metal(color: string, roughness: number, metalness = 1) {
  return new THREE.MeshPhysicalMaterial({ color, metalness, roughness, clearcoat: 0.25, clearcoatRoughness: 0.4 });
}

export default function Vault() {
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    } catch {
      setFailed(true);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    el.appendChild(renderer.domElement);
    renderer.domElement.setAttribute("aria-hidden", "true");

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.42;

    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
    camera.position.set(0, 0, 13);

    scene.add(new THREE.AmbientLight(0x8890a0, 0.15));
    const key = new THREE.DirectionalLight(0xfff1e0, 2.4); key.position.set(-5, 6, 7); scene.add(key);
    const rim = new THREE.DirectionalLight(0x9fb4d8, 1.6); rim.position.set(6, 2, -5); scene.add(rim);
    const low = new THREE.DirectionalLight(0xffffff, 0.35); low.position.set(2, -6, 4); scene.add(low);

    const R = 2;
    const rig = new THREE.Group(); scene.add(rig);           // whole object: position, scale, 3/4 turn
    const frame = new THREE.Group(); rig.add(frame);         // static frame + hour ring + inner glow

    // Frame: a thick outer collar the door sits in.
    const collar = new THREE.Mesh(new THREE.TorusGeometry(R + 0.16, 0.2, 32, 160), metal("#5b616b", 0.34));
    frame.add(collar);
    const well = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.02, R + 0.02, 0.9, 96, 1, true), new THREE.MeshStandardMaterial({ color: "#14161a", metalness: 0.6, roughness: 0.8, side: THREE.BackSide }));
    well.rotation.x = Math.PI / 2; well.position.z = -0.45; frame.add(well);
    // Warm light inside the vault: bright at the centre, falling off to the walls.
    const gc = document.createElement("canvas"); gc.width = gc.height = 256;
    const gx = gc.getContext("2d")!;
    const grad = gx.createRadialGradient(150, 128, 10, 128, 128, 128);
    grad.addColorStop(0, "#ffd9a0"); grad.addColorStop(0.35, "#e9953f"); grad.addColorStop(0.75, "#5a2c0c"); grad.addColorStop(1, "#140904");
    gx.fillStyle = grad; gx.fillRect(0, 0, 256, 256);
    const glowTex = new THREE.CanvasTexture(gc); glowTex.colorSpace = THREE.SRGBColorSpace;
    const glowMat = new THREE.MeshBasicMaterial({ map: glowTex, color: 0x000000, toneMapped: false });
    const glow = new THREE.Mesh(new THREE.CircleGeometry(R, 96), glowMat); glow.position.z = -0.88; frame.add(glow);
    const inner = new THREE.PointLight(0xffb060, 0, 9, 1.6); inner.position.set(0.6, 0, -0.2); frame.add(inner);

    // The week: 168 hour bars around the collar, starting at the top, clockwise.
    const barGeo = new THREE.BoxGeometry(0.034, 1, 0.05); barGeo.translate(0, 0.5, 0);
    const barMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    const bars = new THREE.InstancedMesh(barGeo, barMat, HOURS);
    const dummy = new THREE.Object3D();
    const C_DIM = new THREE.Color("#3b414b"), C_HELD = new THREE.Color("#8fe6bd"), C_SPIKE = new THREE.Color("#ff8a74"), tmp = new THREE.Color();
    frame.add(bars);
    const barLen = new Float32Array(HOURS).fill(0.14);

    // The door swings on a hinge at its left edge.
    const hinge = new THREE.Group(); hinge.position.x = -R; frame.add(hinge);
    const door = new THREE.Group(); door.position.x = R; hinge.add(door);
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 0.42, 128), metal("#3a3f47", 0.42, 0.95));
    plate.rotation.x = Math.PI / 2; door.add(plate);
    for (const [rr, w] of [[1.92, 0.012], [1.55, 0.008], [1.08, 0.008], [0.62, 0.01]] as const) {
      const g = new THREE.Mesh(new THREE.TorusGeometry(rr, w, 8, 128), new THREE.MeshStandardMaterial({ color: "#1a1d22", roughness: 0.9 }));
      g.position.z = 0.212; door.add(g);
    }

    // Three locks: rings with teeth and a key notch; each has a lamp at 12 o'clock on the plate.
    const LOCK_R = [1.74, 1.32, 0.9];
    const rings: THREE.Group[] = [];
    const lamps: THREE.MeshStandardMaterial[] = [];
    const angle = [0.9, -1.7, 2.6];
    const speed = [0.11, -0.16, 0.22];
    const ringOpen = [0, 0, 0];
    LOCK_R.forEach((rr, i) => {
      const g = new THREE.Group(); g.position.z = 0.25;
      g.add(new THREE.Mesh(new THREE.TorusGeometry(rr, 0.075, 24, 160), metal("#a3aab5", 0.26)));
      const n = Math.round(rr * 30);
      const teeth = new THREE.InstancedMesh(new THREE.BoxGeometry(0.035, 0.11, 0.07), metal("#8b929d", 0.3), n);
      for (let t = 0; t < n; t++) {
        const a = (t / n) * Math.PI * 2;
        dummy.position.set(Math.sin(a) * (rr - 0.14), Math.cos(a) * (rr - 0.14), 0);
        dummy.rotation.set(0, 0, -a); dummy.updateMatrix(); teeth.setMatrixAt(t, dummy.matrix);
      }
      g.add(teeth);
      const notch = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.2, 0.12), metal("#d7dbe1", 0.2));
      notch.position.set(0, rr + 0.02, 0.02); g.add(notch);
      door.add(g); rings.push(g);
      const lm = new THREE.MeshStandardMaterial({ color: "#1d1d1d", emissive: new THREE.Color("#ff9a3c"), emissiveIntensity: 1.6, toneMapped: false });
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.048, 24, 16), lm);
      lamp.position.set(0, rr + 0.27, 0.24); door.add(lamp); lamps.push(lm);
    });
    const C_LOCKED = new THREE.Color("#ff9a3c"), C_OPEN = new THREE.Color("#8fe6bd"), C_ALERT = new THREE.Color("#ff5a45");

    // Handle: a three-spoke wheel at the centre (three locks, three heads).
    const handle = new THREE.Group(); handle.position.z = 0.32; door.add(handle);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.38, 0.22, 64), metal("#c4c9d1", 0.22)); hub.rotation.x = Math.PI / 2; handle.add(hub);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.62, 16), metal("#b9bec6", 0.25));
      spoke.position.set(Math.sin(a) * 0.5, Math.cos(a) * 0.5, 0.05); spoke.rotation.z = -a; handle.add(spoke);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.085, 24, 16), metal("#dfe3e8", 0.18));
      knob.position.set(Math.sin(a) * 0.82, Math.cos(a) * 0.82, 0.05); handle.add(knob);
    }

    // The slice: a quarter of a token disc that slides out once the door opens.
    const slice = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.11, 64, 1, false, 0, Math.PI / 2), metal("#c98f36", 0.18));
    slice.rotation.x = Math.PI / 2; frame.add(slice);

    // State
    const sections = Array.from(document.querySelectorAll<HTMLElement>("[data-scene]"));
    const howEl = document.querySelector<HTMLElement>("[data-scene='how']");
    const cur: T = { ...targets("hero", 0, false) };
    let pointerX = 0, pointerY = 0, px = 0, py = 0;
    let w = 0, h = 0, narrow = false;

    const resize = () => {
      w = el.clientWidth; h = el.clientHeight; narrow = w / h < 0.95 || w < 760;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.fov = narrow ? 38 : 30;
      camera.updateProjectionMatrix();
    };
    resize();

    const readScroll = (): T => {
      const mid = window.innerHeight * 0.5;
      let pick: { s: Scene; k: number } = { s: "hero", k: 0 };
      for (const s of sections) {
        const r = s.getBoundingClientRect();
        if (r.top <= mid && r.bottom > mid) {
          const span = Math.max(1, r.height - window.innerHeight * 0.5);
          pick = { s: s.dataset.scene as Scene, k: clamp((mid - r.top) / span) };
          break;
        }
        if (r.top > mid) break;
        pick = { s: s.dataset.scene as Scene, k: 1 };
      }
      if (howEl) {
        const r = howEl.getBoundingClientRect();
        const k = clamp((mid - r.top) / Math.max(1, r.height - window.innerHeight * 0.5));
        howEl.dataset.step = String(k < 0.12 ? 1 : k < 0.5 ? 2 : k < 0.72 ? 3 : 4);
      }
      return targets(pick.s, pick.k, narrow);
    };

    let target = readScroll();
    Object.assign(cur, target, { r: [...target.r] as T["r"] });
    let last = performance.now();
    let raf = 0;
    let visible = true;

    const apply = (dt: number, snap: boolean) => {
      const f = snap ? 1 : 1 - Math.exp(-dt * 4.2);
      const fs = snap ? 1 : 1 - Math.exp(-dt * 9); // spike reacts fast
      cur.x += (target.x - cur.x) * f; cur.y += (target.y - cur.y) * f; cur.s += (target.s - cur.s) * f;
      cur.dim += (target.dim - cur.dim) * f; cur.fill += (target.fill - cur.fill) * f;
      cur.spike += (target.spike - cur.spike) * fs; cur.door += (target.door - cur.door) * (snap ? 1 : 1 - Math.exp(-dt * 2.6));
      cur.turn += (target.turn - cur.turn) * f;

      px += (pointerX - px) * (snap ? 1 : 1 - Math.exp(-dt * 2)); py += (pointerY - py) * (snap ? 1 : 1 - Math.exp(-dt * 2));
      rig.position.set(cur.x, cur.y, 0);
      rig.scale.setScalar(cur.s);
      rig.rotation.set(0.12 + py * 0.05, -0.5 + px * 0.08 + (narrow ? 0.22 : 0), 0);
      el.style.opacity = cur.dim.toFixed(3);

      // Hour bars: lit hours fill clockwise from 12 o'clock; one bar spikes and falls back.
      const lit = cur.fill * HOURS;
      for (let i = 0; i < HOURS; i++) {
        const a = (i / HOURS) * Math.PI * 2;
        const isSpike = i === SPIKE_AT;
        const want = isSpike ? 0.14 + cur.spike * 1.75 : 0.14 + clamp(lit - i) * 0.12;
        barLen[i] += (want - barLen[i]) * (snap ? 1 : isSpike ? fs : f);
        dummy.position.set(Math.sin(a) * (R + 0.44), Math.cos(a) * (R + 0.44), 0);
        dummy.rotation.set(0, 0, -a);
        dummy.scale.set(1, barLen[i], 1);
        dummy.updateMatrix(); bars.setMatrixAt(i, dummy.matrix);
        if (isSpike && cur.spike > 0.02) tmp.copy(C_DIM).lerp(C_SPIKE, clamp(cur.spike * 2.5));
        else tmp.copy(C_DIM).lerp(C_HELD, clamp(lit - i));
        bars.setColorAt(i, tmp);
      }
      bars.instanceMatrix.needsUpdate = true;
      if (bars.instanceColor) bars.instanceColor.needsUpdate = true;

      // Locks: turn slowly while shut; when a lock opens its notch swings to 12 o'clock.
      rings.forEach((g, i) => {
        ringOpen[i] += (target.r[i] - ringOpen[i]) * (snap ? 1 : 1 - Math.exp(-dt * 3));
        if (target.r[i] > 0.5) {
          const goal = Math.round(angle[i] / (Math.PI * 2)) * Math.PI * 2;
          angle[i] += (goal - angle[i]) * (snap ? 1 : 1 - Math.exp(-dt * 3.2));
        } else if (!reduce) {
          angle[i] += speed[i] * dt * (1 + cur.spike * 6);
        }
        const shake = reduce ? 0 : cur.spike * 0.04 * Math.sin(performance.now() / 28 + i);
        g.rotation.z = angle[i] + shake;
        g.position.z = 0.25 + ringOpen[i] * 0.06;
        const lampCol = tmp.copy(C_LOCKED).lerp(C_ALERT, clamp(cur.spike * 1.6)).lerp(C_OPEN, ringOpen[i]);
        lamps[i].emissive.copy(lampCol);
      });

      handle.rotation.z = -cur.turn * (Math.PI * 2 / 3);
      hinge.rotation.y = -cur.door * 0.78;
      inner.intensity = cur.door * 18;
      glowMat.color.setScalar(0.08 + 0.85 * cur.door);
      const sl = smooth((cur.door - 0.4) / 0.6);
      slice.position.set(0.4 + sl * 1.9, -0.3 - sl * 1.45, -0.55 + sl * 2.05);
      slice.rotation.set(Math.PI / 2 - 0.75 * sl, 0.5 * sl, -0.4 + sl * 0.9 + (reduce ? 0 : Math.sin(performance.now() / 2400) * 0.18) * sl);
      slice.visible = cur.door > 0.05;

      renderer.render(scene, camera);
    };

    const loop = (now: number) => {
      raf = 0;
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      target = readScroll();
      apply(dt, false);
      if (visible) raf = requestAnimationFrame(loop);
    };

    const onScroll = () => { if (reduce) { target = readScroll(); apply(0, true); } };
    const onPointer = (e: PointerEvent) => { pointerX = e.clientX / window.innerWidth - 0.5; pointerY = e.clientY / window.innerHeight - 0.5; };
    const onResize = () => { resize(); if (reduce) { target = readScroll(); apply(0, true); } };
    const onVis = () => {
      visible = document.visibilityState === "visible";
      if (visible && !reduce && !raf) { last = performance.now(); raf = requestAnimationFrame(loop); }
    };

    window.addEventListener("resize", onResize);
    document.addEventListener("visibilitychange", onVis);
    if (reduce) {
      window.addEventListener("scroll", onScroll, { passive: true });
      apply(0, true);
    } else {
      window.addEventListener("pointermove", onPointer, { passive: true });
      raf = requestAnimationFrame(loop);
    }
    el.dataset.ready = "1";

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pointermove", onPointer);
      document.removeEventListener("visibilitychange", onVis);
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose()); else mat?.dispose();
      });
      envTex.dispose(); glowTex.dispose(); pmrem.dispose(); renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return (
    <div className="vault-stage" ref={host}>
      {failed && (
        <svg className="vault-still" viewBox="0 0 200 200" aria-hidden="true">
          <circle cx="100" cy="100" r="92" fill="none" stroke="var(--line)" strokeWidth="6" />
          <circle cx="100" cy="100" r="76" fill="var(--raised)" stroke="var(--ink-3)" strokeWidth="2" />
          <circle cx="100" cy="100" r="58" fill="none" stroke="var(--ink-3)" strokeWidth="3" />
          <circle cx="100" cy="100" r="40" fill="none" stroke="var(--ink-3)" strokeWidth="3" />
          <circle cx="100" cy="100" r="12" fill="var(--ink-3)" />
          <circle cx="100" cy="14" r="3" fill="var(--lamp)" />
        </svg>
      )}
    </div>
  );
}
