// Visitors' own desks in 3D (the same desks as 2D): the thing on the desk, the pinned work on a stand, a name
// tag over it, and an invisible box to click. Rebuilt when the desks change.
import * as THREE from "three";

const DESK_TOP = 0.765; // the 3D desk top (DESK_H plus half the top's thickness)
const mat = (c: string, o: { r?: number; m?: number; e?: string } = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: o.r ?? 0.7, metalness: o.m ?? 0, ...(o.e ? { emissive: o.e, emissiveIntensity: 0.6 } : {}) });

export interface Desk3D {
  slot: number;
  at: { x: number; y: number; seatSide: string };
  desk: { name: string; thing: string; color: string; pin?: { kind: string }; mine?: boolean };
}

function add(g: THREE.Group, geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) {
  const mesh = new THREE.Mesh(geo, m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  g.add(mesh);
  return mesh;
}

function thing(g: THREE.Group, kind: string, x: number, z: number, accent: string) {
  const y = DESK_TOP;
  switch (kind) {
    case "plant":
    case "flowers": {
      add(g, new THREE.CylinderGeometry(0.07, 0.055, 0.12, 12), mat("#C2410C", { r: 0.9 }), x, y + 0.06, z);
      const leaf = mat("#3FA35B", { r: 0.8 });
      for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; add(g, new THREE.SphereGeometry(0.055, 8, 6), leaf, x + Math.cos(a) * 0.045, y + 0.17 + (i % 2) * 0.03, z + Math.sin(a) * 0.045); }
      if (kind === "flowers") for (const [dx, dz, c] of [[-0.03, 0, "#F472B6"], [0.035, 0.02, "#FDE047"], [0, -0.035, "#F87171"]] as [number, number, string][]) add(g, new THREE.SphereGeometry(0.03, 8, 6), mat(c), x + dx, y + 0.25, z + dz);
      break;
    }
    case "cactus":
      add(g, new THREE.CylinderGeometry(0.06, 0.05, 0.08, 12), mat("#E8E1D5"), x, y + 0.04, z);
      add(g, new THREE.CapsuleGeometry(0.035, 0.12, 4, 8), mat("#4D9A5B"), x, y + 0.17, z);
      add(g, new THREE.CapsuleGeometry(0.02, 0.05, 4, 8), mat("#4D9A5B"), x + 0.05, y + 0.18, z);
      break;
    case "mug":
      add(g, new THREE.CylinderGeometry(0.045, 0.045, 0.1, 14), mat(accent), x, y + 0.05, z);
      add(g, new THREE.TorusGeometry(0.03, 0.009, 6, 12), mat(accent), x + 0.05, y + 0.05, z);
      break;
    case "duck":
      add(g, new THREE.SphereGeometry(0.05, 12, 10), mat("#FACC15"), x, y + 0.045, z);
      add(g, new THREE.SphereGeometry(0.032, 10, 8), mat("#FACC15"), x + 0.01, y + 0.11, z + 0.02);
      add(g, new THREE.ConeGeometry(0.012, 0.03, 6), mat("#F97316"), x + 0.01, y + 0.11, z + 0.06).rotation.x = Math.PI / 2;
      break;
    case "globe":
      add(g, new THREE.CylinderGeometry(0.05, 0.06, 0.02, 12), mat("#1F2937"), x, y + 0.01, z);
      add(g, new THREE.CylinderGeometry(0.008, 0.008, 0.08, 6), mat("#9CA3AF", { m: 0.6 }), x, y + 0.05, z);
      add(g, new THREE.SphereGeometry(0.075, 16, 12), mat("#3B82F6", { r: 0.5 }), x, y + 0.15, z);
      break;
    case "clock": {
      const c = add(g, new THREE.CylinderGeometry(0.07, 0.07, 0.03, 18), mat(accent), x, y + 0.08, z);
      c.rotation.x = Math.PI / 2;
      const f = add(g, new THREE.CylinderGeometry(0.058, 0.058, 0.032, 18), mat("#FFFFFF"), x, y + 0.08, z + 0.002);
      f.rotation.x = Math.PI / 2;
      break;
    }
    case "figurine":
      add(g, new THREE.CylinderGeometry(0.035, 0.04, 0.02, 10), mat("#334155"), x, y + 0.01, z);
      add(g, new THREE.CapsuleGeometry(0.025, 0.06, 4, 8), mat(accent), x, y + 0.07, z);
      add(g, new THREE.SphereGeometry(0.025, 10, 8), mat("#F2C9A0"), x, y + 0.13, z);
      break;
    case "books":
      ["#B91C1C", "#1D4ED8", "#15803D"].forEach((c, i) => add(g, new THREE.BoxGeometry(0.17, 0.035, 0.12), mat(c), x + (i - 1) * 0.008, y + 0.018 + i * 0.036, z));
      break;
    case "photo":
      add(g, new THREE.BoxGeometry(0.12, 0.14, 0.015), mat("#8B5E3C"), x, y + 0.07, z);
      add(g, new THREE.BoxGeometry(0.095, 0.11, 0.004), mat("#FDE68A"), x, y + 0.07, z + 0.009);
      break;
  }
}

