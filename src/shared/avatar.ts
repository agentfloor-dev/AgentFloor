// Visitor avatars: the allowed looks, shared by the browser (editor, drawing) and the worker
// (presence validates what other visitors send).
import type { HairStyle } from "./team";

export const AV_STYLES: HairStyle[] = ["short", "bob", "long", "bun", "spiky", "curly", "ponytail", "bald"];
export const AV_HAIRS = ["#1F2937", "#6B4423", "#B45309", "#E5C07B", "#9CA3AF", "#7C2D12", "#DB2777", "#2563EB"];
export const AV_SKINS = ["#F5DCC4", "#F2D3B3", "#E0B48C", "#C68B5E", "#8D5A3B", "#5C3A24"];
export const AV_OUTFITS = ["tee", "hoodie", "cardigan"] as const;
/** Formal wear: verified $AGFL holders only (the presence room checks the holder pass). */
export const HOLDER_OUTFITS = ["suit", "tux", "velvet"] as const;
export type Outfit = (typeof AV_OUTFITS)[number] | (typeof HOLDER_OUTFITS)[number];
export const isHolderOutfit = (o: Outfit) => (HOLDER_OUTFITS as readonly string[]).includes(o);
export const AV_COLORS = ["#2F5BEA", "#14B8A6", "#F97316", "#EC4899", "#8B5CF6", "#22C55E", "#EAB308", "#475569"];
export const AV_GLASSES = ["none", "round", "square"] as const;

export interface AvatarSpec {
  name: string;
  hairStyle: HairStyle;
  hair: string;
  skin: string;
  outfit: Outfit;
  color: string;
  glasses: (typeof AV_GLASSES)[number];
}

const pick = <T>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)];

export function randomAvatar(): AvatarSpec {
  return { name: "", hairStyle: pick(AV_STYLES), hair: pick(AV_HAIRS), skin: pick(AV_SKINS), outfit: pick(AV_OUTFITS), color: pick(AV_COLORS), glasses: Math.random() < 0.25 ? pick(["round", "square"] as const) : "none" };
}

/** Names are shown to other visitors: short, plain letters, digits and spaces only. */
export function cleanName(s: unknown): string {
  return typeof s === "string" ? s.replace(/[^\p{L}\p{N} _-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 16) : "";
}

/** Accept only known values (avatars also arrive from other visitors over the network). */
export function sanitizeAvatar(x: unknown): AvatarSpec | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  const one = <T>(list: readonly T[], v: unknown) => (list.includes(v as T) ? (v as T) : null);
  const hairStyle = one(AV_STYLES, o.hairStyle);
  const hair = one(AV_HAIRS, o.hair);
  const skin = one(AV_SKINS, o.skin);
  const outfit = one<Outfit>([...AV_OUTFITS, ...HOLDER_OUTFITS], o.outfit);
  const color = one(AV_COLORS, o.color);
  const glasses = one(AV_GLASSES, o.glasses) ?? "none";
  if (!hairStyle || !hair || !skin || !outfit || !color) return null;
  return { name: cleanName(o.name), hairStyle, hair, skin, outfit, color, glasses };
}

/** What others may see: formal wear falls back to a T-shirt without holder status. */
export function forTier(spec: AvatarSpec, tier: number): AvatarSpec {
  return tier > 0 || !isHolderOutfit(spec.outfit) ? spec : { ...spec, outfit: "tee" };
}

