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

export function detectOutput(task: string): Exclude<OutputKind, "auto"> {
  if (SITE_RE.test(task) && SITE_WORD_RE.test(task)) return "site";
  if (APP_RE.test(task)) return "app";
  if (SITE_RE.test(task)) return "site";
  if (SLIDES_RE.test(task)) return "slides";
  if (SHEET_RE.test(task)) return "sheet";
  return "text";
}

