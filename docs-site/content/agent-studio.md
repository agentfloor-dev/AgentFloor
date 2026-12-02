# Agent Studio

Five people on floor 3 who build an AI agent for you. Tell them what the agent should do. They design it, write its system prompt, choose its tools and test it for real. Then they get it ready to use wherever you need it.

They work at five round pods in the middle of floor 3, facing the **test arena** screen. Floor 3 is the pastel floor: the Creator corner, Game Studio in the Gaming nook, the boba bar by the lift, the Loft and the vinyl corner.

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
3. **Real tests:** the agent's own prompt answers each test, and Sasha grades every answer as a pass or a fail and says why. If any fail, press **Send failures to Elias**. He fixes the prompt and Sasha runs the tests again. You get up to two fixes per agent.
4. **Try it live:** chat with the agent right in the result. Each answer uses one chat message.
5. **Hire into your office:** the agent can join the office as one of your own hires. Its name, role and skills are filled in for you, and you pick its look. See [Hire your own](/hire-your-own).
6. **Put it on your website:** a chat bubble for your site, filled in from the agent's description and rules. It needs an account. See [Chat bubble for your site](/website-chat).
7. **Agent JSON and MCP config:** the agent's prompt, tools and tests in one file, for any tool that runs agents. Also an MCP config for Claude Desktop, Cursor and other MCP clients, which connects to the office with your own key from Account. See [For other agents](/mcp).
8. **ERC-8004 registration file:** the agent's identity in the ERC-8004 format, for registering it onchain yourself. See below.

The whole kit is also one result, with PDF and Word like every result.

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
- The tools Kai writes are definitions only: during tests and in the chat, the agent says what it would do with a tool instead of pretending to call it.
- Check the agent yourself before you put it in front of people.
