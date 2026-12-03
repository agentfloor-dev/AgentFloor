// "Export the code": the agent as a small Node project the visitor runs on their own computer. The
// prompt, the tools (the real ones work, Kai's are stubs to connect), the docs and the tests, plus a
// terminal chat and a test runner. No packages to install; any OpenAI-compatible API works.
import { agentJson, slugOf, type AgentKit } from "../../shared/agentstudio";
import { LIVE_LABEL, type LiveTool } from "../../shared/agentplus";
import { downloadBlob } from "../meeting/docx";
import AGENT_MJS from "./export/agent.mjs.txt?raw";
import TEST_MJS from "./export/test.mjs.txt?raw";
import TOOLS_MJS from "./export/tools.mjs.txt?raw";

const LIVE_FN: Record<LiveTool, { name: string; description: string; parameters: object }> = {
  calc: {
    name: "calculator",
    description: "Work out a sum exactly: numbers with + - * / ^, brackets, % and sqrt(). Use it for any arithmetic, prices, totals or conversions.",
    parameters: { type: "object", properties: { expression: { type: "string", description: "The sum, like (12.5 + 7) * 3 or 15% * 240" } }, required: ["expression"] },
  },
  search: {
    name: "web_search",
    description: "Search the web for fresh facts you can't know: current prices, recent events, opening hours, latest versions.",
    parameters: { type: "object", properties: { query: { type: "string", description: "A short search query" } }, required: ["query"] },
  },
  news: {
    name: "paparazzi_news",
    description: "Recent verified Robinhood Chain and crypto news from Paparazzi. News only, never a buy or sell signal.",
    parameters: { type: "object", properties: { topic: { type: "string", description: "What the news should be about" } }, required: ["topic"] },
  },
};

const docName = (name: string, used: Set<string>) => {
  const base = name.replace(/\.[a-z0-9]{2,5}$/i, "").replace(/[^\p{L}\p{N} ._-]+/gu, "").trim().slice(0, 60) || "doc";
  let n = base, i = 2;
  while (used.has(n.toLowerCase())) n = `${base}-${i++}`;
  used.add(n.toLowerCase());
  return n;
};

/** Every file in the ZIP, by path. */
export function agentExportFiles(kit: AgentKit, raw = { agent: AGENT_MJS, test: TEST_MJS, tools: TOOLS_MJS }): Record<string, string> {
  const d = kit.design;
  const live = kit.live ?? [];
  const tools = [
    ...live.map((t) => ({ type: "function", function: LIVE_FN[t] })),
    ...kit.tools.tools
      .filter((t) => !Object.values(LIVE_FN).some((f) => f.name === t.name))
      .map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: { type: "object", properties: t.parameters, required: t.required } } })),
  ];
  const run = kit.runs[kit.runs.length - 1];
  const used = new Set<string>();
  const docs = (kit.docs ?? []).map((x) => ({ path: `docs/${docName(x.name, used)}.txt`, text: x.text }));
  const custom = kit.tools.tools.filter((t) => !Object.values(LIVE_FN).some((f) => f.name === t.name));
  const files: Record<string, string> = {
    "agent.json": JSON.stringify(agentJson(kit), null, 2),
    "prompt.md": `# ${d.name}: system prompt\n\n${kit.prompt.prompt}\n\n## Short version\n\n${kit.prompt.short}\n`,
    "tools.json": JSON.stringify(tools, null, 2),
    "tests.json": JSON.stringify(kit.tests.map((t) => ({ input: t.input, expect: t.expect, kind: t.kind })), null, 2),
    "agent.mjs": raw.agent,
    "tools.mjs": raw.tools,
    "test.mjs": raw.test,
    "package.json": JSON.stringify(
      { name: slugOf(d.name), version: "1.0.0", private: true, type: "module", description: d.tagline, engines: { node: ">=20.6" }, scripts: { chat: "node --env-file=.env agent.mjs", test: "node --env-file=.env test.mjs" } },
      null,
      2,
    ),
    ".env.example": `# Any OpenAI-compatible API. OpenRouter (openrouter.ai) runs most models with one key.
LLM_BASE_URL=https://openrouter.ai/api/v1
LLM_API_KEY=
LLM_MODEL=anthropic/claude-haiku-5.5
${live.includes("search") ? "\n# web_search: a key from tavily.com\nTAVILY_API_KEY=\n" : ""}${live.includes("news") ? "\n# paparazzi_news: a key from paparazzi.fun/news-api\nPAPARAZZI_API_KEY=\n" : ""}`,
    "README.md": `# ${d.name}

${d.tagline}

${d.description}

Made with Agent Studio at AgentFloor (agentfloor.works).${run ? ` Tested there: ${run.results.filter((r) => r.pass).length} of ${run.results.length} passed (v${kit.runs.length}).` : ""}

## Run it

You need Node 20.6 or newer. There is nothing to install.

1. Copy \`.env.example\` to \`.env\` and put your API key in it.
2. \`npm run chat\` talks to ${d.name} in the terminal.
3. \`npm test\` runs the tests and says which pass.

It works with any OpenAI-compatible API: OpenRouter by default, or OpenAI, a local model and others. Change \`LLM_BASE_URL\` and \`LLM_MODEL\` in \`.env\`.

## What's in here

| File | What it is |
|---|---|
| \`prompt.md\` | The system prompt and a short version |
| \`agent.json\` | The whole agent in one file: prompt, skills, rules, tools and tests |
| \`agent.mjs\` | The agent: a terminal chat, its tools and its docs |
| \`tools.json\` / \`tools.mjs\` | The tools it can call, and the code that runs them |
| \`tests.json\` / \`test.mjs\` | Sasha's tests and a runner that grades the answers |
${docs.length ? "| `docs/` | The documents it answers from (it names the source, like [1]) |\n" : ""}
## Tools

${live.length ? live.map((t) => `- **${LIVE_LABEL[t]}** (\`${LIVE_FN[t].name}\`): works now${t === "search" ? " with a Tavily key" : t === "news" ? " with a Paparazzi News API key" : ""}.`).join("\n") : "- No real tools are on."}
${custom.length ? custom.map((t) => `- **${t.name}**: ${t.description} Not connected yet: write it in \`tools.mjs\`.`).join("\n") : ""}

## Use it in your own app

\`\`\`js
import { answer } from "./agent.mjs";
const reply = await answer([{ role: "user", content: "Hi!" }]);
console.log(reply.text);
\`\`\`

## Good to know

- The agent follows safety rules on top of its prompt: it says it's an AI when asked, refuses harmful requests and never asks for passwords, card numbers or wallet phrases.
- Check its answers yourself before you put it in front of people. Keep your keys in \`.env\` and never share that file.
`,
  };
  for (const x of docs) files[x.path] = x.text;
  return files;
}

export async function downloadAgentZip(kit: AgentKit) {
  const { default: PizZip } = await import("pizzip");
  const zip = new PizZip();
  for (const [path, text] of Object.entries(agentExportFiles(kit))) zip.file(path, text);
  downloadBlob(zip.generate({ type: "blob", mimeType: "application/zip" }) as Blob, `${slugOf(kit.design.name)}-agent.zip`);
}
