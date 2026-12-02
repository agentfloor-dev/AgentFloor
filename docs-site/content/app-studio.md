# App Studio

App Studio is the office's app-building division: ten engineers in the east wing who take one app idea all the way from a feature list to reviewed code. Choose **App (App Studio)** as the output, press **🧩 Build an app with App Studio** on any of their profiles, or just write *"Build an app that…"*.

## Who does what

| # | Who | Role | What they hand over |
|---|---|---|---|
| 1 | **Clara** | Product Manager | Features as user stories, priorities, and what version 1 leaves out |
| 2 | **Henrik** | Software Architect | The repository structure, the data model and the API contract |
| 3 | **Aiko** | Product Designer | Every screen, the navigation, colours and fonts |
| 4 | **Mateo** | Frontend Developer | The clickable prototype |
| 5 | **Felix** | Backend Developer | The API server, on the same contract as Mateo |
| 6 | **Priya** | Database Engineer | The schema and demo data that match Felix's queries |
| 7 | **Zoe** | QA Engineer | Bugs found against the spec, and automated tests |
| 8 | **Kofi** | Security Engineer | Security findings with concrete fixes |
| 9 | **Bruno** | DevOps Engineer | README, Dockerfile, CI and deploy steps |
| 10 | **Ada** | Tech Lead | The review: approved, or one round of fixes first |

The screen on the studio's back wall shows who is working right now, the bugs and security notes so far, and Ada's verdict. A build usually takes **five to eight minutes**.

When Ada asks for changes, she walks over to Mateo and Felix, they work through her list together with Zoe's and Kofi's serious findings, and Ada checks the fixes before release.

## What you get

- **A clickable prototype.** One HTML file with every screen, working with built-in demo data. Preview it as a phone, tablet or desktop, or full screen. It runs in a locked sandbox.
- **The whole project as a .zip:**
  - `frontend/index.html`: the prototype. Set `API_BASE` at the top of its script to use the real backend.
  - `backend/`: Node.js 20, TypeScript, Hono and SQLite, with input validation.
  - `database/`: the schema and demo data.
  - `backend/test/`: Vitest tests.
  - `README.md`, `Dockerfile`, `.env.example` and a GitHub Actions workflow.
  - `docs/SPEC.md`: the spec document.
- **The spec document** as the result itself: features, screens, architecture, API, QA and security results and Ada's review. Download it as **PDF** or **Word** like any result.
- **Three changes, one part at a time.** Pick **a screen** (Mateo changes the prototype, for example *"Add a cooking timer to the recipe screen"*) or **the backend** (Felix changes one endpoint or rule, for example *"Return recipes newest first"*). The rest stays as it is.
- **A version history.** Every change gets a version (v1, v2, v3…) with who made it and which files changed, lines added and removed. **Back to vN** undoes the last change, free.
- **Publish** the prototype online and share it in the gallery. See [Publish and the gallery](/gallery).
- **Send to GitHub**: the whole project as a new repository on your GitHub, in one commit. Paste a GitHub token with the "repo" scope (the link in the form creates one). The token goes only to GitHub, never to AgentFloor, and it's forgotten when you close the tab unless you tick "remember".

## The tools around your app

Under the prototype, each specialist has a tool. The pictures, the CSV files and Zoe's tests are made in your browser and use nothing from your limits.

| Who | Tool | What you get |
|---|---|---|
| **Clara** | The roadmap | Every feature as an issue, labelled by priority, plus what v1 leaves out and Kofi's notes. **Create issues** puts them in one of your GitHub repositories (with the token from Send to GitHub), or download a CSV for Linear, Jira or Trello. |
| **Henrik** | The architecture | One picture of the prototype, the API endpoints and the database tables, with the stack. As a PNG. |
| **Aiko** | Every screen | Each screen in a phone frame, what is on it, and where it leads. As a PNG. |
| **Priya** | The database, drawn | The tables, their fields, primary keys and the links between them as a PNG, and the demo data as CSV (one file per table). |
| **Zoe** | Tests, run for real | She opens the prototype in a locked sandbox, calls every endpoint of its demo store, tries to save an empty form and visits every screen. You see pass or fail for each check. **Send the failures to Mateo** turns them into one change. |
| **Kofi** | Security fixes | **Fix all** sends his findings to Mateo (prototype) and Felix (backend) in one go. Once per app, and it doesn't use one of your changes. Sign-in stays a next step. |

## Bring your own code

Built something elsewhere? With **App (App Studio)** chosen as the output, press **Or bring your own code (.zip)** under the box and pick a zip of your project. Anything you type in the box goes to Ada as a note.

- **Ada** (tech lead) reads it and writes an honest review: a verdict, the problems most serious first with the file and a concrete fix, what's good, and a fix plan where each step has an owner in App Studio.
- **Bruno** (DevOps) adds what it is missing to build and deploy: a GitHub Actions workflow, a Dockerfile, `.dockerignore` and `.env.example`, using your project's own commands.
- You get the review as the result, plus **FIX-PLAN.md** and Bruno's files to download.

Your browser opens the zip. It never sends `node_modules`, build output, lock files or binaries, and it never reads files that look like secrets (`.env`, keys, certificates). The review says which ones it left out. Zips up to 15 MB; Ada reads up to 30 files. It uses **one task**.

Every result is also saved in **Files › Results › Apps**, with the project's folders, so you can browse the code there.

## Good to know

- **Version 1 is deliberately small.** It has demo users instead of sign-in, and no payments. Real sign-in and payments are listed as next steps in the spec.
- **It's AI-generated code.** It's reviewed by the team, but review and test it yourself before you use it with real users or data.
- **Hosting.** Publish puts the prototype online for 30 days. The backend runs wherever you like: locally, or with the Dockerfile on any container host.
- App Studio won't build apps that imitate a real company's app, bank or login page, phishing or scam apps, malware or spyware, or anything meant to deceive or harm.

See [Free limits](/limits) for how many builds you get per day.
