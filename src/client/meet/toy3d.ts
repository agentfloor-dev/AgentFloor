// A vinyl-toy figure built in code (no generated model): a big rounded head with the face painted on like a
// collectible figure, a chunky body, glossy plastic. Made from the team data (skin, hair, hairstyle, the
// persona's look), so any employee can stand here.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { Employee } from "../../shared/team";
import type { Look } from "../office/personas";

export interface Toy {
  root: THREE.Group;
  update(t: number, o: { lookX: number; lookY: number; wave: number }): void;
}

const vinyl = (color: string | THREE.Color, o: { r?: number; coat?: number; map?: THREE.Texture } = {}) =>
  new THREE.MeshPhysicalMaterial({ color, roughness: o.r ?? 0.42, clearcoat: o.coat ?? 0.35, clearcoatRoughness: 0.3, ...(o.map ? { map: o.map } : {}) });
const shade = (hex: string, k: number) => {
  const c = new THREE.Color(hex);
  const h = { h: 0, s: 0, l: 0 };
  c.getHSL(h);
  return new THREE.Color().setHSL(h.h, h.s, Math.max(0, Math.min(1, h.l + k)));
};
const sstep = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

let strands: THREE.CanvasTexture | null = null;
/** fine combed strands for the hair's surface */
function strandTexture() {
  if (strands) return strands;
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d")!;
  g.fillStyle = "#808080";
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 1800; i++) {
    const x = Math.random() * 512, y = Math.random() * 512, len = 40 + Math.random() * 90;
    g.strokeStyle = Math.random() < 0.5 ? "rgba(255,255,255,.22)" : "rgba(0,0,0,.22)";
    g.lineWidth = 0.8 + Math.random() * 1.6;
    g.beginPath();
    g.moveTo(x, y);
    g.bezierCurveTo(x + 4, y + len / 3, x - 4, y + (2 * len) / 3, x + 2, y + len);
    g.stroke();
  }
  strands = new THREE.CanvasTexture(c);
  strands.wrapS = strands.wrapT = THREE.RepeatWrapping;
  strands.repeat.set(3, 2);
  return strands;
}

