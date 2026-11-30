# Security

AgentFloor is open source, and we want people to look for holes in it. This page says how to report one, how the office protects you, and what our own reviews found.

## Report a problem

Use GitHub's private reporting: **[Report a vulnerability](https://github.com/agentfloor-dev/AgentFloor/security/advisories/new)**. Only you and the AgentFloor team see it.

- We reply within 3 days.
- Once it's fixed, we publish what was found and the commit that fixed it.
- Your name goes in the Hall of Fame below, unless you'd rather stay anonymous.
- There are no cash rewards at the moment.

The full rules (what's in scope, how to test without harming anyone) are in [SECURITY.md](https://github.com/agentfloor-dev/AgentFloor/blob/main/SECURITY.md). In short: use your own accounts, don't drain the shared AI budget, and give us time to fix it before you talk about it.

## How the office protects you

- **Sign-in:** a wallet signs a standard Sign-In with Ethereum message that names agentfloor.works and works once. An email link shows the address it signs in as and waits for you to confirm. Sessions and API keys are stored only as hashes.
- **Your data:** everything you don't sync stays in your browser. Synced work is tied to your account, and every request is checked against it. See [Privacy and safety](/privacy).
- **Published pages and websites:** they run on a separate address in a locked sandbox, inside a frame with a report bar they can't hide. They can't read anything of yours or send you to another site.
- **Shared links:** shared pages can't run scripts at all.
- **The daily AI budget:** limits per visitor and per network, a human check before paid work, and a budget that's held before each AI call (not counted afterwards), so nobody can use up the office for everyone else.
- **Onchain Desk:** read-only. It never signs, sends or asks for a seed phrase.

## Reviews

### December 2026: a full review of the code

We reviewed the whole codebase in four parts: sign-in and keys; costs and abuse; content, sharing and the chat bubble; secrets, database queries and dependencies. What it found and what we did:

| Found | How serious | Done |
|---|---|---|
| A sign-in link someone else asked for could sign you into their account without asking, and copy the work in your browser into it | High | The link now shows the address and waits for you. From a link asked for elsewhere, your existing work stays in your browser |
| A failed meeting upload gave the free meeting back but kept the session open, so one meeting could be transcribed many times | High | One transcript per meeting; a failed one ends the session. Transcription now counts in the daily budget |
| Many requests at once could all pass a daily limit before any of them counted, and one agent request could start ten jobs | High | Limits now count and check in one step; agents send one job per request; wallet sign-in needs the human check |
| A session started for one kind of work could be used for a more expensive one | Medium | Each studio only accepts its own sessions |
| Calls running at the same time could go past the daily AI budget | Medium | The cost of each call is held against the budget before it starts |
| The website chat bubble counted questions after answering them | Medium | It counts first, and there's a daily ceiling across all chat bubbles |
| A published page could draw a fake form from a script, past the safety check | Medium | The check reads scripts too; pages open in a frame with a bar they can't hide and can't leave for another site |
| The wallet sign-in message didn't name the site, so a wallet couldn't warn about a look-alike site | Medium | Standard Sign-In with Ethereum messages, each usable once |
| Limits per network treated every IPv6 address as a separate visitor | Medium | IPv6 addresses count per /64 network, like one household |
| Smaller items: a missing safety check on hired staff names in one view, account deletion leaving expired links behind, a schedule that could run twice if pressed quickly, a token in a web address, an old dependency, an extra public address for the API | Low | Fixed |

**What was already solid:** no secrets anywhere in the code or its history, every database query uses parameters, no request goes to an address a visitor chooses, nobody can open another account's data by changing an ID, and generated websites never run with access to the office.

**Known limits we're still working on:** a few libraries inside the wallet sign-in package have advisories that can, at worst, slow down your own browser tab; we update them as their makers release fixes. Tightening the office's own script policy further is planned.

## Hall of Fame

People who found and reported a security problem in AgentFloor:

*Nobody yet. You could be first.*
