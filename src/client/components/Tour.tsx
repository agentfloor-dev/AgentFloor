import { useEffect, useLayoutEffect, useState } from "react";
import type { OfficeScene } from "../office/scene";
import { useStore } from "../store";
import { Avatar } from "./bits";

const STEPS = [
  {
    target: "office",
    title: "Welcome to AgentFloor!",
    text: "I'm Rosa, the receptionist. This is your team of AI employees, each with their own desk and skills. Floor 1 is the core team and App Studio. The lift goes up to Launch, Commerce, Creative and Onchain on floor 2, Agent Studio, Support Desk and Game Studio on floor 3, Finance, People and Legal on floor 4, and Podcast Studio and Events Desk on floor 5.",
  },
  {
    target: "composer",
    title: "Give Jason a task",
    text: "Jason is the manager. Describe what you need here, and he'll split the work and brief the right people. You can watch it all happen.",
  },
  {
    target: "office",
    title: "Click anyone",
    text: "Click any person in the office to see what they do, or to chat with them directly. Drag to move around, and scroll or pinch to zoom.",
  },
  {
    target: "quota",
    title: "Your free daily quota",
    text: "You get free team tasks and chat messages every day. Click me at the front desk any time to see what's left.",
  },
];

export const TOURED_KEY = "agentfloor.toured";

/** Four dim panels around the highlighted element (robust across browsers, no giant shadows). */
function Spotlight({ rect }: { rect: DOMRect }) {
  const pad = 6;
  const l = Math.max(0, rect.left - pad);
  const t = Math.max(0, rect.top - pad);
  const r = Math.min(window.innerWidth, rect.right + pad);
  const b = Math.min(window.innerHeight, rect.bottom + pad);
  return (
    <>
      <div className="tour-dim" style={{ left: 0, top: 0, right: 0, height: t }} />
      <div className="tour-dim" style={{ left: 0, top: b, right: 0, bottom: 0 }} />
      <div className="tour-dim" style={{ left: 0, top: t, width: l, height: b - t }} />
      <div className="tour-dim" style={{ left: r, top: t, right: 0, height: b - t }} />
      <div className="tour-ring" style={{ left: l, top: t, width: r - l, height: b - t }} />
    </>
  );
}

export function Tour({ scene }: { scene: OfficeScene | null }) {
  const step = useStore((s) => s.tourStep);
  const [rect, setRect] = useState<DOMRect | null>(null);

  useLayoutEffect(() => {
    if (step === null) return;
    const update = () => {
      if (step === 1 || step === 3) useStore.setState({ sheetOpen: true });
      const el = document.querySelector(`[data-tour="${STEPS[step].target}"]`);
      setRect(el ? el.getBoundingClientRect() : null);
    };
    update();
    const t = window.setTimeout(update, 320);
    window.addEventListener("resize", update);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("resize", update);
    };
  }, [step]);

  useEffect(() => {
    if (!scene) return;
    if (step === null) scene.clearStatus("rosa");
    else scene.setStatus("rosa", step === 0 ? "Welcome!" : "Showing you around", "work");
  }, [step, scene]);

  if (step === null) return null;
  const s = STEPS[step];
  const last = step === STEPS.length - 1;
  const finish = () => {
    localStorage.setItem(TOURED_KEY, "1");
    useStore.setState({ tourStep: null });
  };

  return (
    <div className="tour" role="dialog" aria-modal="true" aria-label={s.title}>
      {rect ? <Spotlight rect={rect} /> : <div className="tour-dim" style={{ inset: 0 }} />}
      <div className="card tour-card">
        <div className="profile-head">
          <Avatar id="rosa" size={44} />
          <div>
            <h3>{s.title}</h3>
            <p className="muted small">Step {step + 1} of {STEPS.length}</p>
          </div>
        </div>
        <p>{s.text}</p>
        <div className="tour-actions">
          <button type="button" className="btn ghost" onClick={finish}>Skip</button>
          <button type="button" className="btn primary" autoFocus onClick={() => (last ? finish() : useStore.setState({ tourStep: step + 1 }))}>
            {last ? "Let's go" : "Next"}
          </button>
        </div>
      </div>
    </div>
  );
}
