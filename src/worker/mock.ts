// Demo-mode output: believable, role-appropriate canned content at zero cost.
import type { Delegation, Round } from "../shared/api";
import { TEAM_BY_ID, type EmployeeId } from "../shared/team";

const KEYWORDS: Partial<Record<EmployeeId, string[]>> = {
  hana: ["research", "compare", "competitor", "market", "find", "trend", "riset", "cari", "banding", "survey", "study"],
  leo: ["write", "article", "blog", "email", "copy", "caption", "script", "post", "tulis", "artikel", "story", "newsletter"],
  sofia: ["number", "revenue", "data", "spreadsheet", "kpi", "chart", "analy"],
  lukas: ["budget", "price", "pricing", "cost", "forecast", "business plan", "break-even", "margin", "invoice", "cash flow", "anggaran", "harga", "biaya", "modal", "untung"],
  amara: ["contract", "legal", "nda", "agreement", "terms", "privacy policy", "clause", "kontrak", "hukum", "perjanjian", "pasal"],
  diego: ["sales", "cold email", "proposal", "pitch", "lead", "prospect", "follow-up", "penawaran", "prospek", "jualan"],
  yuna: ["video", "reels", "youtube", "storyboard", "shorts", "skrip video", "konten video"],
  ingrid: ["fact", "verify", "true", "check", "cek fakta", "benar", "hoax"],
  clara: ["product requirement", "user story", "prd", "feature list", "roadmap", "mvp"],
  henrik: ["architecture", "arsitektur", "tech stack", "system design"],
  aiko: ["ux", "ui design", "wireframe", "user flow"],
  mateo: ["frontend", "react", "mobile app", "android", "ios"],
  felix: ["backend", "rest api", "endpoint", "server"],
  priya: ["database", "sql", "schema", "tabel"],
  zoe: ["test plan", "qa", "bug", "testing"],
  kofi: ["security", "keamanan", "vulnerab", "owasp"],
  bruno: ["devops", "docker", "deploy", "ci/cd", "pipeline"],
  ada: ["code review", "tech lead", "review kode"],
  marcus: ["go-to-market", "launch plan", "rencana peluncuran", "growth"],
  sienna: ["brand", "tagline", "positioning", "nama produk"],
  hugo: ["seo", "keyword", "kata kunci", "google search"],
  freya: ["content calendar", "kalender konten", "instagram", "tiktok"],
  rafael: ["ads", "iklan", "meta ads", "google ads"],
  oscar: ["email", "newsletter", "crm"],
  camille: ["press release", "siaran pers", "media pitch", "pr "],
  jonas: ["kpi", "metrics", "analytics", "dashboard"],
  owen: ["online shop", "marketplace", "e-commerce", "ecommerce", "sell online"],
  margot: ["product listing", "product description", "product title"],
  arjun: ["pricing", "margin", "bundle", "voucher", "discount"],
  elif: ["customer complaint", "refund", "returns", "customer service"],
  sven: ["stock", "inventory", "restock", "packing", "shipping"],
  beatriz: ["reviews", "rating", "buyer feedback"],
  dante: ["video idea", "content idea", "hook", "reels", "youtube video"],
  hazel: ["script", "voice-over", "voiceover"],
  soren: ["storyboard", "shot list", "motion"],
  valentina: ["thumbnail", "cover art", "title card"],
  kwame: ["podcast", "audio", "episode"],
  nadia: ["smart contract", "contract review", "owner powers"],
  felipe: ["tokenomics", "vesting", "token supply", "allocation"],
  ines: ["holders", "onchain data", "whale"],
  tobias: ["approval", "revoke", "phishing", "drainer", "seed phrase"],
  mei: ["whitepaper", "litepaper", "token faq", "readme"],
  nora: ["ai agent", "chatbot", "agent design", "assistant persona"],
  elias: ["system prompt", "prompt engineering", "instructions for an ai"],
  kai: ["mcp", "tool definition", "function calling", "json schema"],
  sasha: ["eval", "test the agent", "red team", "jailbreak test"],
  nils: ["deploy the agent", "chat widget", "erc-8004", "agent registration"],
  milo: ["game idea", "game design", "game mechanic", "game rules"],
  harper: ["level design", "difficulty curve", "tile map"],
  celeste: ["pixel art", "sprite", "sprite sheet"],
  ezra: ["chiptune", "sound effect", "game music"],
  lena: ["playtest", "game bug", "game balance"],
  iris: ["customer support", "support playbook", "escalation"],
  otto: ["help center", "help article", "faq page"],
  ruby: ["customer messages", "reply to customers", "inbox"],
  silas: ["refund policy", "return policy", "shipping policy"],
  jade: ["support metrics", "top questions", "ticket trends"],
  kenji: ["design", "logo", "layout", "brand", "visual", "palette", "ui", "desain", "poster", "slide"],
  omar: ["code", "app", "website", "api", "formula", "automate", "bug", "kode", "aplikasi", "excel formula", "software"],
  chloe: ["marketing", "launch", "campaign", "social", "instagram", "promote", "audience", "pemasaran", "promosi", "tiktok"],
  elena: ["translate", "translation", "terjemah", "japanese", "english version", "spanish", "bahasa"],
};

