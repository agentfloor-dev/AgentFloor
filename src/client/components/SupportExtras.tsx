import { helpCenterHtml, ticketsCsv, type Urgency } from "../../shared/supportdesk";
import { WIDGET_LIMITS } from "../../shared/widget";
import { accountUi } from "../account/account";
import { downloadBlob } from "../meeting/docx";
import { approval } from "../trust/approval";
import { actions, useStore, type Result, type ResultExtra } from "../store";
import { draftWidget } from "./WidgetSetup";

type Support = Extract<ResultExtra, { kind: "support" }>;

const URGENCY_LABEL: Record<Urgency, string> = { urgent: "Urgent", high: "High", normal: "Normal", low: "Low" };

async function copy(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    actions.toast(done);
  } catch {
    actions.toast("Select the text and copy it.");
  }
}

/** Support Desk's kit: the sorted inbox with a reply to each, reply templates, the help center, and hand-offs. */
export function SupportExtras({ r, ex }: { r: Result; ex: Support }) {
  const kit = ex.kit;
  const slug = kit.business.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "support";
  const helpText = kit.articles.map((a) => `Q: ${a.title}\nA: ${a.body}`).join("\n\n");
  const toBubble = () => {
    draftWidget({
      name: kit.business.slice(0, WIDGET_LIMITS.name),
      employee: "iris",
      about: `${helpText}`.slice(0, WIDGET_LIMITS.about),
      greeting: "Hi! I'm Iris, an AI assistant. Ask me anything about orders, shipping or returns.".slice(0, WIDGET_LIMITS.greeting),
      color: "#2F5BEA",
    });
    accountUi.open();
    window.setTimeout(() => document.querySelector(".widget-setup")?.scrollIntoView({ block: "start", behavior: "smooth" }), 400);
  };
  const toAgent = () => {
    useStore.setState({
      outputKind: "agent",
      draft: `A friendly customer support agent for ${kit.business}. It answers from this help center only, says it's an AI, and hands anything it can't answer to a person.\n\n${helpText}`.slice(0, 3900),
    });
    document.getElementById("task")?.focus();
    actions.toast("The help center is in the task box. Give it to Jason and Agent Studio builds and tests the agent.");
  };

  return (
    <div className="doc-extras support-extras">
      {kit.tickets.length > 0 && (
        <section>
          <h4>
            Inbox <span className="muted small">· {kit.tickets.length} sorted, urgent first</span>
          </h4>
          <ul className="ticket-list">
            {kit.tickets.map((t) => (
              <li key={t.id} className={`tk-${t.urgency}`}>
                <details>
                  <summary>
                    <span className="tk-badge">{URGENCY_LABEL[t.urgency]}</span>
                    <b>{t.from}</b> <span className="muted small">· {t.topic}{t.mood === "upset" ? " · upset" : ""}</span>
                    <span className="tk-sum">{t.summary}</span>
                  </summary>
                  <p className="small tk-reply">{t.reply}</p>
                  <button type="button" className="btn small" onClick={() => approval.gate(r, "copy the reply", () => void copy(t.reply, `Reply to ${t.from} copied.`))}>
                    Copy reply
                  </button>
                </details>
              </li>
            ))}
          </ul>
          <div className="result-actions">
            <button type="button" className="btn small" onClick={() => approval.gate(r, "download the inbox", () => downloadBlob(new Blob([ticketsCsv(kit.tickets)], { type: "text/csv;charset=utf-8" }), `${slug}-inbox.csv`))}>
              Download the inbox (CSV)
            </button>
          </div>
        </section>
      )}
      {kit.macros.length > 0 && (
        <section>
          <h4>Reply templates</h4>
          <ul className="prospect-list">
            {kit.macros.map((m) => (
              <li key={m.name}>
                <div>
                  <b>{m.name}</b>
                  <span className="muted small"> · {m.when}</span>
                </div>
                <button type="button" className="btn small" onClick={() => approval.gate(r, "copy the template", () => void copy(m.body, `“${m.name}” copied.`))}>
                  Copy
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {kit.articles.length > 0 && (
        <section>
          <h4>Help center <span className="muted small">· {kit.articles.length} articles</span></h4>
          <p className="muted small">One page with a search box and every article, ready to put on your site. Fill in the [placeholders] first.</p>
          <div className="result-actions">
            <button type="button" className="btn small primary" onClick={() => approval.gate(r, "download the help center", () => downloadBlob(new Blob([helpCenterHtml(kit.business, kit.articles)], { type: "text/html" }), `${slug}-help-center.html`))}>
              Download the help center (.html)
            </button>
            <button type="button" className="btn small" onClick={toBubble} title="Iris answers from the help center in a chat bubble on your site (needs an account)">
              Put it on your website chat bubble
            </button>
            <button type="button" className="btn small" onClick={toAgent} title="Agent Studio builds a support agent from the help center and tests it">
              Build a support agent
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
