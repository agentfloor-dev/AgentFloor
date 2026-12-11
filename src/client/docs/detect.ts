// Which output a typed task most likely wants (pure, testable).
import type { OutputKind } from "../store";

const SHEET_RE = /\b(excel|spreadsheet|xlsx|worksheet|workbook|lembar kerja|tabel excel|google sheet)\b/i;
const SLIDES_RE = /\b(slides?|deck|presentation|pptx|powerpoint|presentasi|pitch deck|keynote)\b/i;
const SITE_RE =
  /\b(build|create|make|design|code|develop|buat(?:kan|in)?|bikin(?:in|kan)?|rancang(?:kan)?)\b[^.?!\n]{0,50}\b(website|web ?site|landing ?page|web ?page|homepage|situs|halaman web|web)\b/i;

const APP_RE =
  /\b(build|create|make|design|code|develop|buat(?:kan|in)?|bikin(?:in|kan)?|rancang(?:kan)?)\b[^.?!\n]{0,50}\b(app|apps|application|aplikasi|apk|web ?app|mobile app|android app|ios app|saas|mvp)\b/i;

/** An explicit website word ("a landing page for my app" is a website, "a web app" is an app). */
const SITE_WORD_RE = /\b(website|web ?site|landing ?page|web ?page|homepage|situs|halaman web)\b/i;

/** "Build me an AI agent / a chatbot for …": Agent Studio (an app with a chatbot in it stays an app). */
const AGENT_RE = /\b(build|create|make|design|set up|buat(?:kan|in)?|bikin(?:in|kan)?|rancang(?:kan)?)\b[^.?!\n]{0,40}\b(ai agent|agent|chatbot|chat ?bot|custom gpt|ai assistant)\b/i;

/** "Make me a game about …": Game Studio. */
const GAME_RE = /\b(build|create|make|design|code|buat(?:kan|in)?|bikin(?:in|kan)?)\b[^.?!\n]{0,40}\b(game|mini-?game|arcade game|platformer)\b/i;

const SALES_RE = /\b(find|list|build)\b[^.?!\n]{0,40}\b(target companies|prospects|leads|potential (customers|clients))\b/i;
const BOARD_RE = /\b(stress[- ]?test|poke holes in|tear apart|devil'?s advocate)\b[^.?!\n]{0,40}\b(idea|plan|startup|business)\b|\bboard of advisors\b/i;

const FINANCE_RE = /\b(finance kit|finance desk|bookkeeping|cash ?flow (forecast|plan)|profit (and|&) loss|p ?& ?l\b|bank statement|bank export|my (books|runway)|budget vs actual|tax prep)/i;
const PEOPLE_RE = /\b(people kit|people desk|hiring kit|job (post|ad|description) for|interview (kit|questions|scorecard)|onboarding plan|offer letter|employee handbook|team handbook|screen(ing)? (cvs|resumes)|hire (a|an|our first|my first))\b/i;
const LEGAL_RE = /\b(legal kit|legal desk|nda\b|non-disclosure agreement|(service|freelance|freelancer|contractor|consulting) (agreement|contract)|(draft|write|review|check|read) (me )?(a|an|my|this|the) (contract|agreement)|terms (of service|and conditions)|privacy policy|cease[- ]and[- ]desist|trademark|payment (reminder|demand) letter|final demand)/i;
const PODCAST_RE = /\b(podcast (episode|kit|studio)|(make|record|write|produce|start) (me )?(a|an|my|our) podcast|podcast (about|on|for)|(an|the) episode of my (show|podcast))\b/i;
const EVENTS_RE = /\b(event kit|events desk|plan (a|an|my|our) (meetup|workshop|launch party|party|event|team day|offsite|conference|webinar|meet-?up)|(organi[sz]e|run|host) (a|an|my|our) (meetup|workshop|event|launch party|team day)|run of show)\b/i;
const SUPPORT_RE = /\b(customer (support|service)|help ?cent(er|re)|support (kit|desk|inbox)|refund policy|reply to (these|my) customers)\b/i;

export function detectOutput(task: string): Exclude<OutputKind, "auto"> {
  if (PODCAST_RE.test(task)) return "podcast";
  if (EVENTS_RE.test(task)) return "events";
  if (SUPPORT_RE.test(task)) return "support";
  if (FINANCE_RE.test(task)) return "finance";
  if (PEOPLE_RE.test(task)) return "people";
  if (LEGAL_RE.test(task)) return "legal";
  if (BOARD_RE.test(task)) return "board";
  if (SALES_RE.test(task)) return "sales";
  if (GAME_RE.test(task)) return "game";
  if (AGENT_RE.test(task) && !APP_RE.test(task) && !SITE_WORD_RE.test(task)) return "agent";
  if (SITE_RE.test(task) && SITE_WORD_RE.test(task)) return "site";
  if (APP_RE.test(task)) return "app";
  if (SITE_RE.test(task)) return "site";
  if (SLIDES_RE.test(task)) return "slides";
  if (SHEET_RE.test(task)) return "sheet";
  return "text";
}

