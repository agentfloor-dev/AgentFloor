// Who you can chat with on the chat page, grouped like the office, and a few things to ask each one.
import { HIRE_IDS, TEAM, TEAM_BY_ID, type Employee, type EmployeeId } from "../../shared/team";

export interface PeopleGroup {
  title: string;
  people: Employee[];
}

/** Everyone you can chat with, grouped by division. Hires only once they're hired. */
export function peopleGroups(hired: EmployeeId[] = []): PeopleGroup[] {
  const staff = TEAM.filter((e) => !(HIRE_IDS as readonly string[]).includes(e.id));
  const groups: PeopleGroup[] = [
    { title: "Front office", people: staff.filter((e) => e.id === "jason" || e.id === "rosa") },
    { title: "Business wing", people: staff.filter((e) => !e.studio && !e.launch && !e.commerce && !e.creative && !e.onchain && e.id !== "jason" && e.id !== "rosa") },
    { title: "App Studio", people: staff.filter((e) => e.studio) },
    { title: "Launch Studio", people: staff.filter((e) => e.launch) },
    { title: "Commerce Desk", people: staff.filter((e) => e.commerce) },
    { title: "Creative Studio", people: staff.filter((e) => e.creative) },
    { title: "Onchain Desk", people: staff.filter((e) => e.onchain) },
    { title: "Your hires", people: hired.map((id) => TEAM_BY_ID[id]).filter(Boolean) },
  ];
  return groups.filter((g) => g.people.length);
}

/** Search by name, role or what they're good at. */
export function matches(e: Employee, q: string): boolean {
  const s = q.trim().toLowerCase();
  if (!s) return true;
  return `${e.name} ${e.role} ${e.skills}`.toLowerCase().includes(s);
}

const SUGGEST: Partial<Record<EmployeeId, [string, string][]>> = {
  jason: [["Plan a launch", "for my candle shop's autumn set"], ["Check my numbers", "price, margin and break-even"], ["Write a reply", "to a customer who wants a refund"], ["Build a landing page", "for a dog-walking service"]],
  rosa: [["What can the team do?", "a quick tour of who does what"], ["Where do I start?", "for a small online shop"], ["How much can I use?", "today's free allowance"], ["Who should I ask?", "about prices for my menu"]],
  hana: [["Research a market", "coffee shops near offices"], ["Compare three tools", "for booking appointments"], ["Summarise a document", "attach a PDF and ask"], ["Find the facts", "on a claim I read online"]],
  leo: [["Write an About page", "for a family bakery"], ["Rewrite this", "clearer and friendlier"], ["Three headlines", "for my product launch"], ["A newsletter", "for this month's news"]],
  lukas: [["Check my margins", "price $18, cost $9.50"], ["Break-even", "for a second shop"], ["A simple budget", "for a 3-day team offsite"], ["Price it right", "a monthly subscription"]],
  amara: [["Review a contract", "attach it and ask"], ["Draft terms", "for my online shop"], ["A simple NDA", "for a freelancer"], ["What should I check", "before signing a lease"]],
  viktor: [["Read a wallet", "paste an address"], ["Check a token", "owner powers and liquidity"], ["Explain a transaction", "paste a hash"], ["Is this the official $AGFL?", "paste the address"]],
  theo: [["A decision memo", "second shop or delivery first?"], ["Weigh my options", "for next quarter"], ["Risks I'm missing", "in my plan"], ["Where to focus", "with a small team"]],
};

/** Four things to ask someone (their own, or from what they're good at). */
export function suggestionsFor(id: EmployeeId): [string, string][] {
  const own = SUGGEST[id];
  if (own) return own;
  const e = TEAM_BY_ID[id];
  const skills = (e?.skills ?? "").split(/[,.;]/).map((s) => s.trim()).filter((s) => s.length > 3).slice(0, 3);
  const out: [string, string][] = skills.map((s) => ["Help me with", s.charAt(0).toLowerCase() + s.slice(1)]);
  out.push(["Where would you start?", `if you were in my shoes, as our ${e?.role.toLowerCase() ?? "expert"}`]);
  return out.slice(0, 4);
}
