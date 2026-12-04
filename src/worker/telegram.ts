// Posts to the community Telegram group, from a bot of our own: new contest entries, the daily standup and the
// weekly Team Battle. Off unless both TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID are set (as secrets). Plain text
// only (no HTML parsing, so visitor titles can't format or link anything), and never more than a few a minute.
import type { Env } from "./env";

let sent: number[] = [];

export const telegramOn = (env: Env) => !!(env.TELEGRAM_BOT_TOKEN?.trim() && env.TELEGRAM_CHAT_ID?.trim());

/** Send one message to the group; failures are logged, never thrown. */
export async function telegramPost(env: Env, text: string): Promise<boolean> {
  if (!telegramOn(env)) return false;
  const now = Date.now();
  sent = sent.filter((t) => now - t < 60_000);
  if (sent.length >= 4) return false;
  sent.push(now);
  try {
    const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN!.trim()}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID!.trim(), text: text.slice(0, 3500), disable_web_page_preview: false }),
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) console.error("[telegram] send failed:", r.status);
    return r.ok;
  } catch (err) {
    console.error("[telegram] send failed:", (err as Error).message);
    return false;
  }
}
