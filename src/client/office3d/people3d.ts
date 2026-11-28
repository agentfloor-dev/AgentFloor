// 3D people, drawn to match the 2D office: a big round head, a short body, flat cartoon shading and a thin
// dark outline, the same faces (eyes with a highlight, brows, blush, a small smile) and the same personas.
import * as THREE from "three";
import type { Employee } from "../../shared/team";
import type { Look } from "../office/personas";
import { PERSONAS } from "../office/personas";

export type Pose = "stand" | "walk" | "sit" | "type" | "swing" | "wave" | "talk";

// three-step cartoon shading, like the flat fills of the 2D art
const gradient = (() => {
  const t = new THREE.DataTexture(new Uint8Array([130, 200, 255]), 3, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
})();
const toonCache = new Map<string, THREE.MeshToonMaterial>();
const toon = (hex: string) => {
  let m = toonCache.get(hex);
  if (!m) toonCache.set(hex, (m = new THREE.MeshToonMaterial({ color: new THREE.Color(hex), gradientMap: gradient })));
  return m;
};
const flatCache = new Map<string, THREE.MeshBasicMaterial>();
const flat = (hex: string, opacity = 1) => {
  const k = hex + opacity;
  let m = flatCache.get(k);
  if (!m) flatCache.set(k, (m = new THREE.MeshBasicMaterial({ color: new THREE.Color(hex), transparent: opacity < 1, opacity })));
  return m;
};
const OUTLINE = new THREE.MeshBasicMaterial({ color: new THREE.Color("#1F2937"), side: THREE.BackSide });

const geo = {
  sphere: new THREE.SphereGeometry(1, 22, 16),
  lowSphere: new THREE.SphereGeometry(1, 12, 8),
  cap: (r: number, len: number) => new THREE.CapsuleGeometry(r, len, 5, 12),
  box: new THREE.BoxGeometry(1, 1, 1),
};

interface BuildOpts { outline: boolean; lowPoly: boolean }

function mesh(g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, o?: BuildOpts) {
  const me = new THREE.Mesh(g, m);
  me.position.set(x, y, z);
  me.scale.set(sx, sy, sz);
  me.castShadow = true;
  parent.add(me);
  if (o?.outline && m !== OUTLINE && !(m instanceof THREE.MeshBasicMaterial)) {
    const line = new THREE.Mesh(g, OUTLINE);
    line.scale.setScalar(1.07);
    me.add(line);
  }
  return me;
}

export interface Figure {
  root: THREE.Group;
  parts: {
    torso: THREE.Group; head: THREE.Group;
    legL: THREE.Group; legR: THREE.Group; kneeL: THREE.Group; kneeR: THREE.Group;
    armL: THREE.Group; armR: THREE.Group; elbowL: THREE.Group; elbowR: THREE.Group;
    cup: THREE.Object3D;
  };
}

/** Build a figure for an employee (or a holder guest, who carries their own look). */
export function buildFigure(e: Employee & { look?: Look }, o: BuildOpts): Figure {
  const L: Look = e.look ?? PERSONAS[e.id]?.look ?? {};
  const root = new THREE.Group();
  const sphere = o.lowPoly ? geo.lowSphere : geo.sphere;
  const skin = toon(e.skin);
  const outer = toon(L.jacket ?? e.shirt);
  const pants = toon(L.pants ?? "#334155");
  const shoes = toon(L.shoes ?? "#1F2937");
  const broad = L.build === "broad" ? 1.12 : L.build === "slim" ? 0.92 : 1;
  const HIP = 0.5;

  // legs: hip pivot → thigh → knee pivot → shin + shoe
  const legs: THREE.Group[] = [], knees: THREE.Group[] = [];
  for (const sx of [-0.085, 0.085]) {
    const leg = new THREE.Group();
    leg.position.set(sx, HIP, 0);
    mesh(geo.cap(0.07, 0.14), pants, leg, 0, -0.12, 0, 1, 1, 1, o);
    const knee = new THREE.Group();
    knee.position.set(0, -0.25, 0);
    leg.add(knee);
    mesh(geo.cap(0.065, 0.12), pants, knee, 0, -0.1, 0, 1, 1, 1, o);
    mesh(sphere, shoes, knee, 0, -0.22, 0.04, 0.075, 0.05, 0.12, o);
    root.add(leg);
    legs.push(leg);
    knees.push(knee);
  }
  // torso
  const torso = new THREE.Group();
  torso.position.set(0, HIP, 0);
  root.add(torso);
  mesh(geo.cap(0.16 * broad, 0.16), outer, torso, 0, 0.21, 0, 1, 1, 0.78, o);
  if (L.jacket) {
    mesh(geo.box, toon(e.shirt), torso, 0, 0.27, 0.115, 0.1, 0.22, 0.02);
    if (L.tie) mesh(geo.box, toon(L.tie), torso, 0, 0.25, 0.13, 0.045, 0.2, 0.02);
  } else if (L.tie) mesh(geo.box, toon(L.tie), torso, 0, 0.25, 0.128, 0.045, 0.2, 0.02);
  if (L.hoodie) mesh(geo.cap(0.13, 0.12), outer, torso, 0, 0.42, -0.06, 1, 0.5, 0.7, o);
  if (L.scarf) mesh(geo.cap(0.13, 0.1), toon(L.scarf), torso, 0, 0.43, 0, 1, 0.45, 0.9, o);
  // arms: shoulder pivot → upper arm → elbow pivot → forearm + hand
  const arms: THREE.Group[] = [], elbows: THREE.Group[] = [];
  for (const sx of [-0.2 * broad, 0.2 * broad]) {
    const arm = new THREE.Group();
    arm.position.set(sx, HIP + 0.38, 0);
    mesh(geo.cap(0.05, 0.12), outer, arm, 0, -0.09, 0, 1, 1, 1, o);
    const elbow = new THREE.Group();
    elbow.position.set(0, -0.18, 0);
    arm.add(elbow);
    mesh(geo.cap(0.045, 0.1), outer, elbow, 0, -0.08, 0, 1, 1, 1, o);
    mesh(sphere, skin, elbow, 0, -0.18, 0, 0.05, 0.05, 0.05, o);
    root.add(arm);
    arms.push(arm);
    elbows.push(elbow);
  }
  // a coffee cup that shows when they hold one
  const cup = mesh(new THREE.CylinderGeometry(0.04, 0.035, 0.08, 12), toon("#FFFFFF"), elbows[1], 0, -0.2, 0.05);
  cup.visible = false;

  // head: big and round, like the 2D art
  const head = new THREE.Group();
  head.position.set(0, HIP + 0.66, 0);
  root.add(head);
  const R = 0.21;
  const hijab = L.headwear === "hijab";
  mesh(sphere, skin, head, 0, 0, 0, R, R * 1.02, R, o);
  // face
  const fz = R * 0.93;
  for (const sx of [-0.068, 0.068]) {
    mesh(sphere, flat("#1F2937"), head, sx, 0.0, fz, 0.022, 0.03, 0.012);
    mesh(sphere, flat("#FFFFFF", 0.9), head, sx + 0.008, 0.012, fz + 0.01, 0.007, 0.007, 0.004);
    const brow = mesh(geo.box, flat(hijab ? "#3B2416" : e.hair), head, sx, 0.058, fz - 0.005, 0.05, 0.012, 0.01);
    brow.rotation.z = sx < 0 ? 0.18 : -0.18;
  }
  mesh(sphere, toon(e.skin), head, 0, -0.03, fz + 0.012, 0.016, 0.012, 0.012);
  if (!L.beard) {
    for (const sx of [-0.11, 0.11]) mesh(sphere, flat("#F472B6", 0.4), head, sx, -0.06, fz - 0.03, 0.035, 0.02, 0.01);
    const smile = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.006, 6, 14, Math.PI), flat("#7C2D12"));
    smile.position.set(0, -0.075, fz + 0.005);
    smile.rotation.z = Math.PI;
    head.add(smile);
  } else {
    mesh(sphere, toon(L.beard), head, 0, -0.1, 0.07, R * 0.82, L.beardStyle === "full" ? R * 0.62 : R * 0.42, R * 0.7, o);
  }
  if (L.glasses) {
    for (const sx of [-0.068, 0.068]) {
      const g = L.glasses === "round" ? new THREE.TorusGeometry(0.04, 0.007, 6, 18) : new THREE.TorusGeometry(0.042, 0.007, 4, 4);
      const ring = new THREE.Mesh(g, flat("#1F2937"));
      ring.position.set(sx, 0.002, fz + 0.022);
      if (L.glasses === "square") ring.rotation.z = Math.PI / 4;
      head.add(ring);
      mesh(sphere, flat("#FFFFFF", 0.22), head, sx, 0.002, fz + 0.02, 0.036, 0.03, 0.004);
    }
    mesh(geo.box, flat("#1F2937"), head, 0, 0.005, fz + 0.022, 0.03, 0.008, 0.008);
  }
  if (L.earrings && !hijab) for (const sx of [-R * 0.98, R * 0.98]) mesh(sphere, toon(L.earrings), head, sx, -0.07, 0, 0.018, 0.018, 0.018);
  // hair, by style
  const hair = toon(e.hair);
  if (!hijab) switch (e.hairStyle) {
    case "short": mesh(sphere, hair, head, 0, 0.06, -0.025, R * 1.04, R * 0.82, R * 1.02, o); break;
    case "spiky":
      mesh(sphere, hair, head, 0, 0.06, -0.025, R * 1.03, R * 0.8, R, o);
      for (let i = 0; i < 8; i++) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.16, 6), hair); const a = (i / 8) * Math.PI * 2; c.position.set(Math.cos(a) * 0.1, R * 0.95, Math.sin(a) * 0.1 - 0.03); c.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5); head.add(c); }
      break;
    case "curly":
      mesh(sphere, hair, head, 0, 0.07, -0.03, R * 1.02, R * 0.85, R, o);
      for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; mesh(sphere, hair, head, Math.cos(a) * R * 0.9, 0.06 + (i % 3) * 0.04, Math.sin(a) * R * 0.85 - 0.04, 0.07, 0.07, 0.07); }
      break;
    case "bob": mesh(sphere, hair, head, 0, 0.04, -0.03, R * 1.1, R * 1.0, R * 1.08, o); break;
    case "long": mesh(sphere, hair, head, 0, 0.04, -0.03, R * 1.08, R * 0.98, R * 1.06, o); mesh(geo.cap(0.17, 0.2), hair, head, 0, -0.2, -0.09, 1.05, 1, 0.55, o); break;
    case "bun": mesh(sphere, hair, head, 0, 0.05, -0.03, R * 1.05, R * 0.9, R * 1.03, o); mesh(sphere, hair, head, 0, R * 0.95, -0.1, 0.09, 0.09, 0.09, o); break;
    case "ponytail": mesh(sphere, hair, head, 0, 0.05, -0.03, R * 1.05, R * 0.9, R * 1.03, o); mesh(geo.cap(0.05, 0.2), hair, head, 0, -0.06, -R * 1.02, 1, 1, 1, o); break;
    case "bald": break;
  }
  // the face stays clear: hair caps sit behind and above it
  // headwear
  const hw = L.headwearColor ?? "#334155";
  if (hijab) mesh(sphere, toon(hw), head, 0, 0.0, -0.035, R * 1.12, R * 1.16, R * 1.06, o);
  if (L.headwear === "beanie") mesh(sphere, toon(hw), head, 0, 0.09, -0.02, R * 1.08, R * 0.72, R * 1.06, o);
  if (L.headwear === "beret") mesh(sphere, toon(hw), head, 0.03, R * 0.85, -0.02, R * 1.15, R * 0.32, R * 1.12, o);
  if (L.headwear === "headphones" || L.headwear === "headset") {
    const band = new THREE.Mesh(new THREE.TorusGeometry(R * 1.06, 0.018, 6, 20, Math.PI), toon(hw));
    head.add(band);
    for (const sx of [-R * 1.03, R * 1.03]) mesh(sphere, toon(hw), head, sx, -0.01, 0, 0.04, 0.07, 0.07, o);
  }
  // hair caps can cover the eyes on short heads: push them back a touch
  root.traverse((m) => { if ((m as THREE.Mesh).isMesh) (m as THREE.Mesh).castShadow = true; });
  return { root, parts: { torso, head, legL: legs[0], legR: legs[1], kneeL: knees[0], kneeR: knees[1], armL: arms[0], armR: arms[1], elbowL: elbows[0], elbowR: elbows[1], cup } };
}

