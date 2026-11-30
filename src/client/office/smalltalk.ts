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
  clara: [
    { open: "Quick question: who is this feature for?", reply: "You ask that every single day.", laugh: true },
    { open: "Let's cut it from version one.", reply: "You say that about everything!" },
  ],
  henrik: [
    { open: "I drew the whole system on one napkin.", reply: "Frame it. Seriously." },
    { open: "Every folder has a reason to exist.", reply: "Even 'misc'?", laugh: true },
  ],
  aiko: [
    { open: "That button is two pixels too small.", reply: "Nobody else would notice." },
    { open: "Empty states deserve love too.", reply: "Only you would say that.", laugh: true },
  ],
  mateo: [
    { open: "The animation finally feels smooth!", reply: "Sixty frames of joy.", laugh: true },
    { open: "Tested it on my phone in the elevator.", reply: "Dedication." },
  ],
  felix: [
    { open: "The API is done. Tests too.", reply: "Before lunch? Show-off.", laugh: true },
    { open: "It works on my machine.", reply: "That's what the mug says." },
  ],
  priya: [
    { open: "I found a duplicate row. In the wild.", reply: "Did you name it?", laugh: true },
    { open: "An index a day keeps the slow queries away.", reply: "Put that on a poster." },
  ],
  zoe: [
    { open: "I typed a whole emoji story into the login field.", reply: "And?", laugh: true },
    { open: "Found three bugs before coffee.", reply: "Please never test my code." },
  ],
  kofi: [
    { open: "You left your screen unlocked.", reply: "I was gone for ten seconds!" },
    { open: "Never put secrets in the code.", reply: "Not even a tiny one?", laugh: true },
  ],
  bruno: [
    { open: "The pipeline is green. All green.", reply: "Best colour there is." },
    { open: "I automated making coffee.", reply: "Finally, a real use case.", laugh: true },
  ],
  ada: [
    { open: "Clever code is a bug that hasn't happened yet.", reply: "Writing that one down." },
    { open: "Simple, tested, easy to change.", reply: "Your three favourite words.", laugh: true },
  ],
  marcus: [
    { open: "What's the goal for this launch? A number, please.", reply: "You ask that every Monday.", laugh: true },
    { open: "Ship it, then shout about it.", reply: "In that order, ideally." },
  ],
  sienna: [
    { open: "I have forty taglines. One is right.", reply: "Which one?" },
    { open: "That colour feels a bit too loud.", reply: "Colours can be loud?", laugh: true },
  ],
  hugo: [
    { open: "Nobody searches for that. Trust me, I checked.", reply: "Of course you did." },
    { open: "Page titles are the most underrated words online.", reply: "Put that on a mug.", laugh: true },
  ],
  freya: [
    { open: "Tuesday at seven is the golden hour.", reply: "For coffee?" , laugh: true },
    { open: "The calendar is full until next month!", reply: "And colour-coded, I assume." },
  ],
  rafael: [
    { open: "Headline B is winning by twelve percent.", reply: "Poor headline A.", laugh: true },
    { open: "Small budget, sharp audience.", reply: "Your motto?" },
  ],
  oscar: [
    { open: "A subject line is a tiny promise.", reply: "That's almost poetic." },
    { open: "Never send an email at 3 a.m.", reply: "Says the man reading his inbox right now.", laugh: true },
  ],
  camille: [
    { open: "The first line has to earn the second.", reply: "Old newsroom rule?" },
    { open: "I need a quote, and I need it now.", reply: "Here's one: 'I need coffee.'", laugh: true },
  ],
  jonas: [
    { open: "How will we know it worked?", reply: "You always ask that.", laugh: true },
    { open: "I drew the dashboard before we launched.", reply: "Of course you did." },
  ],
  owen: [
    { open: "Would you buy it? Honestly?", reply: "You ask that about everything.", laugh: true },
    { open: "Three products that sell beat thirty that don't.", reply: "Hero products, got it." },
  ],
  margot: [
    { open: "The first five words of a title do all the work.", reply: "And the other ninety-five?" , laugh: true },
    { open: "Nobody reads a wall of text on a phone.", reply: "Bullets it is." },
  ],
  arjun: [
    { open: "A discount that loses money is just a donation.", reply: "Put that on the wall.", laugh: true },
    { open: "Free shipping over a threshold. Always.", reply: "And the threshold is?" },
  ],
  elif: [
    { open: "That angry buyer just left five stars.", reply: "How do you do that?", laugh: true },
    { open: "Say sorry first, explain second.", reply: "Works for people too." },
  ],
  sven: [
    { open: "We sell out of the blue one every Friday.", reply: "So order more blue ones?", laugh: true },
    { open: "Reorder point, not panic point.", reply: "Your motto?" },
  ],
  beatriz: [
    { open: "Twelve reviews say the box is too small.", reply: "That's a pattern." },
    { open: "One-star reviews are free advice.", reply: "Very expensive free advice.", laugh: true },
  ],
  dante: [
    { open: "If it doesn't land in two seconds, it doesn't land.", reply: "You say that about lunch too.", laugh: true },
    { open: "Start with the ending. Then cut to it.", reply: "Very mysterious." },
  ],
  hazel: [
    { open: "I cut the script in half. It's better.", reply: "It always is." },
    { open: "Nobody talks like that. Read it out loud.", reply: "Out loud? In the office?", laugh: true },
  ],
  soren: [
    { open: "That transition is doing a lot of work.", reply: "Too much?" },
    { open: "Frame six is my favourite frame.", reply: "You have a favourite frame?", laugh: true },
  ],
  valentina: [
    { open: "Can you read the title from across the room?", reply: "I can read it from floor 1.", laugh: true },
    { open: "Big face, three words, one colour.", reply: "The thumbnail rule." },
  ],
  kwame: [
    { open: "The booth is the quietest place in the building.", reply: "Can I nap in it?", laugh: true },
    { open: "Music drops here. Trust me.", reply: "I always do." },
  ],
  nadia: [
    { open: "This contract has a function called 'rescueTokens'.", reply: "Rescue from whom?", laugh: true },
    { open: "Renounced, verified, no mint. I like this one.", reply: "Rare praise from you." },
  ],
  felipe: [
    { open: "If the unlock schedule needs a diagram, it needs two.", reply: "Draw them both." },
    { open: "Ten percent to 'marketing'. Marketing what?", reply: "Exactly the question.", laugh: true },
  ],
  ines: [
    { open: "Top wallet is the pool. Second is a locker. Third... a whale.", reply: "There's always a whale.", laugh: true },
    { open: "Found where the tokens went.", reply: "Show me the chart." },
  ],
  tobias: [
    { open: "Someone asked me for their seed phrase back.", reply: "Their own?", laugh: true },
    { open: "Unlimited approval to a contract from 2021. Revoke it.", reply: "Doing it now." },
  ],
  mei: [
    { open: "I wrote 'gas' and then explained gas.", reply: "Every time.", laugh: true },
    { open: "The FAQ is done. Question one: what is this?", reply: "Best first question." },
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
