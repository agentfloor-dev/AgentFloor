// What makes each employee *them*: how they look, what's on their desk and how they spend idle time.
import type { EmployeeId } from "../../shared/team";

export interface Look {
  glasses?: "round" | "square";
  headwear?: "beanie" | "beret" | "headphones" | "hijab" | "headset";
  headwearColor?: string;
  beard?: string;
  /** "trim": short and neat; "full": long and bushy. */
  beardStyle?: "trim" | "full";
  earrings?: string;
  /** Jacket / blazer / cardigan worn over the shirt. */
  jacket?: string;
  tie?: string;
  hoodie?: boolean;
  scarf?: string;
  pants?: string;
  shoes?: string;
  /** Body shape: shoulders and waist. */
  build?: "slim" | "regular" | "broad";
}

export type DeskProp =
  | "books"
  | "globe"
  | "notebook"
  | "bigMug"
  | "mug"
  | "tea"
  | "plant"
  | "cactus"
  | "penCup"
  | "calculator"
  | "chart"
  | "swatches"
  | "figurine"
  | "sketchbook"
  | "brushes"
  | "duck"
  | "energy"
  | "phone"
  | "flowers"
  | "flags"
  | "clock"
  | "photo";

export type Slot = "backLeft" | "backRight" | "frontLeft" | "frontRight";

export interface DeskStyle {
  top: string;
  monitors: 1 | 2;
  laptop?: boolean;
  keyboard: "normal" | "rgb" | "compact";
  tablet?: boolean;
  splats?: boolean;
  props: Partial<Record<Slot, DeskProp>>;
}

export interface Habits {
  /** Relative weights of idle activities. */
  coffee: number;
  sofa: number;
  chat: number;
  stretch: number;
  desk: number;
  /** Little things they do at their desk when idle. */
  quirks: string[];
  idle: [number, number];
  /** How they describe going over to a colleague. */
  visit: string;
}

export interface Persona {
  look: Look;
  desk?: DeskStyle;
  habits: Habits;
}

const HIRE_PERSONA: Persona = {
  look: { pants: "#1F2937", shoes: "#111827", build: "regular" },
  desk: { top: "#F8FAFC", monitors: 1, laptop: true, keyboard: "normal", props: { backLeft: "plant", frontRight: "mug" } },
  habits: { coffee: 0.25, sofa: 0.15, chat: 0.3, stretch: 0.1, desk: 0.2, quirks: ["Getting settled in", "Reading the team handbook", "Asking where the coffee is"], idle: [25, 60], visit: "Asking a quick question of" },
};

