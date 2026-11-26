# AgentFloor architecture

Technical notes for contributors. For the overview and setup, see the [README](../README.md).

## How it works

- **The browser orchestrates; the Worker is a thin gateway.** Each step (Jason plans, a staff member works, Jason merges) is a separate short request. That lets the office animate every step and keeps the Worker inside Cloudflare's free-plan limits.
- **The Worker owns all prompts and secrets.** The client sends only structured requests: a task, an employee id and an instruction.
- **Every team task starts with `/api/task/start`.** This uses one daily quota unit and returns a signed, short-lived task token with a capped number of LLM steps.
- **AI mode falls back in stages:**
  1. **normal:** Claude Sonnet for Jason, Claude Haiku for staff.
  2. **fallback:** once today's spend reaches `DAILY_BUDGET_USD`, or if the main model fails, free OpenRouter models are tried in order.
  3. **demo:** if no model answers, canned output is returned and clearly labelled.

## Meetings 

- **Record or upload:** record in the browser (microphone, or microphone plus a Meet/Zoom tab in Chrome/Edge), or upload a file (up to 15 min / 25 MB). Audio is passed straight to Deepgram (nova-3 with diarization) and never stored. OpenRouter `elevenlabs/scribe-v2` is the fallback. A failed or silent transcription refunds the day's meeting.
- **Minutes:** the visitor names the speakers (Grace can suggest names), then Grace writes the minutes with a template and Jason reviews them.
- **Templates:** 6 built-ins, a pasted outline, or a Word file. Tagged files (`{title}`, `{summary}`, `{#decisions}{.}{/decisions}`, `{#action_items}{owner} {task} {due}{/action_items}`, …) are filled with docxtemplater. Untagged files contribute their headings and keep their styles, header and footer. Templates are stored in the browser (localStorage and IndexedDB).
- **Outputs:** editable Markdown, `.docx`, transcript `.txt`, action items `.xlsx`, a follow-up email from Leo, and "team works on action items", which runs a normal team task with the minutes as context.

## Office documents 

Files are read and built **in the browser**. The server only receives profiles, extracted text or text segments.

- **Attach** (📎 or drag a file onto Sofia, Hana or Elena in the office): `.xlsx`, `.csv`, `.pdf`, `.docx`, `.pptx`. Limits are 5 MB, 5,000 rows and 20 text pages. Scanned PDFs are rejected.
- **Sofia analyses spreadsheets.** She writes a JSON analysis *plan* (filter, groupBy, dateBucket, pivot, topN, …) that `src/client/docs/sheet.ts` executes deterministically, so numbers are computed, never guessed. Results come with Chart.js charts, result tables and `.xlsx` export, and you can ask follow-up questions.
- **Sofia builds workbooks.** Tasks mentioning Excel/spreadsheet (or Output: Spreadsheet) produce a styled `.xlsx` with live formulas. Formula references are validated.
- **Slides:** Leo writes the content and Kenji designs it (7 layouts, 3 themes). The result is built with pptxgenjs. Meeting minutes can be turned into slides too.
- **Hana reads PDF/Word** (prompt-cached document block) and cites pages like `[p. 3]`. The document stays on her desk for follow-up chat.
- **Elena translates.** For `.docx`, `.xlsx` and `.pptx`, only the text inside each formatting run is swapped, so the layout is preserved. PDFs are translated into a `.docx`. Any result can also be translated with "Translate…".

## Images and web research 

