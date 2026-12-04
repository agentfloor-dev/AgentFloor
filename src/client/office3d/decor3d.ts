// Your own office's decor in 3D (the same items as the 2D view): rebuilt when the list changes.
import * as THREE from "three";
import { floorOf, type FloorId } from "../../shared/grid";
import type { DecorItem } from "../office/arrange";

const mat = (c: string, o: { r?: number; m?: number; e?: string } = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: o.r ?? 0.7, metalness: o.m ?? 0, ...(o.e ? { emissive: o.e, emissiveIntensity: 0.9 } : {}) });

function add(g: THREE.Group, geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) {
  const mesh = new THREE.Mesh(geo, m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  g.add(mesh);
  return mesh;
}

/** Build the items for one floor into a group (positions in tile units; floor 2 items use their own rows). */
export function buildDecor3D(items: DecorItem[], floor: FloorId): THREE.Group {
  const g = new THREE.Group();
  for (const it of items) {
    if (floorOf(it.y) !== floor) continue;
    const cx = it.x + 0.5, cz = it.y + 0.5;
    switch (it.kind) {
      case "plant":
      case "bigPlant": {
        const big = it.kind === "bigPlant";
        add(g, new THREE.CylinderGeometry(big ? 0.26 : 0.18, big ? 0.2 : 0.14, big ? 0.5 : 0.34, 14), mat("#E8E1D5", { r: 0.9 }), cx, big ? 0.25 : 0.17, cz);
        const leaf = mat(big ? "#2F8F4E" : "#3FA35B", { r: 0.8 });
        for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; add(g, new THREE.SphereGeometry(big ? 0.28 : 0.18, 10, 8), leaf, cx + Math.cos(a) * (big ? 0.22 : 0.12), (big ? 1.0 : 0.55) + (i % 2) * 0.15, cz + Math.sin(a) * (big ? 0.22 : 0.12)); }
        add(g, new THREE.SphereGeometry(big ? 0.3 : 0.2, 10, 8), leaf, cx, big ? 1.35 : 0.72, cz);
        break;
      }
      case "beanbag": {
        const m = add(g, new THREE.SphereGeometry(0.38, 16, 12), mat("#F59E0B", { r: 0.95 }), cx, 0.22, cz);
        m.scale.set(1, 0.6, 1);
        break;
      }
      case "lamp": {
        add(g, new THREE.CylinderGeometry(0.14, 0.16, 0.05, 16), mat("#1E293B"), cx, 0.03, cz);
        add(g, new THREE.CylinderGeometry(0.025, 0.025, 1.6, 8), mat("#475569", { m: 0.5, r: 0.4 }), cx, 0.85, cz);
        add(g, new THREE.CylinderGeometry(0.16, 0.24, 0.32, 16, 1, true), mat("#FEF3C7", { e: "#FDE68A" }), cx, 1.7, cz);
        const light = new THREE.PointLight("#FFD08A", 3, 4, 2);
        light.position.set(cx, 1.6, cz);
        g.add(light);
        break;
      }
      case "shelf": {
        const wood = mat("#8B5E3C", { r: 0.6 });
        add(g, new THREE.BoxGeometry(0.8, 1.7, 0.36), wood, cx, 0.85, cz);
        const cols = ["#2F5BEA", "#DC2626", "#059669", "#F59E0B", "#7C3AED"];
        for (let row = 0; row < 3; row++) for (let k = 0; k < 4; k++) add(g, new THREE.BoxGeometry(0.13, 0.32 - (k % 2) * 0.06, 0.26), mat(cols[(row * 4 + k) % 5]), cx - 0.27 + k * 0.18, 0.3 + row * 0.52, cz + 0.08);
        break;
      }
      case "armchair": {
        const v = mat("#9F1239", { r: 0.9 });
        const gold = mat("#E0B23A", { m: 0.8, r: 0.3 });
        for (const [fx, fz] of [[-0.28, -0.28], [0.28, -0.28], [-0.28, 0.28], [0.28, 0.28]]) add(g, new THREE.CylinderGeometry(0.04, 0.03, 0.14, 8), gold, cx + fx, 0.07, cz + fz);
        add(g, new THREE.BoxGeometry(0.7, 0.24, 0.7), v, cx, 0.26, cz);
        add(g, new THREE.BoxGeometry(0.7, 0.5, 0.16), v, cx, 0.63, cz - 0.27);
        add(g, new THREE.BoxGeometry(0.14, 0.18, 0.56), v, cx - 0.28, 0.47, cz + 0.05);
        add(g, new THREE.BoxGeometry(0.14, 0.18, 0.56), v, cx + 0.28, 0.47, cz + 0.05);
        break;
      }
      case "brassLamp": {
        const brass = mat("#E0B23A", { m: 0.85, r: 0.3 });
        add(g, new THREE.CylinderGeometry(0.16, 0.18, 0.05, 16), brass, cx, 0.03, cz);
        add(g, new THREE.CylinderGeometry(0.025, 0.025, 1.45, 8), brass, cx, 0.78, cz);
        add(g, new THREE.CylinderGeometry(0.18, 0.26, 0.3, 16, 1, true), mat("#166534", { e: "#14532D" }), cx, 1.6, cz);
        const light = new THREE.PointLight("#FFC56E", 3.2, 4, 2);
        light.position.set(cx, 1.5, cz);
        g.add(light);
        break;
      }
      case "trophy": {
        add(g, new THREE.BoxGeometry(0.5, 0.5, 0.5), mat("#1F2937", { r: 0.5 }), cx, 0.25, cz);
        const gold = mat("#F2C14E", { m: 0.9, r: 0.25 });
        add(g, new THREE.CylinderGeometry(0.1, 0.12, 0.1, 16), gold, cx, 0.55, cz);
        add(g, new THREE.CylinderGeometry(0.03, 0.03, 0.16, 8), gold, cx, 0.68, cz);
        add(g, new THREE.CylinderGeometry(0.2, 0.08, 0.3, 18), gold, cx, 0.9, cz);
        break;
      }
      case "podium": {
        add(g, new THREE.BoxGeometry(0.28, 0.34, 0.42), mat("#D7DEE8", { m: 0.25, r: 0.4 }), cx - 0.28, 0.17, cz);
        add(g, new THREE.BoxGeometry(0.28, 0.56, 0.42), mat("#F5C542", { m: 0.3, r: 0.35, e: "#7A5A00" }), cx, 0.28, cz);
        add(g, new THREE.BoxGeometry(0.28, 0.24, 0.42), mat("#D08A4E", { m: 0.25, r: 0.45 }), cx + 0.28, 0.12, cz);
        const star = add(g, new THREE.OctahedronGeometry(0.11), mat("#FBBF24", { m: 0.6, r: 0.3, e: "#F59E0B" }), cx, 0.78, cz);
        star.scale.set(1, 1.2, 0.4);
        break;
      }
      case "goldTree": {
        add(g, new THREE.CylinderGeometry(0.2, 0.16, 0.32, 14), mat("#111827", { r: 0.5 }), cx, 0.16, cz);
        add(g, new THREE.CylinderGeometry(0.03, 0.04, 0.5, 8), mat("#854D0E"), cx, 0.55, cz);
        const leaf = mat("#F2C14E", { m: 0.8, r: 0.3, e: "#A16207" });
        add(g, new THREE.ConeGeometry(0.34, 0.5, 12), leaf, cx, 0.95, cz);
        add(g, new THREE.ConeGeometry(0.26, 0.42, 12), leaf, cx, 1.22, cz);
        add(g, new THREE.ConeGeometry(0.16, 0.32, 12), leaf, cx, 1.45, cz);
        const light = new THREE.PointLight("#FDE68A", 1.6, 2.5, 2);
        light.position.set(cx, 1.1, cz);
        g.add(light);
        break;
      }
      case "rug": {
        const r = add(g, new THREE.BoxGeometry(1.84, 0.012, 1.84), mat("#7C3AED", { r: 1 }), it.x + 1, 0.008, it.y + 1);
        r.castShadow = false;
        r.receiveShadow = true;
        const inner = add(g, new THREE.BoxGeometry(1.56, 0.014, 1.56), mat("#EDE9FE", { r: 1 }), it.x + 1, 0.01, it.y + 1);
        inner.castShadow = false;
        break;
      }
    }
  }
  return g;
}
