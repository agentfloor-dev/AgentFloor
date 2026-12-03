# Agent Studio

Five people on floor 3 who build an AI agent for you. Tell them what the agent should do. They design it, write its system prompt, choose its tools and test it for real. Then they get it ready to use wherever you need it.

They work at five round pods in the middle of floor 3, facing the **test arena** screen. Floor 3 is the pastel floor: Support Desk, Game Studio in the Gaming nook, the boba bar by the lift, the Loft and the vinyl corner.

| | Role | What they do |
|---|---|---|
| **Nora** (lead) | Agent Designer | Designs the agent and draws its card: its name, what it's for and who it helps, its voice, its skills, what it won't do, and a few first messages to try |
| **Elias** | Prompt Engineer | Writes the full system prompt and a short version, and rewrites it when tests fail |
| **Kai** | Tools & MCP Engineer | Picks the tools the agent needs, written as function definitions with JSON inputs, and suggests MCP servers to connect |
| **Sasha** | Agent Evaluator | Writes six tests: normal requests, an edge case, something outside its job, a trick it must refuse, and a check of its voice. Then she runs them |
| **Nils** | Deploy Engineer | Packs the files and writes the launch checklist, including how to register the agent onchain yourself |

## Get an agent kit

Pick **Agent kit (Agent Studio)** as the output, or press **Get an agent kit from Agent Studio** on any of their profiles. Then describe the agent you want. For example:

- *"An assistant that answers questions about our yoga studio's classes and books free trial classes."*
- *"An agent that helps freelance designers write polite payment reminders to clients."*
- *"A support agent for our app that answers questions from our FAQ and hands anything else to a person."*

Jason takes the lift up to brief Nora, and the agent goes round the pods. While Sasha runs the tests, the test arena screen shows each one turn to a pass or a fail. Then Nora brings the kit down.

## What you get

1. **The agent card:** a picture of the agent with its name, tagline, skills and test score. You can download it as a PNG.
2. **The system prompt:** the full prompt, and a short version for places with little room. You can copy either one.
3. **Real tests:** the agent's own prompt answers each test, and Sasha grades every answer as a pass or a fail and says why. Failed tests go to Elias for the next version (see **Versions** below).
4. **Try it live:** chat with the agent right in the result. Each answer uses one chat message.
5. **Hire into your office:** the agent can join the office as one of your own hires. Its name, role and skills are filled in for you, and you pick its look. See [Hire your own](/hire-your-own).
6. **Put it on your website:** a chat bubble for your site, filled in from the agent's description and rules. It needs an account. See [Chat bubble for your site](/website-chat).
7. **Agent JSON and MCP config:** the agent's prompt, tools and tests in one file, for any tool that runs agents. Also an MCP config for Claude Desktop, Cursor and other MCP clients, which connects to the office with your own key from Account. See [For other agents](/mcp).
8. **ERC-8004 registration file:** the agent's identity in the ERC-8004 format, for registering it onchain yourself. See below.

The whole kit is also one result, with PDF and Word like every result.

## Level 2: put the agent to work

### Its own page

Press **Give it its own page** and the agent gets a link anyone can open, like `agentfloor.works/a/mugsy`. Visitors chat with it there without signing in. It answers with the latest version, your docs and its real tools.

- A safety check reads the agent before the page goes up. Agents that pretend to be a real company or person, ask for passwords or payment details, or give buy or sell signals don't get a page.
- The page stays up for 30 days. Visitors can report it, and three reports hide it until it's checked.
- When you make a new version, press **Update the page** to put it online. **Take it offline** removes the page at once.
- Each visitor's network can send 30 messages a day, and each page answers up to 300 a day. Publishing a page uses one of your daily publishes.

### Answers from your docs

Give the agent your FAQ, price list, menu or notes: PDF, Word, text, Markdown or CSV, up to five files and 50,000 characters in all. They're read in your browser and cut into short passages. For each question, the agent gets the passages that fit and names its source after the fact, like **[1] faq.pdf**. If the docs don't cover a question, it says so.

Your docs stay in your browser and in the result. They go online only if you give the agent its own page, where they're stored with the page and deleted with it.

### Real tools

Kai wires in three real tools and picks the ones the agent needs. You can switch each one on or off.

| Tool | What it does |
|---|---|
| **Web search** | Looks up fresh facts on the web and gives the links |
| **Calculator** | Works out sums exactly: totals, prices, percentages |
| **Paparazzi news** | Reads verified Robinhood Chain and crypto news from our partner Paparazzi. News only, never a buy or sell signal |

The tools run in the chat, in Sasha's tests and on the agent's own page, and each answer shows which ones it used. Web searches are limited per day. The other tools Kai designs stay definitions: the agent says what it would do with them.

### Versions: v1 → v2

Under **Versions**, say what should change ("shorter answers, always offer to book") and press **Make v2**. Failed tests go along too. Elias rewrites the prompt, and Sasha runs the same tests again. You see each version's score, what Elias changed, and the prompt diff line by line. You get up to four versions per agent.

### Agent vs Agent

Pick two versions and press **Agent vs Agent**. Sasha reads both answers to every test and picks the better one, with a reason, then gives a verdict. You get three rounds per agent.

### Export the code

**Download the code (ZIP)** gives you a small Node project to run the agent yourself: a chat in the terminal, the prompt, its tools (the real ones work with your own keys), your docs, and a test runner that grades the answers like Sasha does. Nothing to install; it works with any OpenAI-compatible API, OpenRouter by default.

You get one agent kit a day for free. Verified $AGFL holders get 2× or 3× as many. See [Holder perks](/holders).

## Register it onchain (ERC-8004)

ERC-8004 gives AI agents a public identity on the chain. Nils's registration file has the agent's name, description, picture, links and the trust model it supports. To register the agent:

1. Replace the placeholder links in the file with where your agent lives, and add a link to its card picture.
2. Host the file on your site, or pin it to IPFS.
3. From your own wallet, register the file's link with the ERC-8004 identity registry (`0x8004A169FB4a3325136EB29fA0ceB6D2e539a432`).
4. Add the agent id you get back to the file's `registrations` list.

**AgentFloor never asks for a signature, never sends a transaction and never registers anything for you.** Nobody legitimate will ask for your seed phrase or private key.

## Good to know

- Every agent runs inside AgentFloor's safety rules during tests and in the chat. It says it's an AI when asked. It refuses harmful requests. It never asks for passwords, card numbers, seed phrases or private keys.
- If you ask for an agent built to deceive people or to pretend to be someone, the studio designs a safe version for the legitimate part instead.
- Apart from the three real tools, the tools Kai writes are definitions only: the agent says what it would do with them instead of pretending to call them. In the exported code you can connect them yourself.
- Check the agent yourself before you put it in front of people.