// ---- the head: a rounded cube, a touch narrower at the chin ------------------------------------------
const HEAD = { x: 0.245, y: 0.25, z: 0.222 };
function headPos(nx: number, ny: number, nz: number, out = new THREE.Vector3()) {
  // push the sphere towards a cube (a squircle), the way vinyl heads are shaped
  const p = 3;
  const k = 1 / Math.pow(Math.abs(nx) ** p + Math.abs(ny) ** p + Math.abs(nz) ** p, 1 / p);
  let x = nx * k, y = ny * k, z = nz * k;
  const len = Math.hypot(x, y, z);
  x /= Math.max(1, len * 0.86);
  y /= Math.max(1, len * 0.86);
  z /= Math.max(1, len * 0.86);
  if (y < 0) {
    x *= 1 - 0.1 * -y;
    z *= 1 - 0.04 * -y;
  }
  return out.set(x * HEAD.x, y * HEAD.y, z * HEAD.z);
}
/** a direction on the head from a spot on the face texture (u across, v down from the top) */
function dirOf(u: number, v: number) {
  const phi = u * Math.PI * 2, theta = v * Math.PI;
  return new THREE.Vector3(-Math.cos(phi) * Math.sin(theta), Math.cos(theta), Math.sin(phi) * Math.sin(theta));
}
function headGeometry(keep?: (n: THREE.Vector3) => number, thick = 0, grooves = 0) {
  const g = new THREE.SphereGeometry(1, grooves ? 220 : 128, grooves ? 160 : 96);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const n = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    n.set(pos.getX(i), pos.getY(i), pos.getZ(i));
    headPos(n.x, n.y, n.z, v);
    if (keep) {
      const k = keep(n);
      // sculpted locks: ridges running from the crown down and back, like a vinyl figure's hair
      let lock = 0;
      if (grooves && k > 0) {
        const phi = Math.atan2(n.x, n.z) + 0.35 * n.y + 0.12 * Math.sin(n.y * 9);
        lock = Math.pow(0.5 + 0.5 * Math.cos(phi * grooves), 2.2);
      }
      v.multiplyScalar(0.985 + (thick + 0.015) * k * (0.78 + 0.32 * lock));
    }
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

// where the features sit on the face texture (front = u 0.25)
const EYE = { du: 0.047, v: 0.53 };

/** The painted face: skin, big glossy eyes, brows, a small smile, blush. */
function faceTexture(e: Employee, L: Look, girl: boolean): THREE.CanvasTexture {
  const W = 2048, H = 1024;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  g.fillStyle = e.skin;
  g.fillRect(0, 0, W, H);
  const cx = W * 0.25, ey = H * EYE.v;
  // blush
  for (const s of [-1, 1]) {
    const gr = g.createRadialGradient(cx + s * 150, ey + 95, 0, cx + s * 150, ey + 95, 60);
    gr.addColorStop(0, "rgba(244,114,138,.38)");
    gr.addColorStop(1, "rgba(244,114,138,0)");
    g.fillStyle = gr;
    g.fillRect(cx + s * 150 - 70, ey + 25, 140, 140);
  }
  // eyes: dark and glossy, with two highlights
  for (const s of [-1, 1]) {
    const x = cx + s * W * EYE.du;
    g.fillStyle = "#14161F";
    g.beginPath();
    g.ellipse(x, ey, 36, 48, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "rgba(255,255,255,.95)";
    g.beginPath();
    g.ellipse(x - 11, ey - 16, 12, 14, -0.3, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.arc(x + 12, ey + 17, 5.5, 0, Math.PI * 2);
    g.fill();
    if (girl) {
      // lashes
      g.strokeStyle = "#14161F";
      g.lineWidth = 6;
      g.lineCap = "round";
      g.beginPath();
      g.moveTo(x + s * 26, ey - 26);
      g.lineTo(x + s * 40, ey - 36);
      g.stroke();
    }
    // brows
    g.strokeStyle = shade(e.hair, -0.05).getStyle();
    g.lineWidth = girl ? 12 : 20;
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(x - 34, ey - 64 + (s < 0 ? 2 : -4));
    g.quadraticCurveTo(x, ey - 82, x + 34, ey - 64 + (s < 0 ? -4 : 2));
    g.stroke();
  }
  // a small smile
  g.strokeStyle = "#7C2D2A";
  g.lineWidth = 9;
  g.lineCap = "round";
  g.beginPath();
  g.arc(cx, ey + 92, 30, 0.18 * Math.PI, 0.82 * Math.PI);
  g.stroke();
  if (girl) {
    g.fillStyle = "rgba(201,77,92,.85)";
    g.beginPath();
    g.ellipse(cx, ey + 123, 16, 7, 0, 0, Math.PI * 2);
    g.fill();
  }
  // a beard and moustache, painted (the 3D shape goes on top)
  if (L.beard) {
    g.fillStyle = L.beard;
    g.beginPath();
    g.ellipse(cx, ey + 80, 62, 14, 0, Math.PI, 0);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}

/** A Santa hat for the holidays: a red cone that flops to one side, a white brim and a bobble. Sized for a toy's
 * head (its origin sits where the brim meets the hair); scale it for other heads. */
export function santaHat(top = 1): THREE.Group {
  const red = new THREE.MeshPhysicalMaterial({ color: "#B3122B", roughness: 0.7, sheen: 0.35, sheenColor: new THREE.Color("#E0435A") });
  const fur = new THREE.MeshPhysicalMaterial({ color: "#FFF8F0", roughness: 0.95, sheen: 1, sheenColor: new THREE.Color("#FFFFFF") });
  const hat = new THREE.Group();
  const brim = new THREE.Mesh(new THREE.TorusGeometry(0.262, 0.052, 18, 64), fur);
  brim.rotation.x = Math.PI / 2;
  brim.scale.set(1, 0.9, 1);
  hat.add(brim);
  // a soft red crown inside the brim, so hair (however full) never shows through
  const crown = new THREE.Mesh(new THREE.SphereGeometry(0.272, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), red);
  crown.scale.set(1, 0.95, 0.96);
  hat.add(crown);
  const flop = new THREE.Group();
  flop.position.y = 0.06;
  flop.rotation.z = -0.5;
  // a taller cone for a bigger head (the base stays inside the crown), so the hat keeps the same look
  flop.scale.set(1.06, top, 1.06);
  hat.add(flop);
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.34, 48, 1, true), red);
  cone.position.y = 0.17;
  cone.scale.z = 0.92;
  flop.add(cone);
  const cap = new THREE.Mesh(new THREE.CircleGeometry(0.2, 48), red);
  cap.rotation.x = Math.PI / 2;
  flop.add(cap);
  const bobble = new THREE.Mesh(new THREE.SphereGeometry(0.062, 24, 18), fur);
  bobble.position.y = 0.35;
  // round again inside the stretched cone, and a little bigger with it
  const bk = 1 + (top - 1) * 0.6;
  bobble.scale.set(bk / 1.06, bk / top, bk / 1.06);
  flop.add(bobble);
  hat.traverse((o) => ((o as THREE.Mesh).isMesh && ((o as THREE.Mesh).castShadow = true)));
  return hat;
}

export function buildToy(e: Employee, L: Look, opts: { santa?: boolean } = {}): Toy {
  const girl = ["bun", "long", "bob", "ponytail"].includes(e.hairStyle) || L.headwear === "hijab" || !!L.earrings;
  const top = L.jacket ?? e.shirt;
  const M = {
    skin: vinyl(e.skin, { r: 0.5, coat: 0.25 }),
    face: vinyl("#ffffff", { r: 0.5, coat: 0.3, map: faceTexture(e, L, girl) }),
    top: vinyl(top, { r: 0.55, coat: 0.2 }),
    lapel: vinyl(shade(top, -0.06), { r: 0.45, coat: 0.3 }),
    // under a jacket: the shirt's own colour, or white when it would vanish into the jacket
    shirt: vinyl(L.jacket ? (new THREE.Color(e.shirt).sub(new THREE.Color(L.jacket)).toArray().reduce((a, v) => a + Math.abs(v), 0) < 0.45 ? "#F1F5F9" : e.shirt) : shade(e.shirt, 0.3), { r: 0.5 }),
    tie: vinyl(L.tie ?? "#2F5BEA", { r: 0.35, coat: 0.5 }),
    pants: vinyl(L.pants ?? "#334155", { r: 0.55, coat: 0.2 }),
    shoe: vinyl(L.shoes ?? "#1F2937", { r: 0.22, coat: 1 }),
    sole: vinyl("#F8FAFC", { r: 0.6, coat: 0 }),
    hair: new THREE.MeshPhysicalMaterial({ color: e.hair, roughness: 0.4, clearcoat: 0.5, clearcoatRoughness: 0.35, sheen: 0.25, sheenColor: shade(e.hair, 0.12), bumpMap: strandTexture(), bumpScale: 1.4 }),
    beard: vinyl(L.beard ?? e.hair, { r: 0.6, coat: 0.2 }),
    dark: vinyl("#14161F", { r: 0.25, coat: 1 }),
    metal: new THREE.MeshPhysicalMaterial({ color: L.earrings ?? "#F8FAFC", roughness: 0.15, metalness: 0.3, clearcoat: 1 }),
  };
  const wide = L.build === "broad" ? 1.08 : L.build === "slim" ? 0.92 : 1;
  const root = new THREE.Group();

  // shoes and legs
  for (const s of [1, -1]) {
    const sole = mesh(new THREE.SphereGeometry(1, 32, 20), M.sole, root, 0.09 * s, 0.022, 0.03);
    sole.scale.set(0.105, 0.025, 0.16);
    const shoe = mesh(new THREE.SphereGeometry(1, 40, 28), M.shoe, root, 0.09 * s, 0.055, 0.03);
    shoe.scale.set(0.1, 0.07, 0.155);
    mesh(new THREE.CapsuleGeometry(0.074, 0.33, 10, 28), M.pants, root, 0.09 * s, 0.3, 0);
  }
  // the body
  const body = new THREE.Group();
  body.position.y = 0.47;
  root.add(body);
  mesh(new RoundedBoxGeometry(0.37 * wide, 0.44, 0.25, 6, 0.1), M.top, body, 0, 0.21, 0);
  const FZ = 0.125;
  if (L.jacket) {
    // the shirt in the V, lapels, a tie or a neat collar, two buttons
    const shape = (pts: [number, number][]) => new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))));
    const vee = mesh(shape([[-0.075, 0.41], [0.075, 0.41], [0, 0.22]]), M.shirt, body, 0, 0, FZ + 0.001);
    vee.castShadow = false;
    for (const s of [1, -1]) {
      const lap = mesh(new THREE.ExtrudeGeometry(new THREE.Shape([[0.075 * s, 0.415], [0.11 * s, 0.39], [0.008 * s, 0.215], [0, 0.22]].map(([x, y]) => new THREE.Vector2(x, y))), { depth: 0.012, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 3 }), M.lapel, body, 0, 0, FZ - 0.008);
      lap.castShadow = false;
    }
    if (L.tie) {
      mesh(new THREE.ExtrudeGeometry(new THREE.Shape([[-0.018, 0.4], [0.018, 0.4], [0.03, 0.26], [0, 0.235], [-0.03, 0.26]].map(([x, y]) => new THREE.Vector2(x, y))), { depth: 0.01, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 3 }), M.tie, body, 0, 0, FZ - 0.002);
    }
    for (const y of [0.17, 0.1]) {
      const b = mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.008, 20), M.dark, body, 0, y, FZ + 0.003);
      b.rotation.x = Math.PI / 2;
    }
  } else if (L.hoodie) {
    // the hood lying round the back of the neck, two drawstrings, a front pocket
    const hood = mesh(new THREE.TorusGeometry(0.1, 0.045, 18, 48, Math.PI * 1.3), M.top, body, 0, 0.445, -0.025);
    hood.rotation.set(Math.PI / 2, 0, -Math.PI * 0.15 + Math.PI);
    hood.scale.set(1.15, 1, 1);
    for (const s of [1, -1]) {
      mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.1, 10), M.shirt, body, 0.032 * s, 0.37, FZ + 0.006);
      mesh(new THREE.SphereGeometry(0.01, 12, 10), M.shirt, body, 0.032 * s, 0.315, FZ + 0.008);
    }
    mesh(new RoundedBoxGeometry(0.2, 0.09, 0.02, 4, 0.01), M.lapel, body, 0, 0.08, FZ - 0.002);
  } else {
    // a crew neck
    const collar = mesh(new THREE.TorusGeometry(0.068, 0.014, 14, 48), M.lapel, body, 0, 0.44, 0);
    collar.rotation.x = Math.PI / 2;
  }
  // the neck and head
  mesh(new THREE.CylinderGeometry(0.062, 0.068, 0.07, 28), M.skin, body, 0, 0.45, 0);
  const head = new THREE.Group();
  // about a quarter of the figure's height, like the generated leaders
  head.scale.setScalar(0.8);
  head.position.y = 0.655;
  body.add(head);
  mesh(headGeometry(), M.face, head);
  // a small nose
  const nose = mesh(new THREE.SphereGeometry(1, 24, 18), M.skin, head, 0, -0.035, HEAD.z * 0.98);
  nose.scale.set(0.024, 0.02, 0.018);
  // ears
  for (const s of [1, -1]) {
    const ear = mesh(new THREE.SphereGeometry(1, 24, 18), M.skin, head, HEAD.x * 0.96 * s, -0.02, -0.01);
    ear.scale.set(0.025, 0.045, 0.035);
    if (L.earrings) mesh(new THREE.SphereGeometry(0.014, 16, 12), M.metal, head, HEAD.x * 0.99 * s, -0.075, -0.005);
  }
  // glasses, in front of the painted eyes
  if (L.glasses) {
    const eyeAt = (s: number) => headPos(...(dirOf(0.25 + s * EYE.du, EYE.v).toArray() as [number, number, number]));
    const round = L.glasses === "round";
    const W = round ? 0.11 : 0.122, H = round ? 0.11 : 0.088, R = round ? 0.055 : 0.026, T = 0.013;
    const rr = (w: number, h: number, r: number) => {
      const sh = new THREE.Shape();
      sh.moveTo(-w / 2 + r, -h / 2);
      sh.lineTo(w / 2 - r, -h / 2);
      sh.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
      sh.lineTo(w / 2, h / 2 - r);
      sh.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
      sh.lineTo(-w / 2 + r, h / 2);
      sh.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
      sh.lineTo(-w / 2, -h / 2 + r);
      sh.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
      return sh;
    };
    const frame = rr(W, H, R);
    frame.holes.push(rr(W - 2 * T, H - 2 * T, Math.max(0.004, R - T)));
    const frameGeo = new THREE.ExtrudeGeometry(frame, { depth: 0.01, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.003, bevelSegments: 4, curveSegments: 16 });
    frameGeo.translate(0, 0, -0.005);
    const lensGeo = new THREE.ShapeGeometry(rr(W - 2 * T, H - 2 * T, Math.max(0.004, R - T)), 16);
    const glass = new THREE.MeshPhysicalMaterial({ color: "#ffffff", roughness: 0.05, transparent: true, opacity: 0.16, clearcoat: 1 });
    const outer: THREE.Vector3[] = [];
    for (const s of [1, -1]) {
      const p = eyeAt(s);
      const g = new THREE.Group();
      g.position.set(p.x * 1.02, p.y + 0.004, p.z + 0.035);
      g.rotation.y = s * 0.16; // the outer edge follows the face back
      head.add(g);
      mesh(frameGeo, M.dark, g).castShadow = false;
      const lens = mesh(lensGeo, glass, g, 0, 0, 0.002);
      lens.castShadow = lens.receiveShadow = false;
      // where the temple starts: the outer edge of the frame
      outer.push(new THREE.Vector3((s * W) / 2, 0.012, -0.002).applyEuler(g.rotation).add(g.position));
    }
    // the bridge over the nose
    const inner = (s: number) => {
      const p = eyeAt(s);
      return new THREE.Vector3(p.x * 1.02 - (s * W) / 2, p.y + 0.012, p.z + 0.035);
    };
    const bridge = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(inner(1), new THREE.Vector3(0, inner(1).y + 0.012, inner(1).z + 0.008), inner(-1)), 12, 0.006, 8, false);
    mesh(bridge, M.dark, head).castShadow = false;
    // temples, from the frame back along the side of the head to the ear
    for (const [i, s] of [[0, 1], [1, -1]] as [number, number][]) {
      const a = outer[i];
      const b = new THREE.Vector3(HEAD.x * 1.0 * s, a.y + 0.004, -0.03);
      const tube = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, new THREE.Vector3(HEAD.x * 1.02 * s, a.y + 0.004, a.z * 0.5), b), 16, 0.006, 8, false);
      mesh(tube, M.dark, head).castShadow = false;
    }
  }
  // hair: a shell over the top and back, thinning to the hairline; a bun, a tail or a fall of hair by style
  if (e.hairStyle !== "bald" && L.headwear !== "hijab") {
    const front = (n: THREE.Vector3) => Math.max(0, n.z);
    const hairKeep = (n: THREE.Vector3) => {
      // tied back (a bun or a tail): the forehead shows; otherwise a side part dips over one side
      const tied = e.hairStyle === "bun" || e.hairStyle === "ponytail";
      const line = tied
        ? 0.58 * front(n) ** 2 - 0.1 * (1 - front(n)) - 0.42 * Math.max(0, -n.z) + 0.03 * Math.sin(n.x * 6)
        : 0.4 * front(n) ** 2 - 0.12 * (1 - front(n)) - 0.42 * Math.max(0, -n.z) + 0.05 * Math.sin(n.x * 7) - 0.12 * sstep(-0.1, 0.5, n.x) * front(n);
      const ears = sstep(0.72, 0.84, Math.abs(n.x)) * sstep(0.25, 0.08, n.y) * sstep(-0.3, -0.1, n.z);
      return sstep(0, 0.14, n.y - line) * (1 - ears) * (1 + 0.25 * Math.max(0, n.y));
    };
    mesh(headGeometry(hairKeep, e.hairStyle === "curly" ? 0.16 : 0.1, e.hairStyle === "curly" ? 0 : 26), M.hair, head);
    if (e.hairStyle === "bun") {
      // the bun, twisted: a ball with grooves spiralling round it
      const bunGeo = new THREE.SphereGeometry(0.095, 96, 64);
      const bp = bunGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < bp.count; i++) {
        const x = bp.getX(i), y = bp.getY(i), z = bp.getZ(i);
        const a = Math.atan2(x, z) + y * 40;
        const k = 1 + 0.07 * Math.pow(0.5 + 0.5 * Math.cos(a * 5), 2);
        bp.setXYZ(i, x * k, y * k, z * k);
      }
      bunGeo.computeVertexNormals();
      mesh(bunGeo, M.hair, head, 0, 0.27, -0.07);
      const band = mesh(new THREE.TorusGeometry(0.07, 0.012, 10, 32), M.dark, head, 0, 0.215, -0.055);
      band.rotation.x = Math.PI / 2 + 0.5;
    }
    if (e.hairStyle === "ponytail") mesh(new THREE.CapsuleGeometry(0.06, 0.2, 10, 24), M.hair, head, 0, -0.06, -0.24).rotation.x = 0.3;
    if (e.hairStyle === "bob") {
      // to the jaw at the sides and back, the face left clear
      mesh(
        headGeometry((n) => {
          const face = sstep(0.35, 0.55, n.z) * sstep(0.62, 0.48, Math.abs(n.x)) * sstep(0.35, 0.2, n.y);
          return sstep(-0.62, -0.48, n.y) * (1 - face) * sstep(0.4, 0.15, n.y);
        }, 0.13, 30),
        M.hair,
        head,
      );
    }
    if (e.hairStyle === "long") {
      const len = 0.34;
      const fall = mesh(new RoundedBoxGeometry(HEAD.x * 2.1, len, 0.16, 5, 0.07), M.hair, head, 0, -len / 2 + 0.02, -0.11);
      fall.scale.z = 1;
    }
  }
  if (L.headwear === "beanie") {
    const knit = new THREE.MeshPhysicalMaterial({ color: L.headwearColor ?? "#334155", roughness: 0.85, sheen: 0.8, sheenColor: shade(L.headwearColor ?? "#334155", 0.3) });
    const line = (n: THREE.Vector3) => 0.3 * Math.max(0, n.z) - 0.22 * Math.max(0, -n.z) + 0.05;
    mesh(headGeometry((n) => sstep(line(n) - 0.03, line(n) + 0.05, n.y) * (1 + 0.15 * Math.max(0, n.y)), 0.15, 44), knit, head);
    // the folded cuff
    mesh(headGeometry((n) => sstep(line(n) - 0.03, line(n) + 0.02, n.y) * sstep(line(n) + 0.24, line(n) + 0.18, n.y), 0.19, 60), knit, head);
    mesh(new THREE.SphereGeometry(0.05, 20, 16), knit, head, 0, HEAD.y * 1.28, -0.02);
  }
  if (L.headwear === "headset" || L.headwear === "headphones") {
    const hw = vinyl(L.headwearColor ?? "#1F2937", { r: 0.35, coat: 0.6 });
    const band = mesh(new THREE.TorusGeometry(HEAD.x * 1.1, 0.014, 12, 48, Math.PI), hw, head, 0, 0.02, -0.01);
    band.scale.set(1, 1.12, 1);
    for (const s of [1, -1]) {
      const cup = mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.035, 28), hw, head, HEAD.x * 1.08 * s, -0.02, -0.01);
      cup.rotation.z = Math.PI / 2;
    }
    if (L.headwear === "headset") {
      const a = new THREE.Vector3(HEAD.x * 1.1, -0.04, 0.02), b = new THREE.Vector3(0.07, -0.13, HEAD.z * 0.95);
      mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, new THREE.Vector3(HEAD.x * 1.0, -0.13, HEAD.z * 0.7), b), 16, 0.007, 8, false), hw, head);
      mesh(new THREE.SphereGeometry(0.018, 14, 12), M.dark, head, b.x, b.y, b.z);
    }
  }
  // a beard, raised from the painted one
  if (L.beard) {
    mesh(
      headGeometry((n) => {
        const ax = Math.abs(n.x);
        const line = -0.36 + 0.45 * Math.max(0, ax - 0.3);
        const chin = sstep(line + 0.06, line - 0.06, n.y);
        const mouth = sstep(0.3, 0.2, ax) * sstep(-0.62, -0.55, n.y) * sstep(-0.42, -0.47, n.y) * sstep(0.5, 0.7, n.z);
        return chin * sstep(-0.2, 0.05, n.z) * (1 - mouth);
      }, L.beardStyle === "full" ? 0.1 : 0.05),
      M.beard,
      head,
    );
  }

  // arms: a shoulder pivot, one chunky sleeve, a mitten hand with a thumb
  const arms: THREE.Group[] = [];
  for (const s of [1, -1]) {
    const sh = new THREE.Group();
    sh.position.set(0.19 * wide * s, 0.345, 0);
    body.add(sh);
    mesh(new THREE.CapsuleGeometry(0.056, 0.25, 10, 28), M.top, sh, 0, -0.15, 0);
    if (L.jacket) mesh(new THREE.CylinderGeometry(0.05, 0.052, 0.03, 28), M.shirt, sh, 0, -0.315, 0);
    const hand = mesh(new THREE.SphereGeometry(1, 32, 24), M.skin, sh, 0, -0.37, 0.005);
    hand.scale.set(0.052, 0.062, 0.045);
    mesh(new THREE.SphereGeometry(0.022, 18, 14), M.skin, sh, -0.032 * s, -0.35, 0.028);
    arms.push(sh);
  }

  // the holidays: a Santa hat over the hair (and over a bun or headwear)
  if (opts.santa) {
    const hat = santaHat();
    hat.position.set(0, HEAD.y * 0.66, -0.012);
    hat.rotation.x = -0.2;
    head.add(hat);
  }

  return {
    root,
    update(t, o) {
      const br = Math.sin(t * 1.9);
      body.scale.set(1 + br * 0.006, 1 + br * 0.008, 1);
      body.rotation.z = Math.sin(t * 0.55) * 0.015;
      head.rotation.y += (o.lookX * 0.4 - head.rotation.y) * 0.08;
      head.rotation.x += (o.lookY * 0.12 - head.rotation.x) * 0.08;
      head.rotation.z = Math.sin(t * 0.8) * 0.02;
      const [left, right] = arms; // the person's left (+x) and right
      left.rotation.set(0.03 + Math.sin(t * 0.9) * 0.02, 0, 0.1);
      const w = o.wave;
      right.rotation.set(0.03 - w * 0.2, 0, -0.1 - w * (2.5 + Math.sin(t * 8) * 0.25));
    },
  };
}
