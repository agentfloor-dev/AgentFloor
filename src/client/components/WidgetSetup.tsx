import { useEffect, useState } from "react";
import { TEAM_BY_ID } from "../../shared/team";
import { embedCode, WIDGET_COLORS, WIDGET_LIMITS, WIDGET_PEOPLE, type WidgetInput, type WidgetView } from "../../shared/widget";
import { api, ApiFailure } from "../api";
import { actions } from "../store";

const ORIGIN = typeof location !== "undefined" && /^https?:\/\/(localhost|127\.)/.test(location.origin) ? location.origin : "https://agentfloor.works";
const blank: WidgetInput = { name: "", employee: "rosa", about: "", greeting: "", color: "#2F5BEA" };

/** A chat bubble filled in elsewhere (Agent Studio's "Put it on your website"), opened as a new one. */
let pending: WidgetInput | null = null;
export function draftWidget(w: WidgetInput) {
  pending = w;
}

/** "Ask the office, anywhere": put one employee on your own website as a chat bubble. */
export function WidgetSetup() {
  const [list, setList] = useState<WidgetView[] | null>(null);
  const [form, setForm] = useState<{ id: string | null; data: WidgetInput } | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => api.widgets().then((r) => setList(r.widgets)).catch(() => setList([]));
  useEffect(() => {
    void load();
    if (pending) {
      setForm({ id: null, data: pending });
      pending = null;
    }
  }, []);
  const copy = async (t: string) => {
    try {
      await navigator.clipboard.writeText(t);
      actions.toast("Copied. Paste it before </body> on your site.");
    } catch {
      actions.toast("Select the code and copy it.");
    }
  };
  const set = (p: Partial<WidgetInput>) => setForm((f) => (f ? { ...f, data: { ...f.data, ...p } } : f));
  const save = async () => {
    if (!form) return;
    setBusy(true);
    try {
      if (form.id) await api.updateWidget(form.id, form.data);
      else await api.createWidget(form.data);
      setForm(null);
      void load();
      actions.toast(form.id ? "Saved. The bubble on your site uses it straight away." : "Your chat bubble is ready. Copy the code onto your site.");
    } catch (err) {
      actions.toast(err instanceof ApiFailure && err.code !== "invalid" ? err.message : "Check the fields: a name, and at least a few lines about your business.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="agent-keys widget-setup">
      <h3 className="account-h">Ask the office, on your site</h3>
      <p className="muted small">
        Put one employee on your own website as a chat bubble. They answer visitors' questions from what you write about your business, say they're an AI, and send anything they don't know back to you. Up to {WIDGET_LIMITS.perDay} answers a day per bubble.
      </p>
      {list && list.length > 0 && !form && (
        <ul className="my-pages">
          {list.map((w) => (
            <li key={w.id} className="widget-row">
              <div>
                <b>{w.name}</b>{" "}
                <span className="muted small">
                  · {TEAM_BY_ID[w.employee].name} · {w.today} answer{w.today === 1 ? "" : "s"} today
                </span>
                <code className="key embed">{embedCode(ORIGIN, w.id)}</code>
              </div>
              <div className="result-actions">
                <button type="button" className="btn small primary" onClick={() => void copy(embedCode(ORIGIN, w.id))}>Copy code</button>
                <button type="button" className="btn small" onClick={() => setPreview(preview === w.id ? null : w.id)}>{preview === w.id ? "Hide preview" : "Try it"}</button>
                <button type="button" className="btn small" onClick={() => setForm({ id: w.id, data: { name: w.name, employee: w.employee, about: w.about, greeting: w.greeting, color: w.color } })}>Edit</button>
                <button
                  type="button"
                  className="btn small danger"
                  onClick={async () => {
                    await api.deleteWidget(w.id).catch(() => undefined);
                    if (preview === w.id) setPreview(null);
                    void load();
                    actions.toast("Removed. The bubble disappears from your site.");
                  }}
                >
                  Remove
                </button>
              </div>
              {preview === w.id && <iframe className="widget-preview" title="Chat bubble preview" src={`/widget?id=${w.id}&preview=1`} />}
            </li>
          ))}
        </ul>
      )}
      {form ? (
        <form
          className="widget-form"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <label>
            Business name
            <input value={form.data.name} maxLength={WIDGET_LIMITS.name} placeholder="e.g. Northside Bakery" onChange={(e) => set({ name: e.target.value })} required />
          </label>
          <label>
            Who answers
            <select value={form.data.employee} onChange={(e) => set({ employee: e.target.value as WidgetInput["employee"] })}>
              {WIDGET_PEOPLE.map((id) => (
                <option key={id} value={id}>
                  {TEAM_BY_ID[id].name} ({TEAM_BY_ID[id].role})
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>
              About your business <span className="muted small">({form.data.about.length}/{WIDGET_LIMITS.about})</span>
            </span>
            <textarea
              value={form.data.about}
              maxLength={WIDGET_LIMITS.about}
              rows={7}
              placeholder={"What you sell or do, prices, opening hours, delivery and returns, how to reach you, common questions and their answers.\nThey only answer from this, so the more you write, the better."}
              onChange={(e) => set({ about: e.target.value })}
              required
            />
          </label>
          <label>
            <span>
              Greeting <span className="muted small">(optional)</span>
            </span>
            <input value={form.data.greeting} maxLength={WIDGET_LIMITS.greeting} placeholder={`Hi, I'm ${TEAM_BY_ID[form.data.employee].name}. Ask me anything about ${form.data.name || "us"}.`} onChange={(e) => set({ greeting: e.target.value })} />
          </label>
          <div className="widget-colors" role="radiogroup" aria-label="Colour">
            {WIDGET_COLORS.map((c) => (
              <button key={c} type="button" role="radio" aria-checked={form.data.color === c} aria-label={c} className={form.data.color === c ? "on" : ""} style={{ background: c }} onClick={() => set({ color: c })} />
            ))}
          </div>
          <p className="muted small">Don't put anything private here: it's what the bubble tells your visitors.</p>
          <div className="result-actions">
            <button type="submit" className="btn small primary" disabled={busy || form.data.name.trim().length < 2 || form.data.about.trim().length < 40}>
              {form.id ? "Save" : "Make the bubble"}
            </button>
            <button type="button" className="btn small ghost" onClick={() => setForm(null)}>Cancel</button>
          </div>
        </form>
      ) : (
        list && list.length < WIDGET_LIMITS.perAccount && <button type="button" className="btn small primary" onClick={() => setForm({ id: null, data: { ...blank } })}>+ Add a chat bubble to your site</button>
      )}
    </div>
  );
}
