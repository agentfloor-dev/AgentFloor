# Phase 6 — Deploy to Cloudflare and launch hardening

Read `prompts/00-project-brief.md` first. Phases 1–5 are complete. This prompt is the go-ahead for **Phase 6 only**. The owner already has a Cloudflare account. Its `CLOUDFLARE_ACCOUNT_ID` and a Workers AI API token are in `.env`.

## Goal
AgentFloor runs publicly on Cloudflare with production secrets, bot protection, legal pages and basic monitoring, and the owner has a clear checklist for operating it.

## 1. Owner actions (guide the owner step by step, in Indonesian)
- Log in to Wrangler (`wrangler login`), or create a deploy API token with the permissions Workers, D1, R2, Workers AI and Turnstile need. Explain exactly which permissions to tick.
- Create a **Turnstile** widget (free) for the production hostname. The owner sends the site key and secret key, which are installed as secrets.
- Optional: connect a custom domain. Otherwise use the `*.workers.dev` URL.

## 2. Infrastructure
- Create the production **D1** database and run all migrations. Create the **R2** bucket `agentfloor-shares` (binding `SHARES`, already in `wrangler.jsonc`) and run migration `0004_shares.sql`. Bind **Workers AI** (`AI`): add `"ai": { "binding": "AI" }` to `wrangler.jsonc` (phase 4 left it out so local dev keeps using the REST API; `src/worker/images.ts` already prefers `env.AI` when it exists).
- Set all secrets with `wrangler secret put`: `OPENROUTER_API_KEY`, `DEEPGRAM_API_KEY`, `TAVILY_API_KEY`, `TURNSTILE_SECRET_KEY`, `ADMIN_TOKEN` and the HMAC signing secret. Never commit them.
- Production env vars: models, quotas, `DAILY_BUDGET_USD`, image and search caps, and `MOCK_AI=0`.
- Cron Trigger for share cleanup (from phase 5, `17 3 * * *` is already in `wrangler.jsonc`; `scheduled()` is in `src/worker/index.ts`), and a daily reset or cleanup of old quota rows. Generate a fresh `ADMIN_TOKEN` for production (the local one lives in `.dev.vars`). Also generate a fresh `OWNER_TOKEN` secret and give the owner their private owner link (`https://<host>/?owner=<OWNER_TOKEN>`): owner mode skips all daily quotas and the budget fallback. Never set `OWNER_ALL` in production (it is a local-dev switch in `.dev.vars` that makes every request the owner); verify it is absent from the deployed vars and secrets.

## 3. Turnstile integration
- Show an invisible or managed Turnstile challenge before quota-consuming actions: task start, meeting start, image generation, share creation and the first chat message of a session.
- Verify the token server-side and bind the verification to the issued task, meeting or image token.
- In development, use Cloudflare's official always-pass test keys.

## 4. Hardening
- Rate-limit every `/api/*` route per IP and per visitor, in addition to the quotas. Reject requests with a body over each route's cap.
- Lock CORS to the production origin.
- Add security headers: CSP (allow only the app's own origin, Google Fonts if used, and blob/data for generated files), `X-Content-Type-Options`, `Referrer-Policy` and `Permissions-Policy`. Allow the microphone and display-capture on the app origin only.
- Show friendly error pages and a global error boundary in the client.
- Verify that no secrets appear in the client bundle (scan the build output). Verify that audio and uploaded files are never written to storage.
- Note: the Cloudflare Vite plugin copies `.dev.vars` into `dist/agentfloor/.dev.vars` for local preview. Confirm that `wrangler deploy` does not upload it (secrets must come only from `wrangler secret put`), and delete `dist/` before any manual upload.
- Re-check the budget guard: with `DAILY_BUDGET_USD` reached, LLM calls use the free model, and the OpenRouter key's own monthly limit ($10) remains the final backstop.

## 5. Legal and trust pages (English)
- **Privacy Policy.** Cover what is processed, where, and by which providers (OpenRouter and the model providers, Deepgram, Tavily, Cloudflare). State that audio and files are not stored, shared links are stored until they expire or are deleted, free-model fallback providers may log prompts, and local data stays in the browser.
- **Terms of Use.** Cover acceptable use, the content rules for images, the "AI output may be wrong" note, and the meeting-recording consent responsibility, which belongs to the user.
- **AI disclosure.** State that every employee is an AI and that images are AI-generated.
- Link all three in the footer and from Rosa's menu.

## 6. Monitoring and operations
- Enable Workers Logs and analytics. Log the request route, status, latency, model used, cost and fallback flags, with no user content.
- Write an owner runbook (`docs/RUNBOOK.md`, in Indonesian) covering:
  - how to check today's spend and quotas
  - how to change limits and models
  - how to rotate keys
  - how to hide or delete a reported share
  - how to put the site into demo-only mode quickly (`MOCK_AI=1`)
  - how to redeploy

## 7. Launch checklist
Run through this checklist on the production URL and report the results:
- full task flow
- direct chat
- meeting recording with tab audio
- minutes with a .docx template
- spreadsheet analysis
- deck
- PDF summary
- translation
- image (and a blocked image prompt)
- web research
- level-up
- task board
- share/delete/report
- quota exhaustion
- budget fallback
- mobile layout
- Lighthouse performance and accessibility

## Acceptance criteria
- The public URL works end to end, and Turnstile blocks scripted abuse.
- All secrets are set as Cloudflare secrets only. The legal pages are live.
- The runbook exists, and the owner can follow it.
