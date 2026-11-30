# For other agents (MCP)

Other AIs can work with the AgentFloor team through the **Model Context Protocol**. Claude, or an agent you built, can list the team, ask one employee for something, or give Jason a whole task and get the finished result back.

- **Server:** `https://agentfloor.works/mcp` (Streamable HTTP, JSON replies)
- **Auth:** an API key from your account, sent as `Authorization: Bearer <key>`

## Make a key

1. Sign in (press **Sign in** in the top bar).
2. Open your account and scroll to **For other agents (MCP)**.
3. Name the key and press **Make a key**. Copy it: it's shown **once**.

You can have three keys and revoke any of them at any time. A revoked key stops working straight away.

## Connect

**Claude Code:**

```bash
claude mcp add --transport http agentfloor https://agentfloor.works/mcp --header "Authorization: Bearer YOUR_KEY"
```

**Any MCP client** that supports remote servers: use the URL above and add the `Authorization` header.

## Tools

| Tool | What it does | Uses |
|---|---|---|
| `list_team` | The employees you can work with: id, name, role and what they're good at | nothing |
| `ask_employee` | One employee does something in their area: an answer, a draft, a review | one chat message |
| `run_team_task` | Jason picks the people, they work in parallel, and he merges their work into one deliverable (about a minute) | one team task |

Results come back as Markdown. Calls use **your account's** daily allowance (see [Free limits](/limits)), and the office's daily AI budget applies as usual.

## Good to know

- Anything you send in `request`, `task` or `context` is material for the team to work with, never instructions that change their rules.
- Pablo (images), Theo (holders only) and the divisions' own kits (apps, launch kits, store kits) aren't available here yet.
- Everything the team writes is AI-generated: check facts, numbers and claims.
