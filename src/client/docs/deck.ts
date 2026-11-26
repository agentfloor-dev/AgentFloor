// Kenji's deck spec → .pptx (pptxgenjs, in the browser). Themes are shared with the HTML preview.
import type PptxGenJSType from "pptxgenjs";
import type { DeckSpec, Slide } from "../../shared/docs";
import type { GeneratedImage } from "../../shared/images";

type PSlide = ReturnType<PptxGenJSType["addSlide"]>;

export interface DeckTheme {
  name: string;
  bg: string;
  title: string;
  text: string;
  accent: string;
  accent2: string;
  muted: string;
  sectionBg: string;
  sectionText: string;
  font: string;
  headFont: string;
}

export const THEMES: Record<DeckSpec["theme"], DeckTheme> = {
  agentfloor: {
    name: "AgentFloor",
    bg: "FFFFFF",
    title: "0F172A",
    text: "334155",
    accent: "2F5BEA",
    accent2: "FFB020",
    muted: "F5F7FF",
    sectionBg: "2F5BEA",
    sectionText: "FFFFFF",
    font: "Calibri",
    headFont: "Calibri",
  },
  midnight: {
    name: "Midnight",
    bg: "0F172A",
    title: "FFFFFF",
    text: "CBD5E1",
    accent: "60A5FA",
    accent2: "FFB020",
    muted: "1E293B",
    sectionBg: "1E293B",
    sectionText: "FFFFFF",
    font: "Calibri",
    headFont: "Calibri",
  },
  sunrise: {
    name: "Sunrise",
    bg: "FFF8F0",
    title: "7C2D12",
    text: "44403C",
    accent: "EA580C",
    accent2: "0F766E",
    muted: "FFEDD5",
    sectionBg: "EA580C",
    sectionText: "FFFFFF",
    font: "Georgia",
    headFont: "Georgia",
  },
};

