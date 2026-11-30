// Presentation mode, the pure part: a result becomes a few slides (title, bullets, who presents it and
// what they say). No browser APIs here, so it can be tested.
import { TEAM, type EmployeeId } from "../shared/team";
import type { DeckSpec } from "../shared/docs";
import type { Result } from "./store";

/** Markdown to plain words (good enough for slides and voices). */
function plain(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/^\s*\|?\s*:?-{3,}.*$/gm, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[#>*_`|~]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** The first part of a text, cut at a sentence end, as plain words. */
export function speakableText(md: string, max: number): string {
  const t = plain(md.replace(/\*?(?:Prepared|Made|Handled) by[^\n]*\*?/gi, "").replace(/https?:\/\/\S+/g, ""));
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  return end > max * 0.5 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}

export interface Slide {
  title: string;
  bullets: string[];
  speaker: EmployeeId;
  /** what they say (short) */
  say: string;
}

export const PRESENT_LIMITS = { slides: 8, bullets: 5, say: 380 } as const;

const clean = (s: string) => s.replace(/[*_`>#]/g, "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/\s+/g, " ").trim();
export const short = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, s.lastIndexOf(" ", n - 1) > n * 0.5 ? s.lastIndexOf(" ", n - 1) : n - 1)}…`);

/** The people credited in a result ("*Prepared by Hana (research) and Leo (writing).*"), in order. */
export function creditedPeople(md: string): EmployeeId[] {
  const line = /\*?(?:prepared|made|handled|written|reviewed|minutes)\s+by[^\n]*/i.exec(md)?.[0] ?? "";
  // in the order they're named in the credit line
  return TEAM.map((e) => ({ id: e.id, at: line.search(new RegExp(`\\b${e.name}\\b`)) }))
    .filter((x) => x.at >= 0)
    .sort((a, b) => a.at - b.at)
    .map((x) => x.id);
}

/** Split a result into slides: a title slide, then one per level-2 section. */
export function buildSlides(r: Pick<Result, "title" | "markdown" | "extra">): Slide[] {
  const md = r.markdown.replace(/\r/g, "");
  const kitSections = r.extra && "sections" in r.extra && Array.isArray((r.extra as { sections?: unknown }).sections) ? ((r.extra as { sections: { who: EmployeeId; markdown: string }[] }).sections) : null;
  const people = creditedPeople(md);
  const parts = md.split(/^##\s+/m);
  const intro = parts[0].replace(/^#\s+.*$/m, "").trim();
  const sections = parts.slice(1).map((p) => {
    const [head, ...rest] = p.split("\n");
    return { title: clean(head), body: rest.join("\n") };
  });
  const bulletsOf = (body: string) => {
    const items = body.split("\n").map((l) => /^\s*(?:[-*•]|\d+[.)])\s+(.+)$/.exec(l)?.[1]).filter((x): x is string => !!x).map(clean).filter((x) => x.length > 2);
    if (items.length) return items.slice(0, PRESENT_LIMITS.bullets).map((b) => short(b, 110));
    // no list: the first sentences (tables become their first rows)
    const rows = body.split("\n").filter((l) => /^\s*\|.*\|\s*$/.test(l) && !/^\s*\|?\s*:?-{3,}/.test(l)).slice(1, 1 + PRESENT_LIMITS.bullets).map((l) => clean(l.replace(/\|/g, " · ").replace(/^ · | · $/g, "")));
    if (rows.length) return rows.map((b) => short(b, 110));
    const text = clean(plain(body));
    return (text.match(/[^.!?]+[.!?]+/g) ?? [text]).map((s) => s.trim()).filter(Boolean).slice(0, 3).map((b) => short(b, 120));
  };
  const lead: EmployeeId = people[0] ?? "jason";
  const slides: Slide[] = [{ title: r.title, bullets: bulletsOf(intro).slice(0, 2), speaker: "jason", say: speakableText(`${r.title}. ${intro}`, 240) || r.title }];
  sections.slice(0, PRESENT_LIMITS.slides - 1).forEach((s, i) => {
    const kitWho = kitSections?.find((k) => k.markdown.includes(s.title.slice(0, 24)))?.who;
    const speaker = kitWho ?? (people.length ? people[i % people.length] : lead);
    slides.push({ title: s.title, bullets: bulletsOf(s.body), speaker, say: speakableText(`${s.title}. ${s.body}`, PRESENT_LIMITS.say) || s.title });
  });
  if (slides.length === 1 && md.length > 200) {
    // no sections: a second slide with the main points
    slides.push({ title: "The main points", bullets: bulletsOf(md.replace(/^#\s+.*$/m, "")), speaker: lead, say: speakableText(md, PRESENT_LIMITS.say) });
  }
  return slides;
}


/** The same slides as a deck spec (for .pptx, Google Slides and Canva): presenter and words in the notes. */
export function slidesToDeck(title: string, slides: Slide[], name: (id: EmployeeId) => string = (id) => TEAM.find((e) => e.id === id)?.name ?? "The team"): DeckSpec {
  const cut = (s: string, n: number) => (s.length <= n ? s : short(s, n));
  return {
    title: cut(title, 140),
    theme: "agentfloor",
    slides: slides.slice(0, 15).map((s, i) =>
      i === 0
        ? { layout: "title" as const, title: cut(s.title, 140), subtitle: cut(s.bullets[0] ?? "Made by the AgentFloor team", 240), notes: cut(`${name(s.speaker)}: ${s.say}`, 1200) }
        : s.bullets.length
          ? { layout: "bullets" as const, title: cut(s.title, 140), bullets: s.bullets.slice(0, 8).map((b) => cut(b, 240)), notes: cut(`${name(s.speaker)}: ${s.say}`, 1200) }
          : { layout: "section" as const, title: cut(s.title, 140), notes: cut(`${name(s.speaker)}: ${s.say}`, 1200) },
    ),
  };
}
