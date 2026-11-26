# Phase 1 — Foundation: the living office and the team at work

Read `prompts/00-project-brief.md` first. This prompt is the go-ahead for **Phase 1 only**.

## Goal
At the end of this phase a visitor can open AgentFloor, be greeted by Rosa, see the animated office with the whole team, give Jason a task and watch the team complete it, chat directly with any employee, then edit, copy or download the result. Quotas, the daily budget, the free-model fallback and mock mode all work.

## 1. Project setup
- Vite + React + TypeScript frontend, a Cloudflare Worker (Hono) backend, and a shared `src/shared` package. Configure them with `wrangler.jsonc`, serving static assets and binding a D1 database (local).
- Scripts: `dev` (Vite and wrangler together, with an API proxy), `build`, `typecheck`, `test` (Vitest), and `db:migrate:local`.
- `.dev.vars` is generated or documented from `.env`. Both are gitignored.
- D1 migrations for: `usage_daily(visitor_key, day, tasks, chats, meetings, images)`, `budget_daily(day, spend_usd)`, and `task_sessions(id, visitor_key, steps_used, max_steps, expires_at)`.

## 2. Isometric office renderer (Canvas 2D)
- A tile grid of about 24×16 tiles with a standard 2:1 isometric projection. Lay out rooms A, B, C and D, the entrance and the lounge exactly as described in the brief.
- Draw everything procedurally (no external art). Floor tiles, walls with windows on the back edges, glass partitions (semi-transparent with a light edge), desks with monitors and chairs, the boss desk, the meeting table with chairs and a screen, a sofa, a coffee table, a coffee machine, plants, Pablo's drawing tablet on his desk and Rosa's reception desk.
- Depth-sort every drawable by its isometric depth so characters pass correctly in front of and behind furniture.
- Camera: drag to pan, wheel or pinch to zoom (clamped), and "fit to screen" on load and on resize. Render crisply on high-DPI screens.
- A* pathfinding on a walkability grid. Doors connect the rooms. Characters walk smoothly along paths with a simple walking bob and face their direction of travel.
- Characters are chibi-style, drawn procedurally: shadow, legs, body in the employee's shirt color, head, hair (vary the style per employee) and a tiny laptop or monitor glow while working. Seated characters sit at their own desks.
- A scene API that the orchestrator awaits:
  - `walkTo(employeeId, target)`, where `target` is a desk, an employee, the meeting room, the lounge or a tile
  - `sit(employeeId)`
  - `setStatus(employeeId, text, tone)`
  - `gatherInMeetingRoom(ids)`
  - `returnToDesks(ids)`
  
  Each call returns a Promise that resolves when its animation finishes, with a safety timeout.
- **Status bubbles** are an HTML overlay that follows the projected head position. Each bubble has a white card, a status dot (green working, blue walking, grey idle, amber waiting) and the name in bold with the activity text. Bubbles must not pile up unreadably: hide idle bubbles when zoomed out, and fade the older ones.
- **Idle behaviour:** when an employee is not busy, every 20–60 s they may get coffee, sit on the sofa, chat with a nearby colleague (both get a small "chatting" bubble), or stretch. Busy employees never idle-wander.
- Clicking a character opens their profile card: name, role, a one-line bio, their last result, and a "Chat" button.

## 3. Rosa, the receptionist (scripted, no AI)
- On a visitor's first visit, Rosa walks to the entrance and runs a 3–4 step guided tour with highlighted UI areas: "This is the team", "Give Jason a task here", "Click anyone to chat", "Your free daily quota".
- She is always available afterwards. Clicking her shows the remaining quota for today, a tour replay and fallback or demo notices.
- All of her text is static English copy. She never calls an LLM.

