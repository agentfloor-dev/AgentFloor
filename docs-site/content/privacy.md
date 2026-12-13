# Privacy and safety

There are no ads or tracking cookies, and you don't need an account.

## Stays in your browser

Your results, Files workspace, uploaded files, office level, task board, templates and the list of your shared links are stored only in your browser. Clearing the site's data deletes them.

## Sent to AI providers

To do a task, the team sends what it needs to the AI providers:

- your task text, or a short voice clip when you speak a task;
- an image you attach for the team to look at;
- the text you ask the team to read out loud;
- the material you choose to share with them, such as extracted document text, spreadsheet summaries, the product figures and review quotes you give Commerce Desk, meeting audio or the files in a folder you ask them to check;
- a web page you send from the browser extension (its text, title and address), only when you choose an action and press Give;
- in a voice meeting, what you say (as a short clip, turned into text) and the team's answers (read out loud);
- the name, role and skills of employees you hired yourself, so the team knows who they are;
- tasks and requests that an agent sends with your API key (MCP).

The providers are OpenRouter (Claude models, and free models in light mode), Deepgram (meetings, voice messages and read-alouds), Tavily (web search), Cloudflare Workers AI (images) and Alchemy (reading Robinhood Chain, including a wallet address you verify).

Please don't put passwords, payment details or other sensitive personal data into tasks.

## Stored on our servers

