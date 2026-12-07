// Legal Desk level 2: the live privacy scan. Fetches one public web page (http or https, a real domain name,
// the normal ports, at most four redirects, each checked again, 1.5 MB and 8 seconds at most), reads what it
// loads and the cookies it sets (shared/legalplus.ts, no AI), and when the page links its own privacy policy
// on the same site, fetches that too so the policy can be compared with what the site really does. Only the
// findings go back to the browser, never the page itself.
import { LEGAL2, pageText, scanHtml, scanTarget, type ScanResult } from "../shared/legalplus";

const UA = "AgentFloor-PrivacyScan/1.0 (+https://agentfloor.works)";

export class ScanError extends Error {}

async function readCapped(res: Response, max: number): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    chunks.push(value);
    if (size >= max) {
      await reader.cancel().catch(() => {});
      break;
    }
  }
  const all = new Uint8Array(Math.min(size, max));
  let at = 0;
  for (const c of chunks) {
    const part = c.subarray(0, Math.min(c.byteLength, all.length - at));
    all.set(part, at);
    at += part.byteLength;
    if (at >= all.length) break;
  }
  return new TextDecoder("utf-8", { fatal: false, ignoreBOM: false }).decode(all);
}

/** One page, following redirects by hand so every hop is checked. */
export async function fetchPage(raw: string, deadline: number): Promise<{ url: string; finalUrl: string; status: number; html: string; setCookies: string[] }> {
  const first = scanTarget(raw);
  if (!first) throw new ScanError("That doesn't look like a public website address. Use something like yourshop.com.");
  let u = first;
  const setCookies: string[] = [];
  for (let hop = 0; hop < 5; hop++) {
    const left = deadline - Date.now();
    if (left < 500) throw new ScanError("The site took too long to answer.");
    let res: Response;
    try {
      res = await fetch(u.toString(), { redirect: "manual", headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml" }, signal: AbortSignal.timeout(left) });
    } catch {
      throw new ScanError(`Couldn't reach ${u.hostname}. Check the address, or try again in a moment.`);
    }
    const sc = (res.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie?.() ?? (res.headers.get("set-cookie") ? [res.headers.get("set-cookie")!] : []);
    setCookies.push(...sc);
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      await res.body?.cancel().catch(() => {});
      const next = loc ? scanTarget(new URL(loc, u).toString()) : null;
      if (!next) throw new ScanError("The site sent us somewhere we can't follow.");
      u = next;
      continue;
    }
    const type = res.headers.get("content-type") ?? "";
    if (!/html|xml/i.test(type)) {
      await res.body?.cancel().catch(() => {});
      throw new ScanError("That address isn't a web page.");
    }
    if (res.status >= 400) {
      await res.body?.cancel().catch(() => {});
      throw new ScanError(`The site answered with an error (${res.status}). Check the address.`);
    }
    return { url: first.toString(), finalUrl: u.toString(), status: res.status, html: await readCapped(res, LEGAL2.scanBytes), setCookies };
  }
  throw new ScanError("Too many redirects.");
}

const sameSite = (a: string, b: string) => {
  const root = (h: string) => h.replace(/^www\./, "").split(".").slice(-2).join(".");
  try {
    return root(new URL(a).hostname) === root(new URL(b).hostname);
  } catch {
    return false;
  }
};

export async function scanSite(raw: string, now = Date.now()): Promise<ScanResult> {
  const deadline = now + LEGAL2.scanTimeoutMs * 2;
  const page = await fetchPage(raw, Math.min(deadline, Date.now() + LEGAL2.scanTimeoutMs));
  const s = scanHtml({ ...page, now });
  let policyText = "";
  if (s.privacyLink && sameSite(s.privacyLink, page.finalUrl)) {
    try {
      const p = await fetchPage(s.privacyLink, Math.min(deadline, Date.now() + LEGAL2.scanTimeoutMs));
      policyText = pageText(p.html).slice(0, LEGAL2.policyChars);
    } catch {
      policyText = "";
    }
  }
  return { ...s, policyText, scannedAt: now };
}