## 4. Team task flow (Jason delegates)
- The task input reads "Assign a task to Jason…" and has 4–6 clickable example tasks.
- Starting a task calls `POST /api/task/start`, which checks the quota and returns a task token. Then the **browser orchestrator** runs the loop:
  1. **Manager step** (`POST /api/agent/manager`): Jason receives the task and the conversation so far. He has these tools:
     - `delegate(employee_id, instruction, expected_output)`, callable several times, with at most 4 delegations per task
     - `finish(final_markdown)`
     
     Staff available to delegate to in this phase: Hana, Leo, Sofia, Kenji, Omar, Chloe, Elena. Grace and Pablo get their real tools in later phases; until then, tell Jason what they will be able to do so he does not delegate to them yet.
  2. For each delegation, animate it: Jason's status shows "Heading to {name}'s desk", Jason walks there, "Giving instructions" shows for about 1.5 s, and Jason walks back. Several delegations may run in parallel: Jason visits the desks in sequence, and staff start working as soon as they are briefed.
  3. **Staff step** (`POST /api/agent/staff`): the employee works with their persona prompt and shows a role-specific status ("Researching…", "Writing draft…", "Crunching numbers…"). When done, they walk to Jason's room, show "Reporting results", and walk back.
  4. Jason receives the reports and either delegates again or calls `finish`. Cap the total steps per task. If Jason finishes without delegating (a trivial task), that is fine.
- For larger tasks (3 or more delegations), Jason may first call everyone involved to the meeting room for a 2-second "Briefing" before they go to their desks.
- **Activity log:** a timestamped list of events, for example "10:32 Jason assigned research to Hana".
- **Team panel:** every employee with their current status (Idle / Walking / Working / Reporting) and a small avatar.
- Show a cancel button while a task runs. Cancelling stops further steps; the animation returns everyone to their desks.

## 5. Direct chat with an employee
- From the profile card, open a chat panel with that employee (Rosa excluded). Messages go to `POST /api/agent/chat` with the employee id and the chat history. History is capped and stored in memory only.
- While replying, the employee shows "Typing…" at their desk.
- Each message counts against the daily chat quota.

## 6. Result panel
- Render the final Markdown safely: headings, lists, tables and code.
- **Edit mode:** a simple Markdown editor with a live preview, so the visitor can adjust the result before using it.
- Actions: Copy (Markdown or plain text), Download `.md`, and "Open in email" (`mailto:` with the subject and body, truncated to a safe length).
- Keep the latest results in the session. A small history list for the current session is enough; persistent history is out of scope.

## 7. Recipes (saved reusable workflows)
- "Save as recipe" stores the task text and an optional name in localStorage.
- A "Recipes" menu lists saved recipes. Running one fills in and starts the task.
- Ship 4 built-in example recipes, for example "Weekly report outline", "Product launch plan" and "Cold email to a client".

## 8. Gateway, prompts, quotas and budget (Worker)
- Endpoints: `/api/task/start`, `/api/agent/manager`, `/api/agent/staff`, `/api/agent/chat`, `/api/quota`. Validate every body with zod. Reject unknown employee ids, oversized text and expired or exhausted task tokens.
- **Persona prompts** live server-side in `src/worker/prompts/`. Each one includes:
  - the role and its strengths
  - the output-language rule
  - the honesty rule
  - the prompt-injection rule
  - output formatting: Markdown with concise headings, and tables where useful
- The manager prompt includes the team roster with each person's skills, and explicit guidance to delegate only to the employees who are needed.
- Every response returns updated quota info so the UI and Rosa stay in sync.
- **Budget:** add each call's cost to `budget_daily`. Once the budget is reached, switch to the free fallback model and add a flag to responses so the UI shows a gentle banner. If the free model returns 429 or errors, fall back to mock mode with the flag `demo: true`.
- **Mock mode** returns believable, role-appropriate canned outputs and delegations with small artificial delays, so the full animation can be developed without spending money.

## Acceptance criteria
- A new visitor sees the office, Rosa's tour and the full team at the correct desks and rooms.
- "Write a launch plan for a coffee shop app" makes Jason delegate to 2–4 relevant employees, and the walking, briefing, working and reporting are all visible before the final result appears.
- Chatting with Leo works and counts against the chat quota.
- After 3 tasks the 4th is politely refused by Rosa and the UI, with the reset time shown.
- With `DAILY_BUDGET_USD=0` the app uses the free model and shows the banner. With no key it runs in mock mode end to end.
- Edit, copy, download and email work. Recipes persist across reloads.
- It runs smoothly (about 60 fps on a mid-range laptop) and is usable on a phone viewport.

## Out of scope for this phase
Meetings and audio, file uploads of any kind, images, web search, the level system, the task board, share links and deployment.