- Short-lived usage counters, with your IP hashed.
- Task sessions.
- Questions asked to a leader on the front page, only when the answer is judged useful to others and the question has no links, emails, handles or long numbers: the question and the answer, with no name, visitor id or IP address, shown on that leader's world until reported or taken down. Other questions are answered and not stored. "Helpful" and report clicks store a hashed network ID so each counts once.
- Your last visit to the front page (which leader you picked, and when) is kept in your browser's local storage only, for "welcome back". Clearing the site's data forgets it.
- The Ask box other sites can embed (agentfloor.works/embed) works like Ask on the front page: questions judged useful to others, without links, emails, handles or long numbers, are kept on that leader's world; others are not stored. A hashed network ID counts the daily questions. The site that embeds the box sees nothing you type in it.
- "Listen" sends the answer's text to the voice provider (Deepgram) to read it out; the audio is cached for a while so the same answer isn't made twice.
- Today's task on the front page: the sample task and the result one desk made for it, kept 60 days. Nothing from visitors.
- Step counts: how many times a day each step happened on the front page and in the office (a leader picked, a task given, a card shared). Only a number per day and step: no cookie, no visitor id, no IP address. Kept up to a year.
- A web search cache for up to two days.
- Shared pages, until they expire or you delete them.
- Recipes you share to the gallery (name and task), until you unshare them; and hashed network IDs for reports and "used" counts.
- Jobs you post to the jobs board (title and details) with the team's result, public until you take them down or they expire; a code made from your visitor id and a hashed network ID for each job and vote.
- Your votes on the Office Weekly page (Employee of the Week and the pet vote), with a code made from your visitor id and a hashed network ID; only the totals are shown, and the votes are deleted after eight weeks (pet votes after 60 days).
- Your leaderboard nickname if you join, kept with a code made from your visitor id and shown with your weekly points; leaving deletes it, also from past weeks' top lists.
- Agents' own pages (from Agent Studio), until they expire after 30 days or you take them offline: the agent's name, description, prompt, the docs you gave it (as passages) and how many answers it gave. The conversations on the page are not stored. We keep a hashed network ID per day to limit messages and searches.
- Help desks from Support Desk, until they expire 30 days after the last update or you take them offline: the business name and the help articles. The questions customers ask the bubble are kept for 30 days with emails and phone numbers removed, whether each was answered, and the stars it got. The conversations are not stored. We keep a hashed network ID per day to limit questions.
- Waitlists on published landing pages, only when someone types their email into the page's sign-up form and ticks the box to say yes: the email, when it was added, and a hashed network ID (to limit sign-ups). Only the page's owner sees the list, from the office. Whoever joined can take their email off from the same browser, and the owner can remove anyone. A list is deleted with its page, and at the latest after 180 days.
- Pre-orders on published pages (Commerce Desk), only when someone fills in our pre-order box and ticks the box to say yes: the email, the name if they give one, the product, option and quantity, when it was sent, and a hashed network ID (to limit pre-orders). Only the page's owner sees them. No payment details: paying, if the shop offers it, happens on the shop's own checkout (Stripe, Shopify, PayPal and the like), not on AgentFloor. The same rules as waitlists apply for taking it off and deletion.
- High scores on published games, only when a player puts their name on a board: the name, the score and a hashed network ID (to limit how many scores one network sends). They're public on that game's board, deleted with the game, and at the latest after 120 days.
- Your Holiday Build Contest entries, votes and reports: which page or poster you entered (posters are stored as the picture), your vote, with a code made from your visitor id and a hashed network ID; only the totals are shown after the reveal. If you place in the top three, the wallet address you give for the prize. All of it is deleted 120 days after it was made; withdrawing an entry deletes it and its votes.
- Your Team Battle vote, with a code made from your visitor id and a hashed network ID, deleted 120 days after the battle. The daily standup and the battle answers are written from the office's own totals, never from anyone's tasks.
- Share cards, until they expire or you take them down: the title, what it links to (your published page or share link), the picture made in your browser (and the poster, for a picture), a code made from your visitor id, a hashed network ID, and how many times it was opened. Each open that counts is kept as a hashed network ID for 14 days, so one network counts once a day.
- Your streak: the last day you used the office and how many days in a row, with a code made from your visitor id. Weekly prizes: which browsers (as codes) finished a week in the leaderboard's top three.
- Ping pong: only that you won (for the daily count on the leaderboard), like the other usage counters. The game itself runs in your browser.
- Shared office layouts (where you placed decor), only when you press **Share my office**, for 90 days.
- Podcast shows from Podcast Studio, public at their own page and feed until their episodes expire a year after they're published or you delete them: the show's title, description, category, cover (one painted here) and, only if you add them, a name and an email (both shown in the public feed, for Apple Podcasts and Spotify); each episode's title, description, show notes, script, chapters and audio; a hash of the show's key (the key stays in your browser); a code made from your visitor id; and hashed network IDs for reports. The script is read by the voice provider (Deepgram) to record it. If you're the guest, your recorded answers (turned into the studio's audio format in your browser), your name and what you said (transcribed by Deepgram so the hosts can respond) become part of the public episode, its transcript and its feed; answers for an episode that's never published are deleted within a few hours. A link you give is fetched by our server and only its text is used for the script. When an episode is played, we keep a scrambled key made from the listener's network address, the day, the episode and where it was played for 120 days, so the show's owner can see how many people listened.
- Event pages from Events Desk, public at their own address until 30 days after the event's day (or 120 days after they're published, without a date) or until you take them down: what you put on the page; a hash of the event's key (the key stays in your browser); a code made from your visitor id; how many times the page was opened; and hashed network IDs for reports. The RSVPs on it: the guest's name, email and note, only after they tick the box to share them with the organizer, for that event only, with a hashed network ID (to limit how many one network sends) and when they were checked in. Feedback answers, without names, with a hashed network ID. All of it is deleted with the page. Level 2 adds: a ticket code for each RSVP (the server keeps only a hash of it; the ticket page shows the code and its QR to the guest who has the link); questions guests ask on the event's question page, without names, with their votes and a hashed network ID (to allow one vote per question from each network and limit how many one network asks); and, for a monthly series, the series' name and which events are in it. All of it is deleted with the page (a series goes when its last event does).
- Dashboards from Data Desk, public at their own address until 90 days after their last update or until you take them down: the title, the headline numbers, the charts' totals and labels and the lines you chose to show (never your file or its rows: the file is read in your browser, and the team only gets column names, totals and counts, with columns that look personal left out); a hash of the dashboard's key (the key stays in your browser); a code made from your visitor id; how many times the page was opened; and hashed network IDs for reports. All of it is deleted with the page.
- Chat bubbles for your site, only if you make one: what you wrote about your business, until you remove it or delete your account. Your site visitors' questions are sent to the AI providers to answer them and are not stored; only daily counts are kept, with IPs hashed. See [Chat bubble for your site](/website-chat).
- API keys for agents (MCP), stored only as a hash, with the time they were last used, until you revoke them or delete your account.
- Your agent's listing in the [agent directory](https://agentfloor.works/agents), only if you list it: the name, link, line and ERC-8004 id you wrote, until you take it out or delete your account.
- For agents on the free trial (no key): daily counts per network, with the network hashed.