/** Pose a figure. t = seconds (idle motion), phase = walk phase (radians). */
export function poseFigure(f: Figure, pose: Pose, t: number, phase = 0, extra: { mug?: boolean; jump?: number } = {}) {
  const P = f.parts;
  for (const g of [P.legL, P.legR, P.kneeL, P.kneeR, P.armL, P.armR, P.elbowL, P.elbowR, P.head]) g.rotation.set(0, 0, 0);
  const lift = extra.jump ?? 0;
  f.root.children.forEach((c) => (c.userData.baseY ??= c.position.y));
  const setY = (dy: number) => f.root.children.forEach((c) => (c.position.y = c.userData.baseY + dy));
  setY(lift);
  P.cup.visible = !!extra.mug;
  const breathe = Math.sin(t * 2) * 0.004;
  P.torso.position.y += breathe;
  if (pose === "walk") {
    const s = Math.sin(phase);
    P.legL.rotation.x = s * 0.6; P.legR.rotation.x = -s * 0.6;
    P.kneeL.rotation.x = Math.max(0, -s) * 0.7; P.kneeR.rotation.x = Math.max(0, s) * 0.7;
    P.armL.rotation.x = -s * 0.5; P.armR.rotation.x = extra.mug ? -0.6 : s * 0.5;
    P.elbowL.rotation.x = -0.25; P.elbowR.rotation.x = extra.mug ? -1.2 : -0.25;
    setY(lift + Math.abs(Math.cos(phase)) * 0.025);
  } else if (pose === "sit" || pose === "type") {
    setY(lift - 0.03);
    P.legL.rotation.x = P.legR.rotation.x = -Math.PI / 2;
    P.kneeL.rotation.x = P.kneeR.rotation.x = Math.PI / 2;
    if (pose === "type") {
      P.armL.rotation.x = -0.95 + Math.sin(t * 9) * 0.06; P.armR.rotation.x = -0.95 + Math.sin(t * 9 + 1.7) * 0.06;
      P.elbowL.rotation.x = P.elbowR.rotation.x = -0.6;
      P.head.rotation.x = 0.06 + Math.sin(t * 0.8) * 0.03;
    } else {
      P.armL.rotation.x = -0.35; P.elbowL.rotation.x = -0.7;
      P.armR.rotation.x = extra.mug ? -0.6 : -0.35; P.elbowR.rotation.x = extra.mug ? -1.3 : -0.7;
    }
  } else if (pose === "swing") {
    const s = Math.sin(t * 6.9);
    P.armR.rotation.x = -0.9 + s * 0.5; P.armR.rotation.z = s * 0.4; P.elbowR.rotation.x = -0.6;
    P.armL.rotation.x = -0.3;
    P.kneeL.rotation.x = P.kneeR.rotation.x = 0.2;
  } else if (pose === "wave" || pose === "talk") {
    P.armR.rotation.z = pose === "wave" ? 2.0 : 0.5; P.armR.rotation.x = -0.4;
    P.elbowR.rotation.z = 0.9 + Math.sin(t * 9) * (pose === "wave" ? 0.35 : 0.2);
    if (extra.mug) { P.armL.rotation.x = -0.6; P.elbowL.rotation.x = -1.2; }
  } else {
    if (extra.mug) { P.armR.rotation.x = -0.6; P.elbowR.rotation.x = -1.25; }
    P.head.rotation.y = Math.sin(t * 0.5) * 0.12;
  }
}
