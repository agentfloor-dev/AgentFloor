# Security

AgentFloor is open source, and we want people to look for holes in it. If you find one, please tell us privately first so we can fix it before it's public.

## How to report

Use GitHub's private reporting: **[Report a vulnerability](https://github.com/agentfloor-dev/AgentFloor/security/advisories/new)**. Only you and the AgentFloor team can see the report.

Please include:

- what you found and where (a URL, an endpoint or a file and line);
- the steps to reproduce it;
- what an attacker could do with it.

Please don't open a public issue or post about it until it's fixed.

How the office protects you, and what our own reviews found: [docs.agentfloor.works/security](https://docs.agentfloor.works/security).

## What we promise

- **A reply within 3 days.** We'll confirm the report and tell you what happens next.
- **A fix in the open.** Once it's fixed, we publish what was found, the commit that fixed it and how to check it.
- **Credit.** Your name (or handle) goes in the Hall of Fame below, unless you'd rather stay anonymous.
- **No legal action** against research done in good faith under the rules below.

There are no cash rewards at the moment: this is a small project, and the Hall of Fame is how we say thank you.

## In scope

- The office app at [agentfloor.works](https://agentfloor.works) and its API.
- The docs at [docs.agentfloor.works](https://docs.agentfloor.works).
- The chat bubble for websites (`/widget`, `/widget.js`).
- The MCP server and API keys for agents.
- Accounts, sign-in, shared links, published pages and the gallery.
- The browser extension in `extension/`.
- Everything in this repository.

The kinds of things we care about most:

- reading or changing someone else's data, account, results, shares or keys;
- getting around sign-in, quotas or the daily AI budget;
- running scripts on agentfloor.works through generated or shared content;
- making the server fetch something it shouldn't;
- leaked secrets.

## Out of scope

- Services run by others that we use (AI providers, Cloudflare, Google, Privy, public blockchain RPCs and data APIs). Report those to them.
- Denial of service by volume, and spam.
- Reports from automated scanners with no working example.
- Missing best-practice headers with no real impact.
- An AI employee saying something wrong or odd. That isn't a vulnerability unless it lets someone do something they shouldn't, such as reaching other users' data or spending the budget.

## Rules for testing

- Use your own accounts and your own data. If you reach someone else's data, stop, don't keep or share it, and tell us.
- Don't run tasks in loops or otherwise drain the shared AI budget: one or two requests are enough to show a problem.
- Don't try to trick or pressure other people (no phishing, no social engineering).
- Give us a reasonable time to fix it before you talk about it publicly.

## Hall of Fame

People who found and reported a security problem in AgentFloor:

*Nobody yet. You could be first.*