export function mockPlan(task: string): { note: string; delegations: Delegation[] } {
  const t = task.toLowerCase();
  const scored = (Object.keys(KEYWORDS) as EmployeeId[])
    .map((id) => ({ id, score: KEYWORDS[id]!.filter((k) => t.includes(k)).length }))
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((s) => s.id);
  const ids: EmployeeId[] = scored.length ? scored : ["hana", "leo"];
  return {
    note: `Demo plan: ${ids.map((id) => TEAM_BY_ID[id].name).join(", ")} will handle this.`,
    delegations: ids.map((id) => ({
      employeeId: id,
      instruction: `Handle the ${TEAM_BY_ID[id].role.toLowerCase()} part of the visitor's task.`,
      expectedOutput: "A short, practical report.",
    })),
  };
}

function clip(s: string, n: number): string {
  const one = s.replace(/\s+/g, " ").trim();
  return one.length > n ? `${one.slice(0, n - 1)}…` : one;
}

const REPORTS: Partial<Record<EmployeeId, (topic: string) => string>> = {
  hana: (topic) => `### Research notes
- **Context:** key background for "${topic}".
- **What others do:** three common approaches, each with a clear strength and weakness.
- **Opportunity:** the gap that a focused, simple offer can fill.

| Option | Strength | Watch out for |
|---|---|---|
| Approach A | Fast to start | Hard to stand out |
| Approach B | Strong loyalty | Slower growth |
| Approach C | Low cost | Needs consistency |`,
  leo: (topic) => `### Draft copy
**Headline:** Make "${topic}" feel effortless.

**Body:** A short, warm paragraph that explains the value in plain words, followed by one clear call to action.

**Tagline options**
1. Simple. Useful. Yours.
2. Less hassle, more done.
3. Built for real days.`,
  sofia: (topic) => `### Numbers
| Item | Low | Expected | High |
|---|---|---|---|
| Setup | 1,000 | 1,500 | 2,200 |
| Monthly running | 300 | 450 | 700 |
| Marketing | 200 | 400 | 800 |

*Placeholder figures for "${topic}" — replace them with your own quotes before deciding.*`,
  kenji: () => `### Visual direction
- **Mood:** clean, friendly, confident.
- **Palette:** deep blue, warm yellow accent, lots of white space.
- **Layout:** one bold headline, one supporting image, one button — nothing else above the fold.`,
  omar: () => `### Technical plan
1. Start with the simplest working version (no custom backend if a hosted tool will do).
2. Automate the repetitive step first — it saves the most time.
3. Add tracking from day one so you can see what people actually use.`,
  chloe: (topic) => `### Marketing plan
- **Audience:** the people who feel the problem behind "${topic}" every week.
- **Channels:** Instagram + short video for reach, email for conversion.
- **Launch week:** teaser (day 1), story (day 3), offer (day 5), recap (day 7).`,
  elena: () => `### Translation notes
- Kept names, numbers and links unchanged.
- Adjusted idioms so they sound natural rather than literal.
- Flagged two phrases that may need a local check.`,
};

export function mockReport(id: EmployeeId, task: string): string {
  const make = REPORTS[id];
  return make ? make(clip(task, 60)) : `### Notes\n- Practical notes for "${clip(task, 60)}".`;
}

export function mockFinal(task: string, rounds: Round[]): string {
  const people = rounds.flatMap((r) => r.delegations.map((d) => TEAM_BY_ID[d.employeeId]));
  const body = rounds
    .flatMap((r) => r.delegations)
    .map((d) => d.report)
    .join("\n\n");
  const credits = people.length
    ? `*Prepared by ${people.map((p) => `${p.name} (${p.role.toLowerCase()})`).join(", ")}.*`
    : "*Prepared by Jason.*";
  return `# ${clip(task, 70)}

> **Demo mode:** this is sample output so you can see how the team works. Real AI answers appear when the service is fully available.

${body || "A short, direct answer to your request would appear here."}

${credits}`;
}

export function mockChat(id: EmployeeId): string {
  const e = TEAM_BY_ID[id];
  return `Hi, I'm ${e.name}, the ${e.role.toLowerCase()} here. (Demo mode — I'm giving a sample reply right now.) ${e.bio} Tell me what you're working on and I'll share how I'd approach it.`;
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const demoDelay = () => sleep(600 + Math.random() * 900);