- **Pablo** paints images: pick **Image (Pablo)** as the output in the task box (size and quality options), click Pablo → "Ask Pablo for an image", or give Jason a design task ("Instagram post for my bakery opening"). Design tasks run Jason → Kenji (image brief) → Pablo.
- Provider order: Cloudflare Workers AI FLUX.2 klein (`MODEL_IMAGE_FAST` 4b / `MODEL_IMAGE_HIGH` 9b) → FLUX.1 schnell → OpenRouter `MODEL_IMAGE_FALLBACK` (cost goes into the daily budget). Production uses the `AI` binding; local dev uses the REST API with `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID`.
- Safety: server blocklist + a strict JSON check by the staff model before every image (no sexual content, gore, hate, self-harm, real people, real brand logos). Fails closed. Refusals don't use an image credit (capped by `imgcheck`, 4× the image quota). Only refusal categories are logged.
- Every image shows an "AI-generated" badge; downloaded PNGs get a corner label drawn in the browser.
- Slide decks: "Let Pablo illustrate the slides" fills up to 3 image slides, embedded in the preview and the .pptx.
- **Hana** searches the web with Tavily for research briefs: she plans up to 3 queries, the Worker runs them (5 results each, 24 h D1 cache, max 3 per task, monthly cap `TAVILY_MONTHLY_CAP`), and she cites `[n]` with a Sources list that Jason keeps.

## Level-up, task board and share links 

- **Office level-up** (`src/client/progress/`): XP for team tasks, minutes, documents, spreadsheets, images, translations, first work with each employee and daily visits (streak bonus), capped at 250 XP per day. Levels 1–10 each unlock a visual upgrade (lounge rug, espresso machine, lamps, framed wall art, ping-pong, team photo board, trophy shelf, fish tank, neon sign) and 7 badges show in the trophy modal (click "Lv" in the top bar or the trophy shelf). Stored in localStorage only; nothing is gated by level.
- **Task board** (`src/client/board/`, drawn by `office/wallboard.ts`): the whiteboard on the back wall shows To do / In progress / Done. Jason's delegations, meeting action items sent to the team, document jobs and Pablo's images become cards that move as the work happens. Click the board (or "Task board") for the full panel: drag cards, add sticky notes, open a Done card's result. Max 100 cards (oldest Done pruned first).
- **Share links** (`src/worker/shares.ts`, `shareRender.ts`): "Share link" on any result creates a read-only page at `/s/{128-bit id}`. Markdown and images go to R2 (`SHARES`), metadata to D1 `shares`. 2 MB cap, expiry 1/7/30 days, 10 shares per visitor per day (`QUOTA_SHARES`). The page escapes raw HTML, re-sanitizes with a tag allowlist, and is served with `noindex`, `X-Robots-Tag` and a no-script CSP. A secret delete link (also kept under "My links"), a Report button (one per IP, 3 reports hide the page), and admin endpoints with `Authorization: Bearer $ADMIN_TOKEN`: `GET /api/admin/shares[?hidden=1]`, `POST /api/admin/shares/:id/unhide`, `DELETE /api/admin/shares/:id`, `POST /api/admin/cleanup`.
- **Office commands by chat:** tell Jason "everyone to the meeting room", "back to your desks" or "take a break" (any language). His reply carries a hidden `<office action=".." who=".."/>` tag (`src/shared/office.ts`); the worker strips it and the browser moves the team (break = sofa, coffee bar, then standing spots in the lounge). People busy with a task finish it first. Demo mode uses a keyword fallback. On a break the team comes alive (`office/smalltalk.ts`, break life in `scene.ts`): scripted small talk with replies and laughs, coffee mugs and sips, coffee refills, people joining other groups, and ping-pong matches from level 6. No AI, no quota.
- A daily Cron Trigger (`17 3 * * *`) deletes expired shares from D1 and R2. Test locally: `curl "http://localhost:5173/cdn-cgi/handler/scheduled?cron=17+3+*+*+*"`.

## Websites (Ravi)

