# Phase 5 — Office level-up, task board and share links

Read `prompts/00-project-brief.md` first. Phases 1–4 are complete. This prompt is the go-ahead for **Phase 5 only**.

## Goal
Make visitors want to come back (the office grows as they use it), make progress visible on a wall task board, and let them share results by link.

## 1. Office level-up (gamification, no AI cost)
- Progress lives in **localStorage**. There is no account; the UI must mention that it is tied to this browser.
- **XP events:** completing a team task, a meeting's minutes, a document or spreadsheet job, an image, a translation, the first use of each employee, and a daily visit streak. Cap the XP gained per day so it cannot be farmed.
- **Levels 1–10.** Each level unlocks a visible office upgrade. Examples:
  - plants and a rug in the lounge
  - a bigger coffee machine
  - wall art (one of Pablo's generated images can be framed on the wall)
  - a ping-pong table
  - a rooftop or window view upgrade
  - a neon "AgentFloor" sign
  - a trophy shelf
  - new desk lamps
  - a fish tank
  - a team photo board
- **Badges:** for example "First task", "Meeting master" (5 minutes written), "Polyglot" (3 languages translated), "Data wizard", "Full team" (worked with every employee) and "7-day streak". Show them in a trophy-shelf modal.
- Level-up moment: a short confetti burst, Rosa announces the unlock, and the team briefly cheers (a quick jump animation).
- Unlocks are purely visual. Never gate core features behind levels.

## 2. Task board on the office wall
- A whiteboard drawn on a wall in the office, readable when zoomed in, with three columns: **To do / In progress / Done**. Cards show a short title and the avatar of the employee doing it.
- The board reflects real activity: delegated subtasks from team tasks, meeting action items the visitor sent to the team, and document jobs. Cards move as the work progresses.
- Clicking the board opens a full-size HTML board panel. From there, clicking a Done card opens its result.
- Visitors can add their own sticky notes as manual to-dos and drag cards between columns. Board state is stored in localStorage and capped at 100 cards, with the oldest Done cards pruned.

## 3. Share results via link
- A "Share" button on any result (text, minutes, analysis with charts, image). It creates a **read-only public page** at `/s/{id}`, where the id is random with at least 128 bits.
- **Storage:**
  - D1 table `shares(id, created_at, expires_at, kind, title, delete_token_hash, report_count, hidden)`
  - the content (sanitized Markdown plus chart images and generated images) in **R2**
  - a size cap per share, for example 2 MB
- **Expiry:** 30 days by default. The visitor can choose 1, 7 or 30 days. A daily Cron Trigger deletes expired shares from D1 and R2.
- **Delete:** on creation, return a secret delete link and also remember it in localStorage under "My shared links". Deleting removes the share immediately.
- **Report:** a "Report" button on the share page records a report (rate-limited per IP). At 3 or more reports the share is auto-hidden pending review. Provide a simple owner-only admin endpoint, protected by an `ADMIN_TOKEN` secret, to list, unhide or delete shares.
- **Share page:**
  - branded and lightweight: logo, title, content, "Made with AgentFloor — try it free" call-to-action
  - `noindex` meta and `X-Robots-Tag`
  - content sanitized again on render
  - no script execution from shared content
- Phase-2 minutes and transcripts can be shared, but show a reminder that shared links are public and may contain names from the meeting.
- Creating shares is rate-limited (for example 10 per visitor per day).

## Acceptance criteria
- Completing tasks grants XP, a level-up unlocks a visible decoration, and the reload keeps progress.
- A team task shows cards moving To do → In progress → Done on the wall board in real time.
- A shared result opens in a private browser window. The delete link removes it, and 3 reports hide it.
- Expired shares are cleaned up (test the cron handler locally).

## Out of scope
Accounts, cross-device sync, public galleries, comments on shares.
