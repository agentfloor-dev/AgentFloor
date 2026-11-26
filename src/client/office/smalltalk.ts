// Break-room small talk: short scripted exchanges (no AI, no quota). Each one is an opener and a
// reply; some openers belong to a particular person so their personality shows.
import type { EmployeeId } from "../../shared/team";

export interface Exchange {
  open: string;
  reply: string;
  /** Chance the speaker (or both) laugh afterwards. */
  laugh?: boolean;
}

const GENERIC: Exchange[] = [
  { open: "How's your week going?", reply: "Busy, but the good kind of busy!" },
  { open: "Any plans for the weekend?", reply: "Sleeping in. Big plans." , laugh: true },
  { open: "Did you try the new espresso?", reply: "Twice already. Don't tell Jason!", laugh: true },
  { open: "This sofa is way too comfy.", reply: "Dangerous. I might never get up." },
  { open: "Who left cake in the kitchen?", reply: "No idea, but it's gone now.", laugh: true },
  { open: "Have you seen the new task board?", reply: "Yes! Watching cards move is weirdly satisfying." },
  { open: "Lunch later?", reply: "Only if it's noodles." },
  { open: "Nice shoes, by the way!", reply: "Thanks! Finally broke them in." },
  { open: "I need a vacation.", reply: "We all do. Beach?", laugh: true },
  { open: "Remember last week's deadline?", reply: "Don't remind me…", laugh: true },
  { open: "What are you listening to lately?", reply: "Lo-fi beats, nonstop." },
  { open: "The view from the window is great today.", reply: "Look at that sky!" },
];

const PERSONAL: Partial<Record<EmployeeId, Exchange[]>> = {
  jason: [
    { open: "Great work this week, team.", reply: "Thanks, boss! Bonus? 😄", laugh: true },
    { open: "Ten minutes, then back to it!", reply: "Make it fifteen?", laugh: true },
  ],
  hana: [
    { open: "I read a study about coffee and focus…", reply: "Let me guess: more coffee?", laugh: true },
    { open: "Fun fact: octopuses have three hearts.", reply: "Hana, how do you know everything?" },
  ],
  leo: [
    { open: "This is my fourth coffee. Is that bad?", reply: "Only if you count them.", laugh: true },
    { open: "I wrote a haiku about Mondays.", reply: "Please, no.", laugh: true },
  ],
  sofia: [
    { open: "Coffee breaks are up 12% this month.", reply: "You tracked that?!", laugh: true },
    { open: "I made a chart of our snack budget.", reply: "Of course you did." },
  ],
  kenji: [
    { open: "That poster's font is driving me crazy.", reply: "It's fine… isn't it?" },
    { open: "Whoever picked this rug has good taste.", reply: "Pretty sure that was you." },
  ],
  pablo: [
    { open: "I sketched everyone on the sofa.", reply: "Let me see! …Is that me?", laugh: true },
    { open: "Clouds look like paint strokes today.", reply: "Only you'd notice that." },
  ],
  omar: [
    { open: "It works on my machine.", reply: "Classic Omar.", laugh: true },
    { open: "I fixed a bug by deleting one line.", reply: "The best kind of fix." },
  ],
  chloe: [
    { open: "Selfie for the team account?", reply: "Only if I can fix my hair first!", laugh: true },
    { open: "Our last post went kind of viral!", reply: "No way, show me!" },
  ],
  grace: [
    { open: "I took notes on this conversation.", reply: "Of course you did, Grace.", laugh: true },
    { open: "Tea, anyone? I brought jasmine.", reply: "Ooh, yes please." },
  ],
  lucia: [
    { open: "Quick check: who's free after lunch?", reply: "Free is a strong word…", laugh: true },
    { open: "I colour-coded the task board again.", reply: "It's beautiful. A little scary, but beautiful." },
  ],
  lukas: [
    { open: "This coffee costs 3.2% more than last month.", reply: "You noticed THAT?", laugh: true },
    { open: "I built a spreadsheet for my weekend.", reply: "Does it have formulas for fun?", laugh: true },
  ],
  amara: [
    { open: "Technically, that snack is shared property.", reply: "Objection!", laugh: true },
    { open: "Always read the fine print. Even on cereal boxes.", reply: "What does yours say?" },
  ],
  diego: [
    { open: "I could sell ice to a penguin.", reply: "Please don't try.", laugh: true },
    { open: "Closed a deal before my coffee was cold!", reply: "Nice one, Diego!" },
  ],
  yuna: [
    { open: "This hallway would make a great tracking shot.", reply: "Only you see the world in frames." },
    { open: "Hook in two seconds, or they scroll away.", reply: "Like this conversation?", laugh: true },
  ],
  ingrid: [
    { open: "Actually, that fun fact is only half true.", reply: "Of course you checked.", laugh: true },
    { open: "I found the original source from 1998.", reply: "Ingrid, that's dedication." },
  ],
  viktor: [
    { open: "Someone just paid more in gas than for their coffee.", reply: "Ouch.", laugh: true },
    { open: "Fun fact: the chain never sleeps.", reply: "Neither do you, apparently." },
  ],
  elena: [
    { open: "In Spanish we call this a 'sobremesa'.", reply: "Teach me more words!" },
    { open: "I'm learning my sixth language.", reply: "I can barely do one!", laugh: true },
  ],
};

export function pickExchange(speaker: EmployeeId): Exchange {
  const mine = PERSONAL[speaker] ?? [];
  const pool = Math.random() < 0.45 && mine.length ? mine : GENERIC;
  return pool[Math.floor(Math.random() * pool.length)];
}

export const LAUGHS = ["😂 Haha!", "😄", "Hahaha!", "🤣"];
export const SOLO = ["☕ Mmm, good coffee.", "😌 Ahh, needed this.", "🎶 Hums a tune", "📱 Checking messages", "🤔 Daydreaming…"];
export const PINGPONG = ["🏓 Rally!", "🏓 Nice shot!", "🏓 Ooh, close one!", "🏓 Your serve!"];
