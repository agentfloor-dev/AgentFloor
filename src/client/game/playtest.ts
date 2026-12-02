// Lena's playtest: the game opens in a hidden, locked sandbox (scripts only, no same origin), her checks
// call its contract for real, and the results come back by message. Nothing is invented: a game that
// doesn't answer in time fails "It loads".
import { gameHtml, type GameKit, type PlaytestCheck } from "../../shared/gamestudio";

export function runPlaytest(kit: Pick<GameKit, "design" | "levels" | "art" | "sound" | "code">, timeoutMs = 25_000): Promise<PlaytestCheck[]> {
  return new Promise((resolve) => {
    const nonce = `p${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts");
    frame.setAttribute("referrerpolicy", "no-referrer");
    frame.title = "Lena's playtest";
    // off screen, but laid out (a display:none frame may not run its timers)
    frame.style.cssText = "position:fixed;left:-10000px;top:0;width:640px;height:400px;border:0;opacity:0;pointer-events:none";
    let done = false;
    const finish = (checks: PlaytestCheck[]) => {
      if (done) return;
      done = true;
      removeEventListener("message", onMsg);
      window.clearTimeout(timer);
      frame.remove();
      resolve(checks);
    };
    const onMsg = (e: MessageEvent) => {
      const d = e.data as { playtest?: string; results?: PlaytestCheck[] } | null;
      if (!d || d.playtest !== nonce || !Array.isArray(d.results) || e.source !== frame.contentWindow) return;
      finish(d.results.slice(0, 20).map((x) => ({ name: String(x.name).slice(0, 80), pass: !!x.pass, detail: String(x.detail ?? "").slice(0, 200) })));
    };
    addEventListener("message", onMsg);
    const timer = window.setTimeout(() => finish([{ name: "It loads", pass: false, detail: `the game didn't answer within ${Math.round(timeoutMs / 1000)} seconds` }]), timeoutMs);
    frame.srcdoc = gameHtml(kit, { playtest: nonce });
    document.body.appendChild(frame);
  });
}

/** The failed checks as a change for Milo. */
export function playtestChange(checks: PlaytestCheck[]): string {
  const f = checks.filter((c) => !c.pass);
  return `Lena's playtest failed these checks. Fix the script so they pass, without changing how the game plays otherwise:\n${f.map((c) => `- ${c.name}${c.detail ? `: ${c.detail}` : ""}`).join("\n")}`.slice(0, 1500);
}
