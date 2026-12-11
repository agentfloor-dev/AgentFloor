// "Make it your office": a name and a logo on the meeting room screen, and the floor's colours.
// Saved in this browser only (2D and 3D share these).
import { create } from "zustand";
import type { ZoneId } from "./layout";

export type OfficeTheme = "classic" | "wood" | "night";
export const THEMES: { id: OfficeTheme; name: string; swatch: string }[] = [
  { id: "classic", name: "Classic", swatch: "#EEDFC7" },
  { id: "wood", name: "Warm wood", swatch: "#C99B6B" },
  { id: "night", name: "Midnight", swatch: "#363E51" },
];

/** floor tile colours per zone, [even, odd] */
export const FLOORS: Record<OfficeTheme, Record<ZoneId, [string, string]>> = {
  classic: { open: ["#EEDFC7", "#E9D8BE"], meeting: ["#DCE4F3", "#D5DEEF"], boss: ["#E7E1F3", "#E1DAEF"], glass: ["#E2EEF0", "#DAE9EC"], wing: ["#EEE6D6", "#E8DECB"], studio: ["#E6EAEE", "#DFE4E9"], upper: ["#F1E9DC", "#ECE2D2"], terrace: ["#C9A27A", "#BF9870"], commerce: ["#E4F2EA", "#DCEDE3"], creative: ["#EEE9FB", "#E7E1F8"], onchain: ["#E2F5EC", "#D9F0E5"], creator: ["#FBE6DA", "#F7DECF"], agentstudio: ["#EFE8FB", "#E8DFF8"], gaming: ["#DFF3E9", "#D6EEE1"], loft: ["#F7F0E1", "#F2E9D6"], finance: ["#E3EEF6", "#DBE8F2"], legal: ["#E6EEE4", "#DFE8DC"], atrium: ["#F1EEE6", "#ECE8DE"], people: ["#FBEAEC", "#F7E1E4"], podcast: ["#F8E4D8", "#F3DBCC"], events: ["#F1ECFB", "#EAE3F8"], data: ["#E8F1FD", "#E1ECFB"], hall5: ["#ECEAE5", "#E6E3DD"] },
  wood: { open: ["#CFA57A", "#C79C70"], meeting: ["#C4CFE3", "#BCC8DD"], boss: ["#CDB79C", "#C5AE92"], glass: ["#C9DAD8", "#C1D3D1"], wing: ["#D3AE86", "#CBA57C"], studio: ["#C3C7CB", "#BBC0C5"], upper: ["#D9B48C", "#D1AB82"], terrace: ["#A9825C", "#9F7953"], commerce: ["#C9D9C8", "#C1D2C0"], creative: ["#CFC7DE", "#C7BFD8"], onchain: ["#BFD8CB", "#B7D1C3"], creator: ["#E3C4B0", "#DBBCA7"], agentstudio: ["#D3C9E3", "#CBC0DD"], gaming: ["#C3DACD", "#BBD3C5"], loft: ["#DDC39F", "#D5BA95"], finance: ["#C2D0DC", "#BAC9D6"], legal: ["#BFCDB4", "#B7C6AB"], atrium: ["#D8CBB3", "#D0C3AA"], people: ["#DDB9B5", "#D5B0AC"], podcast: ["#DDB59E", "#D5AC94"], events: ["#D3C9E3", "#CBC0DD"], data: ["#C4D3E3", "#BCCBDD"], hall5: ["#CFC8BC", "#C7C0B3"] },
  night: { open: ["#3B4357", "#363E51"], meeting: ["#33405E", "#2F3B58"], boss: ["#3E3757", "#393251"], glass: ["#2F4A52", "#2B444B"], wing: ["#40424F", "#3A3C48"], studio: ["#353B46", "#313641"], upper: ["#3D4558", "#383F52"], terrace: ["#4A4036", "#443A31"], commerce: ["#30473F", "#2C4139"], creative: ["#3B3554", "#36304D"], onchain: ["#24443A", "#203D34"], creator: ["#4A3A3A", "#443535"], agentstudio: ["#3C3557", "#373050"], gaming: ["#2C4540", "#283F3A"], loft: ["#45403A", "#3F3A35"], finance: ["#2E3C4E", "#2A3748"], legal: ["#2F4036", "#2B3A31"], atrium: ["#3D3F44", "#383A3F"], people: ["#47393F", "#41343A"], podcast: ["#4A3833", "#44332E"], events: ["#3B3554", "#36304D"], data: ["#2C3A4F", "#283548"], hall5: ["#3E3F42", "#393A3D"] },
};