/** A name tag as a sprite (always faces the camera). */
function tag(name: string, color: string, mine: boolean): THREE.Sprite {
  const label = name.length > 16 ? `${name.slice(0, 15)}…` : name;
  const cv = document.createElement("canvas");
  const S = 4;
  const ctx = cv.getContext("2d")!;
  ctx.font = `700 ${13 * S}px Inter, sans-serif`;
  const w = Math.ceil(ctx.measureText(label).width + (mine ? 34 : 22) * S), h = 26 * S;
  cv.width = w;
  cv.height = h + 6 * S;
  ctx.font = `700 ${13 * S}px Inter, sans-serif`;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(0, 0, w, h, h / 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(w / 2 - 5 * S, h - 1);
  ctx.lineTo(w / 2 + 5 * S, h - 1);
  ctx.lineTo(w / 2, h + 6 * S);
  ctx.fill();
  ctx.fillStyle = "#FFFFFF";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, w / 2 + (mine ? 6 * S : 0), h / 2 + S);
  if (mine) {
    ctx.fillStyle = "#FDE68A";
    ctx.beginPath();
    ctx.arc(12 * S, h / 2, 4 * S, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, transparent: true }));
  const k = 0.0072 / S;
  sp.scale.set(cv.width * k, cv.height * k, 1);
  sp.renderOrder = 5;
  return sp;
}

/** Build all the desks into one group (floor 1 coordinates), plus the boxes you click. */
export function buildDesks3D(list: Desk3D[]): { group: THREE.Group; hits: THREE.Object3D[] } {
  const g = new THREE.Group();
  const hits: THREE.Object3D[] = [];
  for (const d of list) {
    const { x, y } = d.at;
    const cx = x + 0.5, cz = y + 0.5;
    thing(g, d.desk.thing, x + 0.28, cz, d.desk.color);
    if (d.desk.pin) {
      // the pinned work on a small stand, facing the room
      const px = x + 0.68;
      add(g, new THREE.BoxGeometry(0.3, 0.32, 0.04), mat(d.desk.color), px, DESK_TOP + 0.17, cz);
      add(g, new THREE.BoxGeometry(0.24, 0.25, 0.005), mat("#FFFFFF"), px, DESK_TOP + 0.18, cz + 0.022);
      const band = d.desk.pin.kind === "game" ? "#7C3AED" : d.desk.pin.kind === "poster" ? "#F59E0B" : d.desk.pin.kind === "app" ? "#0EA5E9" : d.desk.pin.kind === "website" ? "#22C55E" : "#94A3B8";
      add(g, new THREE.BoxGeometry(0.18, 0.1, 0.006), mat(band), px, DESK_TOP + 0.23, cz + 0.025);
    }
    const t = tag(d.desk.name, d.desk.color, !!d.desk.mine);
    t.position.set(cx, 1.55, cz);
    g.add(t);
    const hit = new THREE.Mesh(new THREE.BoxGeometry(1, 1.5, 1), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.set(cx, 0.75, cz);
    hit.userData.hotspot = `desk:${d.slot}`;
    g.add(hit);
    hits.push(hit);
  }
  return { group: g, hits };
}