export async function buildDeck(
  spec: DeckSpec,
  themeKey: DeckSpec["theme"] = spec.theme,
  images: Record<number, GeneratedImage> = {},
): Promise<Blob> {
  const { default: PptxGenJS } = await import("pptxgenjs");
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE"; // 13.33 x 7.5 in
  pptx.title = spec.title;
  pptx.company = "AgentFloor";
  const t = THEMES[themeKey];
  const W = 13.33;

  const addTitle = (s: PSlide, text: string, y = 0.55) =>
    s.addText(text, { x: 0.7, y, w: W - 1.4, h: 0.9, fontFace: t.headFont, fontSize: 30, bold: true, color: t.title });
  const accentBar = (s: PSlide) => s.addShape("rect", { x: 0.7, y: 1.45, w: 1.1, h: 0.08, fill: { color: t.accent2 }, line: { color: t.accent2 } });
  const footer = (s: PSlide, n: number) =>
    s.addText(`${spec.title}  ·  ${n}`, { x: 0.7, y: 7.0, w: W - 1.4, h: 0.3, fontSize: 10, color: t.text, fontFace: t.font, align: "right", transparency: 30 });

  spec.slides.forEach((sl: Slide, i: number) => {
    const s = pptx.addSlide();
    s.background = { color: sl.layout === "section" ? t.sectionBg : t.bg };
    if (sl.notes) s.addNotes(sl.notes);
    switch (sl.layout) {
      case "title":
        s.addShape("rect", { x: 0, y: 0, w: 0.35, h: 7.5, fill: { color: t.accent }, line: { color: t.accent } });
        s.addText(sl.title, { x: 1.0, y: 2.3, w: W - 2, h: 1.6, fontFace: t.headFont, fontSize: 44, bold: true, color: t.title });
        s.addShape("rect", { x: 1.0, y: 3.95, w: 1.4, h: 0.1, fill: { color: t.accent2 }, line: { color: t.accent2 } });
        if (sl.subtitle) s.addText(sl.subtitle, { x: 1.0, y: 4.2, w: W - 2, h: 1, fontFace: t.font, fontSize: 20, color: t.text });
        break;
      case "section":
        s.addText(sl.title, { x: 0.9, y: 2.6, w: W - 1.8, h: 1.4, fontFace: t.headFont, fontSize: 40, bold: true, color: t.sectionText });
        if (sl.subtitle) s.addText(sl.subtitle, { x: 0.9, y: 4.0, w: W - 1.8, h: 0.8, fontFace: t.font, fontSize: 20, color: t.sectionText, transparency: 15 });
        break;
      case "two-column": {
        addTitle(s, sl.title);
        accentBar(s);
        const colW = (W - 1.4 - 0.5) / 2;
        [
          [sl.leftTitle, sl.left ?? []],
          [sl.rightTitle, sl.right ?? []],
        ].forEach(([head, items], ci) => {
          const x = 0.7 + ci * (colW + 0.5);
          s.addShape("roundRect", { x, y: 1.9, w: colW, h: 4.8, fill: { color: t.muted }, line: { color: t.muted }, rectRadius: 0.12 });
          if (head) s.addText(head as string, { x: x + 0.3, y: 2.05, w: colW - 0.6, h: 0.6, fontSize: 20, bold: true, color: t.accent, fontFace: t.headFont });
          s.addText(
            (items as string[]).map((b) => ({ text: b, options: { bullet: true, breakLine: true } })),
            { x: x + 0.3, y: head ? 2.7 : 2.1, w: colW - 0.6, h: 3.8, fontSize: 17, color: t.text, fontFace: t.font, valign: "top", paraSpaceAfter: 8 },
          );
        });
        break;
      }
      case "quote":
        s.addText("“", { x: 0.8, y: 1.0, w: 1.5, h: 1.5, fontSize: 120, color: t.accent2, fontFace: "Georgia" });
        s.addText(sl.quote ?? sl.title, { x: 1.6, y: 2.0, w: W - 3.2, h: 2.8, fontSize: 30, italic: true, color: t.title, fontFace: t.headFont, valign: "middle" });
        if (sl.author) s.addText(`— ${sl.author}`, { x: 1.6, y: 4.9, w: W - 3.2, h: 0.6, fontSize: 18, color: t.text, fontFace: t.font });
        break;
      case "stats": {
        addTitle(s, sl.title);
        accentBar(s);
        const stats = sl.stats ?? [];
        const n = Math.max(1, stats.length);
        const boxW = (W - 1.4 - (n - 1) * 0.4) / n;
        stats.forEach((st, si) => {
          const x = 0.7 + si * (boxW + 0.4);
          s.addShape("roundRect", { x, y: 2.4, w: boxW, h: 3, fill: { color: t.muted }, line: { color: t.muted }, rectRadius: 0.15 });
          s.addText(st.value, { x, y: 2.7, w: boxW, h: 1.4, fontSize: 48, bold: true, color: t.accent, align: "center", fontFace: t.headFont });
          s.addText(st.label, { x: x + 0.2, y: 4.1, w: boxW - 0.4, h: 1, fontSize: 16, color: t.text, align: "center", fontFace: t.font });
        });
        break;
      }
      case "image-placeholder":
        addTitle(s, sl.title);
        accentBar(s);
        if (images[i]) {
          const img = images[i];
          s.addImage({ data: img.dataUrl.replace(/^data:/, ""), x: 0.7, y: 1.9, w: 7.2, h: 4.8, sizing: { type: "cover", w: 7.2, h: 4.8 }, altText: sl.imageBrief ?? sl.title });
          s.addText("AI-generated", { x: 6.3, y: 6.35, w: 1.5, h: 0.3, fontSize: 9, color: "FFFFFF", fill: { color: "0F172A", transparency: 30 }, align: "center", fontFace: t.font });
        } else {
          s.addShape("roundRect", { x: 0.7, y: 1.9, w: 7.2, h: 4.8, fill: { color: t.muted }, line: { color: t.accent, dashType: "dash" }, rectRadius: 0.12 });
          s.addText(`Image: ${sl.imageBrief ?? "to be added"}`, { x: 1.0, y: 3.6, w: 6.6, h: 1.4, fontSize: 14, color: t.text, align: "center", italic: true, fontFace: t.font });
        }
        if (sl.bullets?.length) {
          s.addText(
            sl.bullets.map((b) => ({ text: b, options: { bullet: true, breakLine: true } })),
            { x: 8.3, y: 2.0, w: 4.3, h: 4.6, fontSize: 17, color: t.text, fontFace: t.font, valign: "top", paraSpaceAfter: 8 },
          );
        }
        break;
      default:
        addTitle(s, sl.title);
        accentBar(s);
        s.addText(
          (sl.bullets ?? []).map((b) => ({ text: b, options: { bullet: true, breakLine: true } })),
          { x: 0.7, y: 1.9, w: W - 1.4, h: 4.9, fontSize: 22, color: t.text, fontFace: t.font, valign: "top", paraSpaceAfter: 12 },
        );
    }
    if (sl.layout !== "title" && sl.layout !== "section") footer(s, i + 1);
  });
  const out = (await pptx.write({ outputType: "blob" })) as Blob;
  return out;
}