export const PERSONAS: Record<EmployeeId, Persona> = {
  jason: {
    look: { jacket: "#1E293B", tie: "#2F5BEA", beard: "#2B2118", beardStyle: "trim", pants: "#1E293B", shoes: "#3B2416", build: "broad" },
    habits: {
      coffee: 0.2, sofa: 0.05, chat: 0.45, stretch: 0.05, desk: 0.25,
      quirks: ["Planning the week", "Reading reports", "On a quick call"],
      idle: [25, 60],
      visit: "Checking in with",
    },
  },
  hana: {
    look: { glasses: "round", jacket: "#0F766E", pants: "#3F4A5A", shoes: "#7C4A2D", build: "slim" },
    desk: { top: "#F3E6CF", monitors: 1, keyboard: "normal", props: { backLeft: "books", backRight: "globe", frontRight: "notebook" } },
    habits: {
      coffee: 0.2, sofa: 0.15, chat: 0.2, stretch: 0.1, desk: 0.35,
      quirks: ["Reading a long article", "Fact-checking something", "Down a research rabbit hole"],
      idle: [25, 70],
      visit: "Sharing a fun fact with",
    },
  },
  leo: {
    look: { hoodie: true, pants: "#475569", shoes: "#F1F5F9", build: "slim" },
    desk: { top: "#C99A6B", monitors: 1, keyboard: "normal", props: { backLeft: "plant", backRight: "penCup", frontLeft: "notebook", frontRight: "bigMug" } },
    habits: {
      coffee: 0.45, sofa: 0.15, chat: 0.2, stretch: 0.05, desk: 0.15,
      quirks: ["Hunting for the perfect word", "Rewriting a headline (again)", "Reading it out loud"],
      idle: [18, 50],
      visit: "Pitching a headline to",
    },
  },
  sofia: {
    look: { headwear: "hijab", headwearColor: "#A78BFA", jacket: "#6D28D9", pants: "#1F2937", shoes: "#111827", build: "slim" },
    desk: { top: "#E9EDF3", monitors: 2, keyboard: "normal", props: { frontLeft: "chart", frontRight: "calculator" } },
    habits: {
      coffee: 0.25, sofa: 0.1, chat: 0.15, stretch: 0.1, desk: 0.4,
      quirks: ["Double-checking a formula", "Building a pivot table", "Spotted an outlier"],
      idle: [30, 75],
      visit: "Showing a chart to",
    },
  },
  kenji: {
    look: { headwear: "beanie", headwearColor: "#334155", glasses: "square", pants: "#1E3A5F", shoes: "#E11D48", build: "slim" },
    desk: { top: "#E7CBA4", monitors: 1, keyboard: "normal", props: { backLeft: "cactus", backRight: "figurine", frontLeft: "sketchbook", frontRight: "swatches" } },
    habits: {
      coffee: 0.2, sofa: 0.2, chat: 0.2, stretch: 0.1, desk: 0.3,
      quirks: ["Nudging pixels", "Picking a color palette", "Sketching a layout"],
      idle: [25, 65],
      visit: "Getting feedback from",
    },
  },
  pablo: {
    look: { headwear: "beret", headwearColor: "#111827", beard: "#4A2C1A", beardStyle: "full", scarf: "#FFB020", pants: "#5B4636", shoes: "#5A3A22" },
    desk: { top: "#FFFFFF", monitors: 1, keyboard: "compact", tablet: true, splats: true, props: { backRight: "brushes", frontLeft: "photo" } },
    habits: {
      coffee: 0.25, sofa: 0.25, chat: 0.2, stretch: 0.15, desk: 0.15,
      quirks: ["Doodling in the margins", "Mixing colors", "Inspired!"],
      idle: [20, 55],
      visit: "Showing a doodle to",
    },
  },
  omar: {
    look: { headwear: "headphones", headwearColor: "#111827", beard: "#1B1B1B", beardStyle: "full", hoodie: true, pants: "#27303F", shoes: "#F8FAFC", build: "broad" },
    desk: { top: "#3B4252", monitors: 2, keyboard: "rgb", props: { frontLeft: "duck", frontRight: "energy" } },
    habits: {
      coffee: 0.15, sofa: 0.05, chat: 0.1, stretch: 0.1, desk: 0.6,
      quirks: ["Fixing a bug", "Refactoring for fun", "Explaining it to the rubber duck"],
      idle: [40, 90],
      visit: "Asking a quick question to",
    },
  },
  ravi: {
    look: { glasses: "square", beard: "#161616", beardStyle: "trim", pants: "#1E293B", shoes: "#F8FAFC", build: "slim" },
    desk: { top: "#E5E7EB", monitors: 2, keyboard: "normal", props: { backLeft: "cactus", frontRight: "mug" } },
    habits: {
      coffee: 0.2, sofa: 0.1, chat: 0.2, stretch: 0.15, desk: 0.35,
      quirks: ["Checking the mobile layout", "Nudging a button 2 px", "Watering Pixel the cactus"],
      idle: [35, 80],
      visit: "Showing a layout to",
    },
  },
  lucia: {
    look: { jacket: "#B45309", earrings: "#FFB020", pants: "#1F2937", shoes: "#7C2D12", build: "slim" },
    desk: { top: "#F5EFE6", monitors: 1, keyboard: "normal", props: { backLeft: "clock", backRight: "flowers", frontLeft: "notebook", frontRight: "tea" } },
    habits: {
      coffee: 0.2, sofa: 0.05, chat: 0.35, stretch: 0.1, desk: 0.3,
      quirks: ["Tidying the task board", "Checking everyone's deadlines", "Writing tomorrow's to-do list"],
      idle: [30, 70],
      visit: "Checking in with",
    },
  },
  lukas: {
    look: { glasses: "round", tie: "#0F172A", pants: "#334155", shoes: "#3B2416" },
    desk: { top: "#E9EDF3", monitors: 2, keyboard: "normal", props: { backLeft: "calculator", frontLeft: "chart", frontRight: "mug" } },
    habits: {
      coffee: 0.25, sofa: 0.05, chat: 0.15, stretch: 0.1, desk: 0.45,
      quirks: ["Double-checking a formula", "Rounding to two decimals", "Updating the forecast"],
      idle: [40, 85],
      visit: "Asking for numbers from",
    },
  },
  amara: {
    look: { jacket: "#7C2D12", earrings: "#F8FAFC", pants: "#1F2937", shoes: "#111827", build: "slim" },
    desk: { top: "#EFE7DA", monitors: 1, keyboard: "normal", props: { backLeft: "books", backRight: "penCup", frontLeft: "notebook", frontRight: "tea" } },
    habits: {
      coffee: 0.2, sofa: 0.1, chat: 0.15, stretch: 0.1, desk: 0.45,
      quirks: ["Highlighting a clause", "Reading the fine print", "Adding a footnote"],
      idle: [40, 90],
      visit: "Asking a quick question to",
    },
  },
  diego: {
    look: { beard: "#1A1A1A", beardStyle: "trim", pants: "#3F3F46", shoes: "#7C4A2D", build: "broad" },
    desk: { top: "#F7E8C8", monitors: 1, laptop: true, keyboard: "compact", props: { backLeft: "figurine", frontLeft: "photo", frontRight: "phone" } },
    habits: {
      coffee: 0.3, sofa: 0.15, chat: 0.35, stretch: 0.1, desk: 0.1,
      quirks: ["Practising a pitch", "Following up a lead", "Ringing the sales bell"],
      idle: [25, 60],
      visit: "Pitching an idea to",
    },
  },
  yuna: {
    look: { headwear: "headphones", headwearColor: "#F8FAFC", pants: "#111827", shoes: "#F8FAFC", build: "slim" },
    desk: { top: "#2D2B3A", monitors: 2, keyboard: "compact", props: { backLeft: "cactus", frontLeft: "sketchbook", frontRight: "energy" } },
    habits: {
      coffee: 0.2, sofa: 0.2, chat: 0.2, stretch: 0.15, desk: 0.25,
      quirks: ["Timing a hook to 2 seconds", "Sketching a storyboard", "Humming a soundtrack"],
      idle: [30, 75],
      visit: "Showing a storyboard to",
    },
  },
  ingrid: {
    look: { glasses: "round", jacket: "#475569", pants: "#334155", shoes: "#111827", build: "slim" },
    desk: { top: "#F1F5F9", monitors: 1, keyboard: "normal", props: { backLeft: "books", backRight: "globe", frontLeft: "notebook", frontRight: "tea" } },
    habits: {
      coffee: 0.15, sofa: 0.1, chat: 0.15, stretch: 0.1, desk: 0.5,
      quirks: ["Checking a primary source", "Comparing two dates", "Marking a claim as verified"],
      idle: [40, 90],
      visit: "Double-checking something with",
    },
  },
  viktor: {
    look: { glasses: "square", beard: "#3B2A1E", beardStyle: "trim", hoodie: true, pants: "#1F2937", shoes: "#111827" },
    desk: { top: "#2B3140", monitors: 2, keyboard: "rgb", props: { backLeft: "chart", frontRight: "energy" } },
    habits: {
      coffee: 0.2, sofa: 0.05, chat: 0.15, stretch: 0.1, desk: 0.5,
      quirks: ["Watching new blocks", "Checking a contract's owner", "Muttering about gas fees"],
      idle: [40, 90],
      visit: "Showing a transaction to",
    },
  },
  chloe: {
    look: { jacket: "#EC4899", earrings: "#FFB020", pants: "#F5E6DA", shoes: "#BE185D", build: "slim" },
    desk: { top: "#FFFFFF", monitors: 1, laptop: true, keyboard: "compact", props: { backLeft: "flowers", frontRight: "phone" } },
    habits: {
      coffee: 0.2, sofa: 0.15, chat: 0.45, stretch: 0.05, desk: 0.15,
      quirks: ["Scrolling the trends", "Drafting a post", "Checking engagement"],
      idle: [18, 45],
      visit: "Brainstorming with",
    },
  },
  grace: {
    look: { jacket: "#16A34A", earrings: "#F8FAFC", pants: "#6B5B4B", shoes: "#3B2416" },
    desk: { top: "#E4EEDD", monitors: 1, keyboard: "normal", props: { backLeft: "penCup", backRight: "clock", frontLeft: "notebook", frontRight: "tea" } },
    habits: {
      coffee: 0.1, sofa: 0.15, chat: 0.2, stretch: 0.1, desk: 0.45,
      quirks: ["Organizing her notes", "Color-coding action items", "Sipping tea"],
      idle: [30, 70],
      visit: "Confirming an action item with",
    },
  },
  elena: {
    look: { scarf: "#0F766E", pants: "#334155", shoes: "#7C2D12", build: "slim" },
    desk: { top: "#FFFFFF", monitors: 1, keyboard: "normal", props: { backLeft: "flags", backRight: "books", frontRight: "mug" } },
    habits: {
      coffee: 0.25, sofa: 0.15, chat: 0.3, stretch: 0.1, desk: 0.2,
      quirks: ["Practicing Japanese", "Looking up an idiom", "Switching keyboard layouts"],
      idle: [22, 60],
      visit: "Teaching a new word to",
    },
  },
  theo: {
    // the Holder Lounge's strategist: a navy suit with a gold tie, like the holders he works with
    look: { jacket: "#1C2A4D", tie: "#D4AF37", glasses: "round", beard: "#2B1D14", beardStyle: "trim", pants: "#1C2A4D", shoes: "#4A2A16", build: "regular" },
    desk: { top: "#5B3A24", monitors: 1, laptop: true, keyboard: "compact", props: { backLeft: "books", frontRight: "bigMug", backRight: "globe" } },
    habits: {
      coffee: 0.2, sofa: 0.2, chat: 0.05, stretch: 0.05, desk: 0.5,
      quirks: ["Sketching a decision tree", "Re-reading a memo", "Weighing two options"],
      idle: [50, 110],
      visit: "Walking a plan through with",
    },
  },
  clara: {
    look: { jacket: "#9F1239", earrings: "#FBBF24", pants: "#1F2937", shoes: "#7C2D12", build: "slim" },
    desk: { top: "#FFF1F2", monitors: 1, laptop: true, keyboard: "compact", props: { backLeft: "flowers", frontLeft: "notebook", frontRight: "bigMug" } },
    habits: {
      coffee: 0.25, sofa: 0.1, chat: 0.35, stretch: 0.1, desk: 0.2,
      quirks: ["Reordering sticky notes", "Asking 'who is this for?'", "Cutting a feature from v1"],
      idle: [25, 60],
      visit: "Checking the scope with",
    },
  },
  henrik: {
    look: { glasses: "square", beard: "#B48F52", beardStyle: "trim", pants: "#334155", shoes: "#3B2416", build: "regular" },
    desk: { top: "#E5E7EB", monitors: 2, keyboard: "normal", props: { backLeft: "books", frontRight: "mug" } },
    habits: {
      coffee: 0.2, sofa: 0.05, chat: 0.2, stretch: 0.1, desk: 0.45,
      quirks: ["Drawing boxes and arrows", "Renaming a folder on purpose", "Weighing two databases"],
      idle: [40, 90],
      visit: "Walking the architecture through with",
    },
  },
  aiko: {
    look: { earrings: "#F8FAFC", pants: "#312E81", shoes: "#F8FAFC", build: "slim" },
    desk: { top: "#F5F3FF", monitors: 1, tablet: true, keyboard: "compact", props: { backLeft: "cactus", frontLeft: "swatches", frontRight: "sketchbook" } },
    habits: {
      coffee: 0.2, sofa: 0.15, chat: 0.25, stretch: 0.1, desk: 0.3,
      quirks: ["Making a tap target bigger", "Sketching a user flow", "Picking the right grey"],
      idle: [28, 70],
      visit: "Showing a screen to",
    },
  },
  mateo: {
    look: { hoodie: true, pants: "#1E3A5F", shoes: "#F97316", build: "slim" },
    desk: { top: "#ECFDF5", monitors: 2, keyboard: "rgb", props: { backLeft: "phone", frontRight: "energy" } },
    habits: {
      coffee: 0.25, sofa: 0.15, chat: 0.3, stretch: 0.1, desk: 0.2,
      quirks: ["Testing on a real phone", "Tweaking an animation", "Drum roll for a passing build"],
      idle: [22, 55],
      visit: "Demoing a screen to",
    },
  },
  felix: {
    look: { glasses: "round", jacket: "#1E40AF", pants: "#27303F", shoes: "#111827", build: "regular" },
    desk: { top: "#3B4252", monitors: 2, keyboard: "normal", props: { backLeft: "duck", frontRight: "mug" } },
    habits: {
      coffee: 0.2, sofa: 0.05, chat: 0.1, stretch: 0.1, desk: 0.55,
      quirks: ["Writing a test first", "Reading the API docs", "It works on his machine"],
      idle: [40, 90],
      visit: "Agreeing on an endpoint with",
    },
  },
  priya: {
    look: { earrings: "#FFB020", jacket: "#115E59", pants: "#1F2937", shoes: "#111827", build: "slim" },
    desk: { top: "#F0FDFA", monitors: 2, keyboard: "normal", props: { backLeft: "clock", frontLeft: "chart", frontRight: "tea" } },
    habits: {
      coffee: 0.2, sofa: 0.1, chat: 0.15, stretch: 0.1, desk: 0.45,
      quirks: ["Adding an index", "Spotting a duplicate row", "Labelling a cable"],
      idle: [35, 80],
      visit: "Checking a query with",
    },
  },
  zoe: {
    look: { glasses: "round", pants: "#3F3F46", shoes: "#EC4899", build: "slim" },
    desk: { top: "#FFF7ED", monitors: 1, laptop: true, keyboard: "compact", props: { backLeft: "figurine", frontLeft: "notebook", frontRight: "energy" } },
    habits: {
      coffee: 0.2, sofa: 0.15, chat: 0.25, stretch: 0.15, desk: 0.25,
      quirks: ["Typing emoji into a form", "Clicking a button twice", "Found one!"],
      idle: [25, 65],
      visit: "Reporting a bug to",
    },
  },
  kofi: {
    look: { headwear: "headphones", headwearColor: "#334155", beard: "#0E0E0E", beardStyle: "trim", jacket: "#0F172A", pants: "#111827", shoes: "#111827", build: "broad" },
    desk: { top: "#1F2937", monitors: 2, keyboard: "rgb", props: { backLeft: "books", frontRight: "tea" } },
    habits: {
      coffee: 0.15, sofa: 0.05, chat: 0.1, stretch: 0.15, desk: 0.55,
      quirks: ["Locking his screen", "Reading a security advisory", "Rotating a password"],
      idle: [45, 95],
      visit: "Flagging a weak spot to",
    },
  },
  bruno: {
    look: { beard: "#2A2A2A", beardStyle: "full", hoodie: true, pants: "#334155", shoes: "#EAB308", build: "broad" },
    desk: { top: "#2B3140", monitors: 2, keyboard: "rgb", props: { backLeft: "plant", frontLeft: "clock", frontRight: "bigMug" } },
    habits: {
      coffee: 0.3, sofa: 0.1, chat: 0.2, stretch: 0.1, desk: 0.3,
      quirks: ["Watching the build go green", "Automating a chore", "Checking the backups"],
      idle: [30, 75],
      visit: "Asking about a deploy from",
    },
  },
  ada: {
    look: { jacket: "#1E3A8A", glasses: "square", earrings: "#F8FAFC", pants: "#1E293B", shoes: "#3B2416", build: "regular" },
    desk: { top: "#E0E7FF", monitors: 2, keyboard: "normal", props: { backLeft: "books", backRight: "clock", frontRight: "tea" } },
    habits: {
      coffee: 0.2, sofa: 0.05, chat: 0.35, stretch: 0.1, desk: 0.3,
      quirks: ["Reviewing a pull request", "Simplifying someone's clever code", "Signing off a release"],
      idle: [30, 70],
      visit: "Reviewing the work with",
    },
  },
  marcus: {
    look: { jacket: "#1D4ED8", pants: "#1F2937", shoes: "#3B2416", build: "broad" },
    desk: { top: "#EEF2FF", monitors: 2, keyboard: "normal", props: { backLeft: "chart", frontRight: "bigMug" } },
    habits: { coffee: 0.25, sofa: 0.1, chat: 0.4, stretch: 0.1, desk: 0.15, quirks: ["Updating the launch plan", "Checking a target", "Moving a sticky note to 'done'"], idle: [22, 55], visit: "Checking the plan with" },
  },
  sienna: {
    look: { earrings: "#FFB020", jacket: "#9D174D", pants: "#F5E6DA", shoes: "#BE185D", build: "slim" },
    desk: { top: "#FDF2F8", monitors: 1, laptop: true, keyboard: "compact", props: { backLeft: "swatches", frontLeft: "sketchbook", frontRight: "tea" } },
    habits: { coffee: 0.2, sofa: 0.2, chat: 0.3, stretch: 0.1, desk: 0.2, quirks: ["Trying one more tagline", "Picking the brand colour", "Reading a name out loud"], idle: [25, 60], visit: "Testing a tagline on" },
  },
  hugo: {
    look: { glasses: "square", pants: "#334155", shoes: "#111827", build: "slim" },
    desk: { top: "#ECFDF5", monitors: 2, keyboard: "normal", props: { backLeft: "books", frontRight: "mug" } },
    habits: { coffee: 0.2, sofa: 0.05, chat: 0.15, stretch: 0.1, desk: 0.5, quirks: ["Checking search volume", "Rewriting a page title", "Reading the top ten results"], idle: [40, 90], visit: "Sharing a keyword with" },
  },
  freya: {
    look: { earrings: "#F8FAFC", pants: "#1E293B", shoes: "#F97316", build: "slim" },
    desk: { top: "#FFF7ED", monitors: 1, laptop: true, keyboard: "compact", props: { backLeft: "flowers", frontLeft: "phone", frontRight: "energy" } },
    habits: { coffee: 0.25, sofa: 0.2, chat: 0.35, stretch: 0.05, desk: 0.15, quirks: ["Scheduling a post", "Colour-coding the calendar", "Checking the best time to post"], idle: [20, 50], visit: "Showing a post to" },
  },
  rafael: {
    look: { beard: "#2B1D14", beardStyle: "trim", pants: "#27303F", shoes: "#7C4A2D", build: "regular" },
    desk: { top: "#F5F3FF", monitors: 2, keyboard: "rgb", props: { backLeft: "calculator", frontRight: "energy" } },
    habits: { coffee: 0.2, sofa: 0.1, chat: 0.2, stretch: 0.1, desk: 0.4, quirks: ["Splitting the ad budget", "Testing headline B", "Narrowing an audience"], idle: [35, 80], visit: "Comparing ad versions with" },
  },
  oscar: {
    look: { glasses: "round", tie: "#0369A1", pants: "#334155", shoes: "#3B2416", build: "regular" },
    desk: { top: "#F0F9FF", monitors: 1, keyboard: "normal", props: { backLeft: "clock", frontLeft: "notebook", frontRight: "mug" } },
    habits: { coffee: 0.2, sofa: 0.1, chat: 0.2, stretch: 0.1, desk: 0.4, quirks: ["Polishing a subject line", "Timing the welcome email", "Cleaning up a mailing list"], idle: [35, 80], visit: "Checking an email with" },
  },
  camille: {
    look: { scarf: "#B45309", jacket: "#1F2937", pants: "#1F2937", shoes: "#111827", build: "slim" },
    desk: { top: "#FFFBEB", monitors: 1, keyboard: "normal", props: { backLeft: "books", frontLeft: "notebook", frontRight: "tea" } },
    habits: { coffee: 0.3, sofa: 0.15, chat: 0.3, stretch: 0.05, desk: 0.2, quirks: ["Sharpening a headline", "Writing a founder quote", "Calling an editor back"], idle: [25, 60], visit: "Pitching a story angle to" },
  },
  jonas: {
    look: { glasses: "square", hoodie: true, pants: "#1E293B", shoes: "#F8FAFC", build: "slim" },
    desk: { top: "#F1F5F9", monitors: 2, keyboard: "normal", props: { backLeft: "chart", frontRight: "mug" } },
    habits: { coffee: 0.2, sofa: 0.05, chat: 0.2, stretch: 0.1, desk: 0.45, quirks: ["Building a dashboard", "Naming a tracking event", "Asking how we'll know it worked"], idle: [40, 85], visit: "Asking for numbers from" },
  },
  owen: {
    look: { jacket: "#065F46", pants: "#3F3F46", shoes: "#3B2416", beard: "#6B4423", beardStyle: "trim", build: "broad" },
    desk: { top: "#ECFDF5", monitors: 2, keyboard: "normal", props: { backLeft: "chart", frontLeft: "phone", frontRight: "bigMug" } },
    habits: { coffee: 0.25, sofa: 0.1, chat: 0.4, stretch: 0.1, desk: 0.15, quirks: ["Checking today's orders", "Asking 'would you buy it?'", "Moving a product to the front page"], idle: [22, 55], visit: "Checking the store plan with" },
  },
  margot: {
    look: { earrings: "#F8FAFC", glasses: "round", pants: "#1F2937", shoes: "#DB2777", build: "slim" },
    desk: { top: "#FDF2F8", monitors: 1, laptop: true, keyboard: "compact", props: { backLeft: "photo", frontLeft: "notebook", frontRight: "tea" } },
    habits: { coffee: 0.2, sofa: 0.15, chat: 0.25, stretch: 0.1, desk: 0.3, quirks: ["Cutting a title to 100 characters", "Rewriting a product bullet", "Reading a listing out loud"], idle: [30, 70], visit: "Reading a listing to" },
  },
  arjun: {
    look: { glasses: "square", jacket: "#92400E", pants: "#1E293B", shoes: "#111827", build: "regular" },
    desk: { top: "#FFFBEB", monitors: 2, keyboard: "normal", props: { backLeft: "calculator", frontLeft: "penCup", frontRight: "mug" } },
    habits: { coffee: 0.2, sofa: 0.05, chat: 0.2, stretch: 0.1, desk: 0.45, quirks: ["Checking a margin twice", "Pricing a bundle", "Saying no to a 70% discount"], idle: [40, 85], visit: "Checking the numbers with" },
  },
  elif: {
    look: { headwear: "headset", headwearColor: "#0F172A", earrings: "#FFB020", pants: "#334155", shoes: "#F8FAFC", build: "slim" },
    desk: { top: "#F0F9FF", monitors: 1, keyboard: "compact", props: { backLeft: "flowers", frontLeft: "phone", frontRight: "tea" } },
    habits: { coffee: 0.25, sofa: 0.15, chat: 0.35, stretch: 0.1, desk: 0.15, quirks: ["Answering a buyer", "Turning a complaint around", "Updating the shop FAQ"], idle: [25, 60], visit: "Sharing a happy buyer with" },
  },
  sven: {
    look: { hoodie: true, pants: "#27303F", shoes: "#7C4A2D", beard: "#E3C58F", beardStyle: "full", build: "regular" },
    desk: { top: "#F1F5F9", monitors: 1, laptop: true, keyboard: "normal", props: { backLeft: "clock", frontLeft: "notebook", frontRight: "energy" } },
    habits: { coffee: 0.2, sofa: 0.1, chat: 0.15, stretch: 0.15, desk: 0.4, quirks: ["Counting boxes", "Printing shipping labels", "Setting a reorder point"], idle: [35, 80], visit: "Checking stock with" },
  },
  beatriz: {
    look: { scarf: "#7C3AED", earrings: "#FFB020", pants: "#1F2937", shoes: "#111827", build: "slim" },
    desk: { top: "#F5F3FF", monitors: 2, keyboard: "normal", props: { backLeft: "books", frontLeft: "sketchbook", frontRight: "mug" } },
    habits: { coffee: 0.2, sofa: 0.15, chat: 0.3, stretch: 0.05, desk: 0.3, quirks: ["Reading a one-star review twice", "Sorting reviews into themes", "Writing a reply to a review"], idle: [30, 70], visit: "Sharing what buyers said with" },
  },
  dante: {
    look: { jacket: "#111827", beard: "#141414", beardStyle: "trim", pants: "#1F2937", shoes: "#111827", build: "broad" },
    desk: { top: "#FEF2F2", monitors: 2, keyboard: "normal", props: { backLeft: "photo", frontLeft: "sketchbook", frontRight: "bigMug" } },
    habits: { coffee: 0.3, sofa: 0.15, chat: 0.35, stretch: 0.1, desk: 0.1, quirks: ["Watching the first two seconds again", "Cutting a scene that drags", "Pinning a reference to the wall"], idle: [22, 55], visit: "Pitching a hook to" },
  },
  hazel: {
    look: { glasses: "round", scarf: "#7C3AED", pants: "#334155", shoes: "#7C2D12", build: "slim" },
    desk: { top: "#FFFBEB", monitors: 1, laptop: true, keyboard: "compact", props: { backLeft: "books", frontLeft: "notebook", frontRight: "tea" } },
    habits: { coffee: 0.2, sofa: 0.15, chat: 0.25, stretch: 0.1, desk: 0.3, quirks: ["Reading a line out loud", "Timing a script with a stopwatch", "Cutting ten words"], idle: [30, 70], visit: "Reading a line to" },
  },
  soren: {
    look: { hoodie: true, headwear: "headphones", headwearColor: "#111827", pants: "#1E293B", shoes: "#F8FAFC", build: "slim" },
    desk: { top: "#F5F3FF", monitors: 2, tablet: true, keyboard: "rgb", props: { backLeft: "swatches", frontRight: "energy" } },
    habits: { coffee: 0.2, sofa: 0.1, chat: 0.2, stretch: 0.1, desk: 0.4, quirks: ["Drawing frame six", "Trying a new transition", "Scrubbing the timeline"], idle: [35, 80], visit: "Showing a frame to" },
  },
  valentina: {
    look: { earrings: "#FFB020", pants: "#1F2937", shoes: "#DB2777", build: "slim" },
    desk: { top: "#FDF2F8", monitors: 2, tablet: true, keyboard: "compact", props: { backLeft: "swatches", frontLeft: "sketchbook", frontRight: "mug" } },
    habits: { coffee: 0.25, sofa: 0.15, chat: 0.3, stretch: 0.1, desk: 0.2, quirks: ["Making the title bigger", "Squinting at a thumbnail from afar", "Trying one more colour"], idle: [25, 60], visit: "Showing a thumbnail to" },
  },
  kwame: {
    look: { headwear: "headphones", headwearColor: "#F97316", beard: "#141414", beardStyle: "full", pants: "#27303F", shoes: "#111827", build: "regular" },
    desk: { top: "#ECFDF5", monitors: 1, laptop: true, keyboard: "normal", props: { backLeft: "clock", frontLeft: "phone", frontRight: "bigMug" } },
    habits: { coffee: 0.25, sofa: 0.15, chat: 0.25, stretch: 0.1, desk: 0.25, quirks: ["Checking the levels", "Picking the intro music", "Testing the booth mic"], idle: [30, 70], visit: "Playing a clip for" },
  },
  nadia: {
    look: { glasses: "square", earrings: "#E5E7EB", pants: "#1F2937", shoes: "#111827", build: "slim" },
    desk: { top: "#ECFDF5", monitors: 2, keyboard: "normal", props: { backLeft: "books", frontLeft: "notebook", frontRight: "mug" } },
    habits: { coffee: 0.25, sofa: 0.1, chat: 0.25, stretch: 0.1, desk: 0.3, quirks: ["Reading a contract line by line", "Circling a function", "Checking who the owner is"], idle: [30, 70], visit: "Showing a contract to" },
  },
  felipe: {
    look: { beard: "#2B1D14", beardStyle: "trim", pants: "#27303F", shoes: "#7C2D12", build: "regular" },
    desk: { top: "#FFF7ED", monitors: 2, keyboard: "normal", props: { backLeft: "chart", frontLeft: "calculator", frontRight: "mug" } },
    habits: { coffee: 0.3, sofa: 0.15, chat: 0.25, stretch: 0.1, desk: 0.2, quirks: ["Drawing a vesting chart", "Adding up the allocation", "Checking the unlock dates"], idle: [30, 65], visit: "Walking a supply table past" },
  },
  ines: {
    look: { earrings: "#FFB020", pants: "#1E293B", shoes: "#4C1D95", build: "slim" },
    desk: { top: "#F5F3FF", monitors: 2, keyboard: "compact", props: { backLeft: "chart", frontLeft: "phone", frontRight: "bigMug" } },
    habits: { coffee: 0.25, sofa: 0.15, chat: 0.3, stretch: 0.1, desk: 0.2, quirks: ["Following a whale", "Sorting the holders", "Labelling a wallet"], idle: [25, 60], visit: "Showing a holder chart to" },
  },
  tobias: {
    look: { pants: "#1F2937", shoes: "#111827", build: "broad" },
    desk: { top: "#FEF2F2", monitors: 2, keyboard: "normal", props: { backLeft: "clock", frontLeft: "notebook", frontRight: "mug" } },
    habits: { coffee: 0.25, sofa: 0.1, chat: 0.25, stretch: 0.15, desk: 0.25, quirks: ["Revoking an old approval", "Spotting a phishing link", "Checking a token's real address"], idle: [30, 70], visit: "Warning about a scam to" },
  },
  mei: {
    look: { glasses: "round", pants: "#1E293B", shoes: "#0EA5E9", build: "slim" },
    desk: { top: "#F0F9FF", monitors: 1, laptop: true, keyboard: "compact", props: { backLeft: "books", frontLeft: "sketchbook", frontRight: "mug" } },
    habits: { coffee: 0.3, sofa: 0.15, chat: 0.25, stretch: 0.1, desk: 0.2, quirks: ["Updating the glossary", "Rewriting a sentence simpler", "Reading a FAQ out loud"], idle: [25, 60], visit: "Asking a question for the FAQ to" },
  },
  // Agent Studio (floor 3): pastel and relaxed
  nora: {
    look: { glasses: "round", earrings: "#F9A8D4", pants: "#334155", shoes: "#F8FAFC", build: "slim" },
    desk: { top: "#F5F0FF", monitors: 2, keyboard: "compact", props: { backLeft: "flowers", frontLeft: "notebook", frontRight: "tea" } },
    habits: { coffee: 0.3, sofa: 0.2, chat: 0.3, stretch: 0.1, desk: 0.2, quirks: ["Moving a sticky note", "Asking \"what should it never do?\"", "Sketching an agent card"], idle: [25, 60], visit: "Checking the agent card with" },
  },
  elias: {
    look: { jacket: "#F97362", pants: "#1E293B", shoes: "#111827", build: "regular" },
    desk: { top: "#FFF4EE", monitors: 1, laptop: true, keyboard: "compact", props: { backLeft: "duck", frontLeft: "notebook", frontRight: "bigMug" } },
    habits: { coffee: 0.3, sofa: 0.15, chat: 0.25, stretch: 0.1, desk: 0.25, quirks: ["Rewriting one instruction again", "Reading a prompt out loud", "Grabbing a taro boba"], idle: [25, 60], visit: "Testing a prompt on" },
  },
  kai: {
    look: { hoodie: true, headwear: "headphones", headwearColor: "#10B981", pants: "#27303F", shoes: "#F8FAFC", build: "slim" },
    desk: { top: "#ECFDF5", monitors: 2, keyboard: "normal", props: { backLeft: "figurine", frontLeft: "phone", frontRight: "energy" } },
    habits: { coffee: 0.2, sofa: 0.15, chat: 0.2, stretch: 0.1, desk: 0.35, quirks: ["Renaming a config file", "Checking a JSON schema", "One more terminal"], idle: [30, 70], visit: "Showing a tool to" },
  },
  sasha: {
    look: { glasses: "square", pants: "#334155", shoes: "#D97706", build: "slim" },
    desk: { top: "#FFFBEB", monitors: 2, keyboard: "normal", props: { backLeft: "chart", frontLeft: "notebook", frontRight: "mug" } },
    habits: { coffee: 0.25, sofa: 0.15, chat: 0.25, stretch: 0.1, desk: 0.25, quirks: ["Writing a sneaky test", "Trying to trick an agent", "Adding a trap to the list"], idle: [25, 60], visit: "Running a test past" },
  },
  nils: {
    look: { jacket: "#1F2937", beard: "#141414", beardStyle: "trim", pants: "#1F2937", shoes: "#111827", build: "broad" },
    desk: { top: "#F1F5F9", monitors: 1, laptop: true, keyboard: "normal", props: { backLeft: "clock", frontLeft: "penCup", frontRight: "mug" } },
    habits: { coffee: 0.3, sofa: 0.15, chat: 0.2, stretch: 0.1, desk: 0.25, quirks: ["Ticking a launch checklist", "Writing down the off switch", "Checking the embed code"], idle: [30, 70], visit: "Going over the launch with" },
  },
  milo: {
    look: { headwear: "beanie", headwearColor: "#10B981", pants: "#27303F", shoes: "#F8FAFC", build: "regular" },
    desk: { top: "#D1FAE5", monitors: 2, keyboard: "rgb", props: { backLeft: "figurine", frontLeft: "duck", frontRight: "mug" } },
    habits: { coffee: 0.3, sofa: 0.2, chat: 0.3, stretch: 0.1, desk: 0.25, quirks: ["Sketching a game on a sticky note", "Losing level one on purpose", "Tuning the jump"], idle: [26, 60], visit: "Pitching a game idea to" },
  },
  harper: {
    look: { glasses: "round", pants: "#334155", shoes: "#D97706", build: "slim" },
    desk: { top: "#FEF3C7", monitors: 1, keyboard: "normal", props: { backLeft: "books", frontLeft: "notebook", frontRight: "mug" } },
    habits: { coffee: 0.35, sofa: 0.15, chat: 0.25, stretch: 0.15, desk: 0.3, quirks: ["Playing level two backwards", "Moving one platform a pixel", "Counting enemies"], idle: [28, 64], visit: "Walking through a level with" },
  },
  celeste: {
    look: { headwear: "beret", headwearColor: "#DB2777", earrings: "#FDE68A", pants: "#1E293B", shoes: "#111827", build: "slim" },
    desk: { top: "#FCE7F3", monitors: 1, tablet: true, keyboard: "normal", props: { backLeft: "plant", frontLeft: "penCup", frontRight: "mug" } },
    habits: { coffee: 0.3, sofa: 0.2, chat: 0.25, stretch: 0.1, desk: 0.3, quirks: ["Picking a third colour", "Redrawing the hero's eyes", "Zooming in on one pixel"], idle: [28, 66], visit: "Showing a sprite to" },
  },
  ezra: {
    look: { hoodie: true, headwear: "headphones", headwearColor: "#0284C7", pants: "#1F2937", shoes: "#F8FAFC", build: "regular" },
    desk: { top: "#E0F2FE", monitors: 1, keyboard: "rgb", props: { backLeft: "figurine", frontLeft: "energy", frontRight: "mug" } },
    habits: { coffee: 0.3, sofa: 0.2, chat: 0.2, stretch: 0.1, desk: 0.3, quirks: ["Humming the level tune", "Making a coin sound brighter", "Tapping out a beat"], idle: [26, 62], visit: "Playing a new sound to" },
  },
  lena: {
    look: { headwear: "headset", headwearColor: "#334155", pants: "#334155", shoes: "#8B5CF6", build: "slim" },
    desk: { top: "#EDE9FE", monitors: 2, keyboard: "normal", props: { backLeft: "clock", frontLeft: "notebook", frontRight: "mug" } },
    habits: { coffee: 0.3, sofa: 0.2, chat: 0.25, stretch: 0.15, desk: 0.3, quirks: ["Pressing only one button", "Writing a bug report", "Playing it to the end again"], idle: [26, 62], visit: "Reporting a bug to" },
  },
  evelyn: {
    look: { glasses: "round", pants: "#1F2937", shoes: "#111827", build: "regular" },
    desk: { top: "#DBEAFE", monitors: 2, keyboard: "normal", props: { backLeft: "clock", frontLeft: "notebook", frontRight: "mug" } },
    habits: { coffee: 0.3, sofa: 0.15, chat: 0.3, stretch: 0.1, desk: 0.35, quirks: ["Checking the month against the budget", "Asking what a number means", "Signing off the close"], idle: [26, 62], visit: "Going over the numbers with" },
  },
  tomas: {
    look: { pants: "#334155", shoes: "#1F2937", build: "regular" },
    desk: { top: "#CCFBF1", monitors: 2, keyboard: "normal", props: { backLeft: "books", frontLeft: "penCup", frontRight: "tea" } },
    habits: { coffee: 0.3, sofa: 0.1, chat: 0.2, stretch: 0.1, desk: 0.45, quirks: ["Sorting a transaction", "Finding a duplicate charge", "Labelling a subscription"], idle: [28, 66], visit: "Asking about a strange charge with" },
  },
  leila: {
    look: { earrings: "#FDE68A", pants: "#1F2937", shoes: "#111827", build: "slim" },
    desk: { top: "#FCE7F3", monitors: 1, keyboard: "compact", props: { backLeft: "flowers", frontLeft: "notebook", frontRight: "mug" } },
    habits: { coffee: 0.3, sofa: 0.15, chat: 0.3, stretch: 0.1, desk: 0.35, quirks: ["Sending a friendly reminder", "Numbering an invoice", "Checking who's paid"], idle: [26, 62], visit: "Checking an invoice with" },
  },
  malik: {
    look: { glasses: "square", pants: "#1E3A8A", shoes: "#111827", build: "regular" },
    desk: { top: "#FEF3C7", monitors: 2, keyboard: "normal", props: { backLeft: "clock", frontLeft: "notebook", frontRight: "bigMug" } },
    habits: { coffee: 0.35, sofa: 0.15, chat: 0.2, stretch: 0.1, desk: 0.4, quirks: ["Moving a payment a week later", "Trying a what-if", "Counting the runway"], idle: [26, 62], visit: "Showing the forecast to" },
  },
  greta: {
    look: { pants: "#374151", shoes: "#1F2937", build: "slim" },
    desk: { top: "#ECFCCB", monitors: 1, keyboard: "normal", props: { backLeft: "books", frontLeft: "penCup", frontRight: "tea" } },
    habits: { coffee: 0.25, sofa: 0.15, chat: 0.2, stretch: 0.15, desk: 0.4, quirks: ["Ticking a checklist", "Marking a deadline", "Filing a receipt"], idle: [28, 66], visit: "Reminding about a deadline to" },
  },
  caleb: {
    look: { pants: "#111827", shoes: "#111827", build: "regular" },
    desk: { top: "#EDE9FE", monitors: 2, keyboard: "normal", props: { backLeft: "plant", frontLeft: "notebook", frontRight: "mug" } },
    habits: { coffee: 0.3, sofa: 0.2, chat: 0.25, stretch: 0.1, desk: 0.35, quirks: ["Drawing a chart", "Rounding a number honestly", "Writing one plain sentence"], idle: [26, 62], visit: "Showing a chart to" },
  },
  audrey: {
    look: { glasses: "round", pants: "#1F2937", shoes: "#111827", build: "regular" },
    desk: { top: "#FFE4E6", monitors: 2, keyboard: "normal", props: { backLeft: "flowers", frontLeft: "notebook", frontRight: "mug" } },
    habits: { coffee: 0.3, sofa: 0.2, chat: 0.35, stretch: 0.1, desk: 0.3, quirks: ["Moving a candidate to the next stage", "Asking why this role, why now", "Booking a check-in"], idle: [26, 62], visit: "Checking in with" },
  },
  julian: {
    look: { pants: "#334155", shoes: "#1F2937", build: "slim" },
    desk: { top: "#E0F2FE", monitors: 2, keyboard: "compact", props: { backLeft: "books", frontLeft: "penCup", frontRight: "bigMug" } },
    habits: { coffee: 0.35, sofa: 0.1, chat: 0.25, stretch: 0.1, desk: 0.4, quirks: ["Reading a CV twice", "Cutting a buzzword from a job post", "Scoring against the card"], idle: [26, 62], visit: "Sharing a strong CV with" },
  },
  mira: {
    look: { earrings: "#FDE68A", pants: "#1F2937", shoes: "#111827", build: "regular" },
    desk: { top: "#EDE9FE", monitors: 1, keyboard: "normal", props: { backLeft: "plant", frontLeft: "notebook", frontRight: "tea" } },
    habits: { coffee: 0.25, sofa: 0.2, chat: 0.3, stretch: 0.15, desk: 0.35, quirks: ["Writing what a good answer sounds like", "Timing an interview", "Swapping a trick question for a real one"], idle: [26, 62], visit: "Practising an interview with" },
  },
  rowan: {
    look: { pants: "#1E3A8A", shoes: "#1F2937", build: "regular" },
    desk: { top: "#DCFCE7", monitors: 2, keyboard: "normal", props: { backLeft: "clock", frontLeft: "notebook", frontRight: "mug" } },
    habits: { coffee: 0.3, sofa: 0.15, chat: 0.3, stretch: 0.15, desk: 0.35, quirks: ["Planning a first win", "Picking a buddy", "Ticking off day one"], idle: [26, 62], visit: "Walking a new hire round with" },
  },
  talia: {
    look: { glasses: "square", pants: "#374151", shoes: "#111827", build: "slim" },
    desk: { top: "#FFEDD5", monitors: 1, keyboard: "normal", props: { backLeft: "books", frontLeft: "penCup", frontRight: "tea" } },
    habits: { coffee: 0.25, sofa: 0.15, chat: 0.2, stretch: 0.1, desk: 0.45, quirks: ["Rewriting a policy in plain words", "Marking a clause for a lawyer", "Numbering a handbook page"], idle: [28, 66], visit: "Checking a policy with" },
  },
  ansel: {
    look: { pants: "#111827", shoes: "#111827", build: "regular" },
    desk: { top: "#E2E8F0", monitors: 2, keyboard: "normal", props: { backLeft: "plant", frontLeft: "notebook", frontRight: "mug" } },
    habits: { coffee: 0.3, sofa: 0.2, chat: 0.25, stretch: 0.1, desk: 0.35, quirks: ["Writing a growth goal", "Turning feedback into an example", "Filling in a level guide"], idle: [26, 62], visit: "Talking growth with" },
  },
  simone: {
    look: { jacket: "#14532D", pants: "#14532D", shoes: "#111827", build: "slim", glasses: "square" },
    desk: { top: "#DCFCE7", monitors: 2, keyboard: "normal", props: { backLeft: "books", frontLeft: "notebook", frontRight: "tea" } },
    habits: { coffee: 0.3, sofa: 0.15, chat: 0.25, stretch: 0.1, desk: 0.4, quirks: ["Reading the last page first", "Circling a date", "Saying it in one sentence"], idle: [26, 64], visit: "Going over a deal with" },
  },
  declan: {
    look: { jacket: "#1E3A8A", tie: "#B91C1C", pants: "#1E293B", shoes: "#3B2416", build: "regular" },
    desk: { top: "#E0F2FE", monitors: 2, keyboard: "normal", props: { backLeft: "books", frontLeft: "penCup", frontRight: "mug" } },
    habits: { coffee: 0.3, sofa: 0.15, chat: 0.25, stretch: 0.1, desk: 0.4, quirks: ["Numbering a clause", "Leaving a [placeholder] instead of a guess", "Defining a word once"], idle: [26, 64], visit: "Checking a clause with" },
  },
  naomi: {
    look: { glasses: "round", pants: "#1F2937", shoes: "#111827", build: "slim" },
    desk: { top: "#FEF3C7", monitors: 2, keyboard: "compact", props: { backLeft: "plant", frontLeft: "notebook", frontRight: "bigMug" } },
    habits: { coffee: 0.3, sofa: 0.15, chat: 0.25, stretch: 0.1, desk: 0.4, quirks: ["Highlighting an auto-renewal", "Reading the small print twice", "Asking what happens if it goes wrong"], idle: [26, 64], visit: "Flagging a clause for" },
  },
  lorenzo: {
    look: { jacket: "#4B5563", tie: "#0F766E", beard: "#2B1B12", beardStyle: "trim", pants: "#374151", shoes: "#1F2937", build: "broad" },
    desk: { top: "#E2E8F0", monitors: 1, keyboard: "normal", props: { backLeft: "clock", frontLeft: "notebook", frontRight: "mug" } },
    habits: { coffee: 0.3, sofa: 0.15, chat: 0.25, stretch: 0.1, desk: 0.4, quirks: ["Cutting legal words from a policy", "Listing what the site collects", "Writing who to contact"], idle: [26, 64], visit: "Asking about cookies with" },
  },
  adele: {
    look: { earrings: "#FDE68A", pants: "#111827", shoes: "#111827", build: "regular" },
    desk: { top: "#FCE7F3", monitors: 2, keyboard: "normal", props: { backLeft: "flowers", frontLeft: "penCup", frontRight: "tea" } },
    habits: { coffee: 0.3, sofa: 0.15, chat: 0.25, stretch: 0.1, desk: 0.4, quirks: ["Searching a name", "Checking who owns a logo", "Reading a licence"], idle: [26, 64], visit: "Checking a name with" },
  },
  wesley: {
    look: { jacket: "#3F2A1D", tie: "#E9C46A", pants: "#292524", shoes: "#1C1917", build: "regular" },
    desk: { top: "#E7E5E4", monitors: 1, keyboard: "normal", props: { backLeft: "books", frontLeft: "notebook", frontRight: "mug" } },
    habits: { coffee: 0.3, sofa: 0.15, chat: 0.25, stretch: 0.1, desk: 0.4, quirks: ["Dating a letter", "Making a reminder firm but polite", "Counting the days to a deadline"], idle: [26, 64], visit: "Reading a letter to" },
  },
  quinn: {
    look: { headwear: "headphones", headwearColor: "#111827", pants: "#1F2937", shoes: "#111827", build: "regular" },
    desk: { top: "#FEE2E2", monitors: 2, keyboard: "normal", props: { backLeft: "clock", frontLeft: "notebook", frontRight: "mug" } },
    habits: { coffee: 0.3, sofa: 0.15, chat: 0.3, stretch: 0.1, desk: 0.35, quirks: ["Cutting a segment that doesn't earn its place", "Saying the episode's one idea out loud", "Timing the intro"], idle: [26, 62], visit: "Going over the running order with" },
  },
  jude: {
    look: { glasses: "square", pants: "#334155", shoes: "#1F2937", build: "slim" },
    desk: { top: "#CCFBF1", monitors: 1, keyboard: "compact", props: { backLeft: "books", frontLeft: "notebook", frontRight: "tea" } },
    habits: { coffee: 0.35, sofa: 0.1, chat: 0.2, stretch: 0.1, desk: 0.45, quirks: ["Reading a line out loud", "Swapping a long word for a short one", "Giving Max a better example"], idle: [28, 66], visit: "Reading a line to" },
  },
  nina: {
    look: { headwear: "headset", headwearColor: "#111827", earrings: "#FBBF24", pants: "#1F2937", shoes: "#111827", build: "slim" },
    habits: { coffee: 0.35, sofa: 0.2, chat: 0.35, stretch: 0.1, desk: 0.2, quirks: ["Warming up on the mic", "Trying a question three ways", "Laughing at a take"], idle: [24, 60], visit: "Trying an intro on" },
  },
  max: {
    look: { headwear: "headset", headwearColor: "#111827", beard: "#4A2C17", beardStyle: "trim", pants: "#111827", shoes: "#111827", build: "broad" },
    habits: { coffee: 0.4, sofa: 0.2, chat: 0.35, stretch: 0.1, desk: 0.15, quirks: ["Practising a story", "Doing a mic check", "Telling a bad joke to the room"], idle: [24, 60], visit: "Telling a story to" },
  },
  wren: {
    look: { headwear: "headphones", headwearColor: "#DC2626", pants: "#374151", shoes: "#1F2937", build: "regular" },
    desk: { top: "#FEF3C7", monitors: 2, keyboard: "rgb", props: { backLeft: "plant", frontLeft: "penCup", frontRight: "bigMug" } },
    habits: { coffee: 0.3, sofa: 0.1, chat: 0.2, stretch: 0.15, desk: 0.45, quirks: ["Nudging a level", "Trimming a breath", "Placing a chapter mark"], idle: [28, 66], visit: "Playing a take back for" },
  },
  bea: {
    look: { headwear: "beret", headwearColor: "#F59E0B", glasses: "round", pants: "#1E3A8A", shoes: "#111827", build: "slim" },
    desk: { top: "#FCE7F3", monitors: 1, keyboard: "normal", tablet: true, props: { backLeft: "swatches", frontLeft: "sketchbook", frontRight: "tea" } },
    habits: { coffee: 0.3, sofa: 0.15, chat: 0.25, stretch: 0.1, desk: 0.4, quirks: ["Checking a cover at thumbnail size", "Picking the clip people will share", "Trying a bolder title"], idle: [26, 64], visit: "Showing a cover to" },
  },
  sloane: {
    look: { earrings: "#FBBF24", pants: "#1F2937", shoes: "#111827", build: "slim" },
    desk: { top: "#EDE9FE", monitors: 2, keyboard: "normal", props: { backLeft: "flowers", frontLeft: "notebook", frontRight: "mug" } },
    habits: { coffee: 0.3, sofa: 0.15, chat: 0.35, stretch: 0.1, desk: 0.3, quirks: ["Asking what a guest should leave with", "Moving the date a week", "Ticking off the plan"], idle: [26, 62], visit: "Going over the plan with" },
  },
  remy: {
    look: { headwear: "headset", headwearColor: "#111827", pants: "#334155", shoes: "#1F2937", build: "regular" },
    desk: { top: "#CCFBF1", monitors: 1, keyboard: "compact", props: { backLeft: "clock", frontLeft: "penCup", frontRight: "tea" } },
    habits: { coffee: 0.3, sofa: 0.1, chat: 0.25, stretch: 0.15, desk: 0.4, quirks: ["Timing a speech with a stopwatch", "Adding five spare minutes", "Checking the doors open at six"], idle: [28, 66], visit: "Walking through the timings with" },
  },
  juno: {
    look: { pants: "#1E3A8A", shoes: "#111827", build: "slim" },
    desk: { top: "#FCE7F3", monitors: 1, keyboard: "normal", props: { backLeft: "swatches", frontLeft: "sketchbook", frontRight: "bigMug" } },
    habits: { coffee: 0.35, sofa: 0.15, chat: 0.3, stretch: 0.1, desk: 0.35, quirks: ["Rewriting an invite's first line", "Counting the yeses", "Sending a gentle reminder"], idle: [24, 60], visit: "Reading an invite to" },
  },
  ivy: {
    look: { glasses: "round", pants: "#1F2937", shoes: "#111827", build: "regular" },
    desk: { top: "#DCFCE7", monitors: 2, keyboard: "normal", props: { backLeft: "books", frontLeft: "notebook", frontRight: "tea" } },
    habits: { coffee: 0.3, sofa: 0.1, chat: 0.25, stretch: 0.1, desk: 0.45, quirks: ["Spelling a name right on a badge", "Sorting the guest list", "Noting a dietary need"], idle: [28, 66], visit: "Checking the guest list with" },
  },
  nico: {
    look: { jacket: "#1E293B", beard: "#2B1B12", beardStyle: "trim", pants: "#111827", shoes: "#3B2416", build: "broad" },
    desk: { top: "#DBEAFE", monitors: 2, keyboard: "normal", props: { backLeft: "calculator", frontLeft: "chart", frontRight: "mug" } },
    habits: { coffee: 0.35, sofa: 0.15, chat: 0.25, stretch: 0.1, desk: 0.35, quirks: ["Working out the cost per guest", "Calling a caterer", "Finding a cheaper venue"], idle: [26, 64], visit: "Going over the budget with" },
  },
  esme: {
    look: { scarf: "#7C3AED", pants: "#374151", shoes: "#1F2937", build: "slim" },
    desk: { top: "#FFEDD5", monitors: 1, keyboard: "normal", props: { backLeft: "flowers", frontLeft: "notebook", frontRight: "tea" } },
    habits: { coffee: 0.3, sofa: 0.2, chat: 0.3, stretch: 0.1, desk: 0.3, quirks: ["Writing a thank-you note", "Reading the feedback", "Saving a lesson for next time"], idle: [26, 62], visit: "Sharing what guests said with" },
  },
  marlow: {
    look: { glasses: "square", beard: "#3B2416", beardStyle: "trim", pants: "#1F2937", shoes: "#111827", build: "regular" },
    desk: { top: "#DBEAFE", monitors: 2, keyboard: "normal", props: { backLeft: "chart", frontLeft: "notebook", frontRight: "mug" } },
    habits: { coffee: 0.3, sofa: 0.15, chat: 0.3, stretch: 0.1, desk: 0.35, quirks: ["Asking what a number would change", "Circling the one line that moved", "Writing the summary first"], idle: [26, 62], visit: "Going over a chart with" },
  },
  dorian: {
    look: { pants: "#334155", shoes: "#1F2937", build: "slim" },
    desk: { top: "#CCFBF1", monitors: 2, keyboard: "rgb", props: { backLeft: "books", frontLeft: "penCup", frontRight: "energy" } },
    habits: { coffee: 0.35, sofa: 0.1, chat: 0.2, stretch: 0.1, desk: 0.45, quirks: ["Removing a duplicate row", "Fixing a date format", "Trimming stray spaces"], idle: [28, 66], visit: "Showing a messy file to" },
  },
  anya: {
    look: { earrings: "#FBBF24", pants: "#1E3A8A", shoes: "#111827", build: "slim" },
    desk: { top: "#FCE7F3", monitors: 1, keyboard: "normal", tablet: true, props: { backLeft: "swatches", frontLeft: "sketchbook", frontRight: "tea" } },
    habits: { coffee: 0.3, sofa: 0.15, chat: 0.3, stretch: 0.1, desk: 0.35, quirks: ["Trying a bar chart instead", "Labelling an axis", "Deleting a 3D pie chart"], idle: [24, 60], visit: "Sketching a chart for" },
  },
  rhea: {
    look: { glasses: "round", pants: "#1F2937", shoes: "#111827", build: "regular" },
    desk: { top: "#EDE9FE", monitors: 2, keyboard: "normal", props: { backLeft: "plant", frontLeft: "notebook", frontRight: "bigMug" } },
    habits: { coffee: 0.3, sofa: 0.15, chat: 0.25, stretch: 0.1, desk: 0.4, quirks: ["Moving a number to the top", "Cutting a chart nobody reads", "Checking it on a phone"], idle: [26, 64], visit: "Showing a dashboard to" },
  },
  tariq: {
    look: { headwear: "headphones", headwearColor: "#111827", pants: "#111827", shoes: "#3B2416", build: "broad" },
    desk: { top: "#FEF3C7", monitors: 2, keyboard: "compact", props: { backLeft: "calculator", frontLeft: "notebook", frontRight: "mug" } },
    habits: { coffee: 0.35, sofa: 0.15, chat: 0.3, stretch: 0.1, desk: 0.3, quirks: ["Counting the rows behind an answer", "Rewording a question", "Double-checking a total"], idle: [24, 60], visit: "Answering a question for" },
  },
  oona: {
    look: { scarf: "#2563EB", pants: "#374151", shoes: "#1F2937", build: "slim" },
    desk: { top: "#DCFCE7", monitors: 1, keyboard: "normal", props: { backLeft: "clock", frontLeft: "chart", frontRight: "tea" } },
    habits: { coffee: 0.3, sofa: 0.15, chat: 0.25, stretch: 0.1, desk: 0.4, quirks: ["Lining up this week and last", "Marking what went up", "Writing the Monday note"], idle: [26, 62], visit: "Comparing the weeks with" },
  },
  iris: {
    look: { headwear: "headset", headwearColor: "#1E3A8A", earrings: "#FDE68A", pants: "#1F2937", shoes: "#111827", build: "slim" },
    desk: { top: "#DBEAFE", monitors: 2, keyboard: "normal", props: { backLeft: "plant", frontLeft: "notebook", frontRight: "mug" } },
    habits: { coffee: 0.3, sofa: 0.15, chat: 0.3, stretch: 0.1, desk: 0.35, quirks: ["Answering the angriest message first", "Rewriting a promise", "Checking response times"], idle: [26, 62], visit: "Going over a tricky ticket with" },
  },
  otto: {
    look: { glasses: "round", pants: "#334155", shoes: "#D97706", build: "regular" },
    desk: { top: "#FEF3C7", monitors: 1, keyboard: "normal", props: { backLeft: "books", frontLeft: "notebook", frontRight: "tea" } },
    habits: { coffee: 0.3, sofa: 0.15, chat: 0.2, stretch: 0.1, desk: 0.4, quirks: ["Shortening a help article", "Adding a screenshot note", "Testing a search word"], idle: [28, 66], visit: "Asking a question about the product to" },
  },
  ruby: {
    look: { headwear: "headset", headwearColor: "#334155", pants: "#1E293B", shoes: "#F8FAFC", build: "slim" },
    desk: { top: "#FEE2E2", monitors: 2, keyboard: "compact", props: { backLeft: "flowers", frontLeft: "penCup", frontRight: "bigMug" } },
    habits: { coffee: 0.35, sofa: 0.15, chat: 0.3, stretch: 0.1, desk: 0.35, quirks: ["Tagging a message urgent", "Reading a reply out loud", "Saving a reply template"], idle: [24, 60], visit: "Asking for a second opinion from" },
  },
  silas: {
    look: { jacket: "#065F46", beard: "#141414", beardStyle: "trim", pants: "#1F2937", shoes: "#111827", build: "regular" },
    desk: { top: "#D1FAE5", monitors: 1, keyboard: "normal", props: { backLeft: "books", frontLeft: "calculator", frontRight: "mug" } },
    habits: { coffee: 0.3, sofa: 0.15, chat: 0.2, stretch: 0.1, desk: 0.4, quirks: ["Crossing out legal jargon", "Checking a return window", "Writing one clear rule"], idle: [28, 66], visit: "Checking a policy with" },
  },
  jade: {
    look: { glasses: "square", jacket: "#7C3AED", pants: "#334155", shoes: "#111827", build: "slim" },
    desk: { top: "#EDE9FE", monitors: 2, keyboard: "normal", props: { backLeft: "chart", frontLeft: "notebook", frontRight: "tea" } },
    habits: { coffee: 0.3, sofa: 0.15, chat: 0.25, stretch: 0.1, desk: 0.35, quirks: ["Counting the same question twice", "Drawing a chart", "Finding the root cause"], idle: [26, 64], visit: "Sharing a pattern with" },
  },
  vera: {
    look: { glasses: "square", jacket: "#9F1239", pants: "#1F2937", shoes: "#111827", build: "slim" },
    desk: { top: "#FFE4E6", monitors: 1, keyboard: "normal", props: { backLeft: "books", frontLeft: "notebook", frontRight: "tea" } },
    habits: { coffee: 0.25, sofa: 0.1, chat: 0.2, stretch: 0.1, desk: 0.45, quirks: ["Ticking a checklist", "Reading a result twice", "Underlining one word"], idle: [30, 70], visit: "Going over a checklist with" },
  },
  rosa: {
    look: { headwear: "headset", headwearColor: "#334155", earrings: "#FFB020", pants: "#1E293B", shoes: "#111827" },
    habits: { coffee: 0, sofa: 0, chat: 0, stretch: 0, desk: 1, quirks: ["At the front desk"], idle: [60, 120], visit: "" },
  },
  // the visitor's own hires: their look comes from the hire itself
  hire1: HIRE_PERSONA,
  hire2: HIRE_PERSONA,
  hire3: HIRE_PERSONA,
};