export interface OfficeLook {
  name: string;
  /** PNG data URL, at most 512 px */
  logo: string | null;
  theme: OfficeTheme;
  /** evenings get dark on your clock */
  autoNight: boolean;
  /** winter decor in December */
  seasonal: boolean;
  /** office events once an hour (pizza, a power cut, Biscuit's zoomies…) */
  events: boolean;
}

const KEY = "agentfloor.office";
const load = (): OfficeLook => {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) || "{}") as Partial<OfficeLook>;
    return {
      name: typeof o.name === "string" ? o.name.slice(0, 28) : "",
      logo: typeof o.logo === "string" && o.logo.startsWith("data:image/") ? o.logo : null,
      theme: THEMES.some((t) => t.id === o.theme) ? (o.theme as OfficeTheme) : "classic",
      autoNight: o.autoNight !== false,
      seasonal: o.seasonal !== false,
      events: o.events !== false,
    };
  } catch {
    return { name: "", logo: null, theme: "classic", autoNight: true, seasonal: true, events: true };
  }
};

export const useOfficeLook = create<OfficeLook & { open: boolean }>(() => ({ ...load(), open: false }));

export const officeUi = {
  open: () => useOfficeLook.setState({ open: true }),
  close: () => useOfficeLook.setState({ open: false }),
  save(look: OfficeLook) {
    useOfficeLook.setState(look);
    try {
      localStorage.setItem(KEY, JSON.stringify(look));
    } catch {
      // too big for storage: lasts for this visit
    }
  },
};

/** Shrink a logo to 512 px (keeps transparency). */
export async function readLogo(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 512 / Math.max(bmp.width, bmp.height));
  const cv = document.createElement("canvas");
  cv.width = Math.max(1, Math.round(bmp.width * k));
  cv.height = Math.max(1, Math.round(bmp.height * k));
  cv.getContext("2d")!.drawImage(bmp, 0, 0, cv.width, cv.height);
  return cv.toDataURL("image/png");
}

/** The meeting room screen with your logo and office name (any size; drawn at the origin). */
export function drawOfficeScreen(ctx: CanvasRenderingContext2D, w: number, h: number, name: string, logo: HTMLImageElement | null) {
  const u = h / 32;
  ctx.save();
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, "#0F1E5C");
  g.addColorStop(1, "#2F5BEA");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const hasLogo = !!(logo && logo.complete && logo.naturalWidth);
  const pad = 3 * u;
  let textX = w / 2;
  if (hasLogo) {
    const box = h - pad * 2;
    const s = Math.min(box / logo!.naturalWidth, box / logo!.naturalHeight);
    const lw = logo!.naturalWidth * s, lh = logo!.naturalHeight * s;
    const lx = name ? pad + (box - lw) / 2 : (w - lw) / 2;
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.beginPath();
    ctx.roundRect(name ? pad - u : lx - u, pad - u, (name ? box : lw) + 2 * u, box + 2 * u, 2 * u);
    ctx.fill();
    ctx.drawImage(logo!, lx, pad + (box - lh) / 2, lw, lh);
    textX = pad + box + (w - pad - box) / 2;
  }
  if (name) {
    ctx.fillStyle = "#FFFFFF";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const maxW = hasLogo ? w - (h + pad) : w - pad * 2;
    let size = 8 * u;
    ctx.font = `800 ${size}px 'Space Grotesk', Inter, sans-serif`;
    while (ctx.measureText(name).width > maxW && size > 3 * u) {
      size -= 0.5 * u;
      ctx.font = `800 ${size}px 'Space Grotesk', Inter, sans-serif`;
    }
    ctx.fillText(name, textX, h / 2);
  }
  ctx.restore();
}

/** Floor 3's bean bags, in its pastels (picked by position). */
export const F3_BEANBAGS = ["#C4B5FD", "#FBCFB8", "#A7F3D0", "#FDE68A"];