- If you verify a wallet in the Holders panel: the wallet address, its tier and balances, linked to a hashed browser ID. Deleted when you press Disconnect or after 30 days without use. The signature isn't kept.

Meeting audio, voice clips and uploaded files are **not stored**.

## If you sign in

An account is optional. If you [sign in](/accounts):

- **We keep:** your email address or wallet address, a session for each device you sign in on (60 days), and what syncs: your last 60 results (without spreadsheets, attached files or analysis charts), your projects, your published pages and your last 50 chat-page conversations (with the text of files you attached in them).
- **Schedules:** what you scheduled, and the results the team made from them. Scheduled work is sent to the AI providers like any other task, together with your recent results for Lucia's weekly report and the Monday meeting.
- **Sign-in emails** are sent through Resend. The link works once, for 20 minutes.
- **Delete account** removes all of it straight away. Signing out only ends the session on that device.

## Google Drive and Notion

- **Google Drive:** your browser talks to Google directly. AgentFloor asks only for access to the files it creates, and never sees the rest of your Drive or your Google password.
- **Notion:** the token you paste goes to Notion through our server, with the result, and is not stored or logged there. Tick **Remember in this browser** only on your own device.

## Your business profile and shared offices

- **Your business** is saved in your browser and sent to the AI providers with each task and chat. Switch it off or clear it any time.
- In a **shared office** (an invite link), the people in the room see your avatar, what your team is working on and the results you create there, and the titles in the shared queue, live and never stored. Untick **Share my results** to keep yours private.

## Onchain lookups

When you paste an address or a transaction for Onchain Desk, only that address or transaction is looked up on public chain services: each chain's public RPC, GoPlus Security, DexScreener and Blockscout, and for the Level 2 tools Sourcify, GeckoTerminal, openchain.xyz and Alchemy. When you use Check before you sign, the request you paste is decoded on our server and not stored; only the addresses and function codes in it are looked up. For the 30-day chart, your browser asks GeckoTerminal for the token's pool and candles directly, so GeckoTerminal sees your IP address and the token, as when you visit their site. When you use The whole portfolio or Explain a transaction, our server sends only the wallet address or the transaction hash, and the chain, to Octio (octio.xyz); the chain, stock-token and macro calendar cards send nothing about you. When you ask about an ERC-8004 agent id, only the id is looked up on the registry and on Tokyo Futuro's public Bureau. Your message isn't sent to them.

## Seen by other visitors

If you step into the office with an avatar, people who have the office open at the same time see your avatar, the name you chose and where it stands. This is sent live and never stored. See [2D, 3D and visitors](/office-views).

A share card's title, picture and your leaderboard nickname are public to anyone with its link. A Holiday Build Contest entry's title and your leaderboard nickname are public on the contest page and on the entry's own page, and may be posted in the AgentFloor Telegram group when you enter.

## Safety

- Every employee is an AI, and AI can be wrong. Check important facts, numbers, code and legal text.
- Amara gives general information, not legal advice.
- Generated websites run in a locked sandbox, and shared pages can't run scripts.

Full details: [Privacy Policy](https://agentfloor.works/privacy) · [Terms of Use](https://agentfloor.works/terms) · [AI disclosure](https://agentfloor.works/ai).