- **Ravi** (Web Developer, glass room) builds one-page websites: pick **Website (Ravi)** as the output, click Ravi → "Ask Ravi for a website", or just ask "build a website for…". Flow: Jason/Kenji/Leo plan structure, palette, fonts and final copy (`/api/site/plan`, manager model) → Pablo paints a hero image if image credits are left → Ravi writes one self-contained HTML file (`/api/site/build`, staff model) → Omar's check (`cleanSiteHtml` in `src/shared/site.ts`: no external scripts, frames, redirects, `<base>`, foreign stylesheets, password fields; forms never post).
- Quota: `QUOTA_SITES` (1 per visitor per day) with up to 3 change requests in the same 3-hour session (`/api/site/revise`).
- Preview runs in a sandboxed iframe (`allow-scripts` only, no same-origin) with a strict CSP; desktop / tablet / mobile and full screen. Downloads: `.zip` (index.html + assets/hero.jpg + README) or a single `.html`. Sites are not hosted by AgentFloor.

## Files (VS Code style)

- **📁 Files** (top bar, office toolbar, or click a file cabinet in the office): an explorer tree with tabs. Workspace files live in this browser (IndexedDB, `src/client/files/fs.ts`); on Chrome/Edge desktop "Open folder on my computer" connects a real folder (File System Access API, read/write after the visitor allows it). Nothing is stored on our server.
- Every result is saved automatically into `Workspace/Results/<kind>/` (`files/save.ts`): reports and analyses as .md, minutes + transcript, images, .xlsx, .pptx, translated files, websites as `index.html` + `assets/`. Results therefore survive a reload.
- Upload files or a whole folder (also drag & drop), create/rename/move/delete, edit text and code with line numbers (Ctrl/Cmd+S), preview Markdown, HTML (sandboxed), images, PDF, spreadsheets and Word; "📎 Use in a task" attaches a file to the composer.
- **🤝 Ask the team** on any folder or file (`/api/folder/check`, 1 team task, max 30 files / 300 KB text): Omar (with Ravi for web files) reviews code or reviews **and fixes** it (fixed copies in `_agentfloor-fixes/`, originals untouched), Hana summarizes documents, Sofia describes spreadsheets. The report is saved next to the files.
- Work animations: typing hands and key flashes, moving screen content (code, text, charts, sketches), Pablo's tablet strokes, and work symbols floating up from busy desks.

## Owner mode

Open the app once with `?owner=<OWNER_TOKEN>` (secret in `.dev.vars` / `wrangler secret put OWNER_TOKEN`). The browser remembers it (localStorage) and sends `X-Owner-Token`; the worker (`src/worker/owner.ts`) then skips every daily quota, gives unlimited website changes, longer task sessions, and always uses the main models even after the public daily budget is spent (owner spend still counts in the daily total). "Turn off owner mode" is in Rosa's card. A wrong token simply behaves like a normal visitor. Locally, `OWNER_ALL=1` in `.dev.vars` makes everyone on localhost the owner (remove it to test visitor limits; never set it in production).

## Production notes

- Runs on Cloudflare Workers + static assets, with D1 for quotas, sessions, search cache and shared pages; observability on.
- Secrets only via `wrangler secret`, never in files or the client bundle.
- **Turnstile** (invisible) guards task start, chat (first message, then a signed 2-hour chat pass), meeting start, images, websites and share creation (`src/worker/human.ts`, `src/client/turnstile.ts`). Skipped for the owner and when no secret is set.
- **Guard** (`src/worker/guard.ts`): same-origin writes only, per-route body caps, per-IP burst limit. Static security headers in `public/_headers`.
- Shared pages live in D1 (`share_content`, `share_images`): 1 MB per share, 300 MB total.
- Background maintenance (expired shares, old quota rows) runs at most every 6 hours on normal traffic (`maybeMaintain`), so no Cron Trigger is required.
- Legal pages: `/privacy`, `/terms`, `/ai` (static files in `public/`).

## Project layout

```
src/shared/    team roster, API schemas (zod), limits
src/worker/    Hono gateway: quotas, budget, tokens, prompts, OpenRouter client, demo output
src/client/    React app, Canvas office engine (office/), meetings (meeting/), office documents (docs/), task orchestrator, chat, recipes
prompts/       the phased build plan (read 00-project-brief.md first)
migrations/    D1 schema
```
