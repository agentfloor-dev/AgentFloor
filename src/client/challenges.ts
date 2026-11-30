// The daily challenges and the streak rules (pure, so they can be tested).
import type { OutputKind } from "./store";

export interface Challenge {
  title: string;
  task: string;
  /** the output to pick for it (auto if not set) */
  output?: OutputKind;
}

export const CHALLENGES: Challenge[] = [
  { title: "Your one-line pitch", task: "Write five one-sentence pitches for my business or project, each from a different angle, and say which one is strongest and why." },
  { title: "Clear out the inbox", task: "Draft three short, friendly email replies I can reuse: saying no politely, asking for more time, and following up after no answer." },
  { title: "A week of posts", task: "Plan a week of social posts for my business: one idea per day with the hook and the caption.", output: "text" },
  { title: "Budget in five minutes", task: "Make a simple monthly budget spreadsheet with income, fixed costs, variable costs and what's left, with formulas.", output: "sheet" },
  { title: "Know your rivals", task: "Research three competitors in my field and compare them in a table: what they offer, price range, strengths and gaps I could use." },
  { title: "The FAQ nobody wrote", task: "Write the ten questions my customers most likely ask, with short, clear answers." },
  { title: "Three slides, one idea", task: "Make a three-slide deck that explains my business to someone in 60 seconds.", output: "slides" },
  { title: "Fix one process", task: "Pick one task small teams repeat every week and write a simple checklist that saves time, with who does what." },
  { title: "A better About page", task: "Write a warm, specific About section for my website in under 150 words, plus a one-line version." },
  { title: "Ask the right questions", task: "Write ten good questions to ask customers in a five-minute interview, to learn what they really need." },
  { title: "Your logo, sketched", task: "Paint a simple, modern logo idea for my business: a clean symbol on a plain background.", output: "image" },
  { title: "Plan the quarter", task: "Write a one-page plan for the next three months: three goals, how I'll measure them, and the first step for each." },
  { title: "Turn a complaint around", task: "Write a reply to an unhappy customer whose order arrived late and damaged: apologise, fix it and keep them." },
  { title: "Price check", task: "Help me set a price: list the questions to answer, a simple cost-plus calculation and a table of three price options with pros and cons." },
  { title: "A one-page website", task: "Build a one-page website for my business with what I do, why me, and how to get in touch.", output: "site" },
  { title: "Meeting in a minute", task: "Write a 20-minute weekly team meeting agenda with timings, and a template for the notes." },
  { title: "The elevator story", task: "Turn what my business does into a short story (under 120 words) I could tell out loud in 30 seconds." },
  { title: "Hire smarter", task: "Write a job post for a part-time helper in my business: what they'll do, must-haves, nice-to-haves, and three interview questions." },
  { title: "Launch something small", task: "Plan a tiny launch for one new product or service: the goal, three channels, a five-day timeline and one email." },
  { title: "Spot the risks", task: "List the five biggest risks for a small online business like mine and one simple way to reduce each." },
  { title: "Write the welcome", task: "Write a welcome email for new customers or subscribers: thank them, set expectations and give one useful tip." },
  { title: "Numbers that matter", task: "Suggest the five numbers I should track every week for my business, why each matters and where to find it." },
  { title: "Make it shorter", task: "Explain my business in three versions: 10 words, 25 words and 50 words." },
  { title: "A video in 30 seconds", task: "A 30-second video idea for my business, for Instagram or TikTok.", output: "creative" },
  { title: "Thank your customers", task: "Write three short thank-you messages for different customers (first order, repeat customer, a kind review)." },
  { title: "Learn something new", task: "Teach me one skill that would help my business in a five-step plan I can follow this week, with a short practice task." },
  { title: "Your weekly ritual", task: "Design a 30-minute Friday review routine for a small business owner: what to check, what to write down and what to plan." },
  { title: "Name it", task: "Give me ten name ideas for a new product or side project, with a one-line reason for each and your top three." },
  { title: "Explain it simply", task: "Explain how AI employees could help a small business this month, in plain words, with three examples I could try today." },
  { title: "Tidy the numbers", task: "Make a spreadsheet to track invoices: client, amount, sent date, due date, paid date and a column that shows what's overdue.", output: "sheet" },
];

const dayNumber = (day: string) => Math.floor(Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)) / 86_400_000);

/** Today's challenge (the same for everyone on the same date). */
export function challengeFor(day: string): Challenge {
  return CHALLENGES[((dayNumber(day) % CHALLENGES.length) + CHALLENGES.length) % CHALLENGES.length];
}

/** Days in a row, ending today (or yesterday, if today isn't done yet). */
export function streakOf(done: string[], today: string): number {
  const set = new Set(done);
  let d = dayNumber(today);
  if (!set.has(today)) d -= 1;
  let n = 0;
  const iso = (x: number) => new Date(x * 86_400_000).toISOString().slice(0, 10);
  while (set.has(iso(d))) {
    n++;
    d--;
  }
  return n;
}

