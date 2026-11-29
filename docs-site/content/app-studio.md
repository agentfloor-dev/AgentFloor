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
- **Two changes** to the prototype: ask Mateo, for example *"Add a dark mode toggle"*.
- **Publish** the prototype online and share it in the gallery. See [Publish and the gallery](/gallery).
- **Send to GitHub**: the whole project as a new repository on your GitHub, in one commit. Paste a GitHub token with the "repo" scope (the link in the form creates one). The token goes only to GitHub, never to AgentFloor, and it's forgotten when you close the tab unless you tick "remember".

Every result is also saved in **Files › Results › Apps**, with the project's folders, so you can browse the code there.

## Good to know

- **Version 1 is deliberately small.** It has demo users instead of sign-in, and no payments. Real sign-in and payments are listed as next steps in the spec.
- **It's AI-generated code.** It's reviewed by the team, but review and test it yourself before you use it with real users or data.
- **Hosting.** Publish puts the prototype online for 30 days. The backend runs wherever you like: locally, or with the Dockerfile on any container host.
- App Studio won't build apps that imitate a real company's app, bank or login page, phishing or scam apps, malware or spyware, or anything meant to deceive or harm.

See [Free limits](/limits) for how many builds you get per day.
