import { describe, expect, it } from "vitest";
import type { ContractDoc, ReviewResult } from "./legal";
import { parseReview } from "./legal";
import {
  addMonths,
  bannerVerdict,
  blanksLeft,
  compareScan,
  currentEnd,
  deviceOf,
  dueList,
  libraryRows,
  locate,
  occurrences,
  paragraphsOf,
  parseObligations,
  parseRedline,
  parseSetCookie,
  placeChanges,
  redlineParts,
  scanHtml,
  scanTarget,
  signDocSchema,
  signStage,
  signSubmitSchema,
  type ScanResult,
  type SignTrack,
} from "./legalplus";

const review = (over: Partial<ReviewResult> = {}): ReviewResult => ({ title: "Service agreement", summary: "", clauses: [{ ref: "7.2", topic: "Liability", level: "red", quote: "", means: "x", ask: "y" }], dates: [], term: null, missing: [], ...over });
const doc = (file: string, r: ReviewResult): ContractDoc => ({ file, text: "", removed: 0, review: r });

describe("dates", () => {
  it("adds months and keeps the month's last day", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2028-01-31", 1)).toBe("2028-02-29");
    expect(addMonths("2025-12-31", 12)).toBe("2026-12-31");
    expect(addMonths("2026-11-15", 3)).toBe("2027-02-15");
  });
  it("rolls an auto-renewing term past today by its own length", () => {
    expect(currentEnd({ start: "2025-01-01", end: "2025-12-31", renews: true, noticeDays: 30 }, "2026-12-07")).toEqual({ end: "2026-12-31", rolled: 1 });
    expect(currentEnd({ start: "2026-01-15", end: "2026-04-15", renews: true, noticeDays: 30 }, "2026-12-07")).toEqual({ end: "2027-01-15", rolled: 3 });
    expect(currentEnd({ start: "", end: "2026-03-01", renews: false, noticeDays: null }, "2026-12-07")).toEqual({ end: "2026-03-01", rolled: 0 });
    expect(currentEnd({ start: "", end: "2026-02-31", renews: true, noticeDays: null }, "2026-12-07").end).toBe("");
  });
  it("repeats an obligation inside the window", () => {
    expect(occurrences({ what: "Pay", who: "you", date: "2026-10-01", every: "month" }, "2026-12-01", "2027-02-28")).toEqual(["2026-12-01", "2027-01-01", "2027-02-01"]);
    expect(occurrences({ what: "Report", who: "them", date: "2026-03-31", every: "quarter" }, "2026-12-01", "2027-03-31")).toEqual(["2026-12-31", "2027-03-31"]);
    expect(occurrences({ what: "Once", who: "you", date: "2027-06-01", every: "" }, "2026-12-01", "2027-03-01")).toEqual([]);
    expect(occurrences({ what: "No anchor", who: "you", date: "", every: "month" }, "2026-12-01", "2027-03-01")).toEqual([]);
  });
  it("lists what falls due, with the notice day worked out from the rolled end", () => {
    const docs = [
      doc("msa.pdf", review({ term: { start: "2025-01-01", end: "2025-12-31", renews: true, noticeDays: 30 }, obligations: [{ what: "Send the monthly report", who: "you", date: "2026-11-05", every: "month" }] })),
      doc("nda.pdf", review({ dates: [{ what: "Return materials", date: "2027-01-20", note: "" }] })),
    ];
    const ds = dueList(docs, "2026-12-07");
    const notice = ds.find((d) => d.kind === "notice")!;
    expect(notice.date).toBe("2026-12-01");
    expect(notice.days).toBe(-6);
    expect(ds.find((d) => d.kind === "end")?.date).toBe("2026-12-31");
    expect(ds.filter((d) => d.what === "Send the monthly report").map((d) => d.date)).toEqual(["2026-12-05", "2027-01-05", "2027-02-05", "2027-03-05"]);
    expect(ds.map((d) => d.date)).toEqual([...ds.map((d) => d.date)].sort());
    const late = dueList([doc("x.pdf", review({ term: { start: "2026-01-01", end: "2026-12-31", renews: true, noticeDays: 90 } }))], "2026-12-07", 400);
    expect(late.filter((d) => d.kind === "notice").map((d) => [d.date, d.what])).toEqual([["2026-10-02", "Last day to cancel before it renews"], ["2027-10-02", "Last day to cancel before the next renewal"]].filter(([d]) => d >= "2026-11-07"));
    expect(libraryRows([doc("x.pdf", review({ term: { start: "2026-01-01", end: "2026-12-31", renews: true, noticeDays: 90 } }))], "2026-12-07")[0].notice).toBe("2027-10-02");
    const rows = libraryRows(docs, "2026-12-07");
    expect(rows[0].status).toBe("ending");
    expect(rows[1].status).toBe("open");
  });
  it("reads obligations from Naomi's review, dropping bad dates", () => {
    expect(parseObligations([{ what: "Pay", who: "THEM", date: "2026-02-30", every: "Month" }, { what: "" }, "x"])).toEqual([{ what: "Pay", who: "them", date: "", every: "month" }]);
    expect(parseObligations([{ what: "Fee", amount: 1200.456 }, { what: "Bad", amount: -5 }]).map((o) => o.amount)).toEqual([1200.46, undefined]);
    const r = parseReview(JSON.stringify({ title: "T", clauses: [{ topic: "Pay", level: "green", means: "ok" }], obligations: [{ what: "Invoice", who: "you", date: "2026-12-01", every: "month" }] }));
    expect(r?.obligations?.[0].every).toBe("month");
    const t = parseReview(JSON.stringify({ title: "T", clauses: [{ topic: "Term", level: "amber", means: "ok" }], term: { start: "2026-01-15", end: "", months: 12, renews: true, noticeDays: 60 } }));
    expect(t?.term).toEqual({ start: "2026-01-15", end: "2027-01-14", renews: true, noticeDays: 60 });
    expect(parseReview(JSON.stringify({ title: "T", clauses: [{ topic: "Term", level: "amber", means: "ok" }], term: { start: "2026-01-15", end: "2026-06-30", months: 12 } }))?.term?.end).toBe("2026-06-30");
  });
});

describe("signing", () => {
  const t = (over: Partial<SignTrack> = {}): SignTrack => ({ online: true, hidden: false, voided: false, doneAt: null, expiresAt: 0, hash: "", signers: [{ role: "Studio", name: "", openedAt: null, signedAt: null }, { role: "Client", name: "", openedAt: null, signedAt: null }], ...over });
  it("works out the stage", () => {
    expect(signStage(t()).stage).toBe("sent");
    expect(signStage(t({ signers: [{ role: "A", name: "", openedAt: 1, signedAt: null }, { role: "B", name: "", openedAt: null, signedAt: null }] })).stage).toBe("opened");
    expect(signStage(t({ signers: [{ role: "A", name: "", openedAt: 1, signedAt: 2 }, { role: "B", name: "", openedAt: null, signedAt: null }] })).label).toBe("1 of 2 signed");
    expect(signStage(t({ doneAt: 5 })).stage).toBe("done");
    expect(signStage(t({ voided: true })).stage).toBe("void");
    expect(signStage(t({ online: false, hidden: true })).label).toBe("Hidden after reports");
  });
  it("checks the contract and the signature", () => {
    const body = "1. Scope. ".repeat(30);
    expect(signDocSchema.safeParse({ title: "NDA", from: "Northlight", body, signers: [{ role: "Client" }] }).success).toBe(true);
    expect(signDocSchema.safeParse({ title: "NDA", from: "Northlight", body: "short", signers: [{ role: "Client" }] }).success).toBe(false);
    expect(signDocSchema.safeParse({ title: "NDA", from: "Northlight", body, signers: [] }).success).toBe(false);
    const ok = { key: "a".repeat(24), name: "Maya Chen", consent: true, signature: "data:image/png;base64,iVBORw0KGgoAAAA", hash: "f".repeat(64) };
    expect(signSubmitSchema.safeParse(ok).success).toBe(true);
    expect(signSubmitSchema.safeParse({ ...ok, consent: false }).success).toBe(false);
    expect(signSubmitSchema.safeParse({ ...ok, signature: "data:image/svg+xml;base64,PHN2Zz4=" }).success).toBe(false);
    expect(signSubmitSchema.safeParse({ ...ok, signature: "data:image/png;base64,R0lGODlh" }).success).toBe(false);
  });
  it("finds blanks still to fill", () => {
    expect(blanksLeft("Pay [amount] to [client name] by [amount]. [x] done")).toEqual(["[amount]", "[client name]"]);
  });
  it("names the browser", () => {
    expect(deviceOf("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605 Version/18.0 Mobile/15E148 Safari/604.1")).toBe("Safari on iPhone");
    expect(deviceOf("Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/131 Safari/537.36 Edg/131")).toBe("Edge on Windows");
  });
});

describe("redline", () => {
  const text = `SERVICE AGREEMENT

7.2 Liability. The Studio's liability under this
Agreement is unlimited and includes indirect losses.

8. Payment. The Client pays within 60 days of the invoice.`;
  it("joins lines a PDF broke and finds the words loosely", () => {
    const ps = paragraphsOf(text);
    expect(ps[1]).toBe("7.2 Liability. The Studio's liability under this Agreement is unlimited and includes indirect losses.");
    const at = locate(ps[1], "liability under this agreement is UNLIMITED")!;
    expect(ps[1].slice(at.start, at.end)).toBe("liability under this Agreement is unlimited");
    expect(locate(ps[1], "nothing like this")).toBeNull();
    const dot = locate(ps[1], "includes indirect losses.")!;
    expect(ps[1].slice(dot.start, dot.end)).toBe("includes indirect losses.");
  });
  it("places changes and keeps the rest apart", () => {
    const ps = paragraphsOf(text);
    const { placed, unplaced } = placeChanges(ps, [
      { ref: "7.2", quote: "is unlimited and includes indirect losses", replacement: "is capped at the fees paid in the last 12 months", why: "Cap it." },
      { ref: "8", quote: "within 60 days", replacement: "within 15 days", why: "Get paid sooner." },
      { ref: "9", quote: "a clause that is not there", replacement: "x", why: "" },
    ]);
    expect(placed.map((p) => p.ref)).toEqual(["7.2", "8"]);
    expect(unplaced.map((p) => p.ref)).toEqual(["9"]);
  });
  it("writes tracked changes and comments Word can read", () => {
    const out = redlineParts(text, [{ ref: "8", quote: "within 60 days", replacement: "within 15 days", why: "Get paid <sooner> & safer." }, { ref: "9", quote: "not in the text at all", replacement: "x", why: "" }], { author: "Declan (AgentFloor)", date: "2026-12-07T10:00:00.000Z", title: "Redline" });
    expect(out.placed).toBe(1);
    expect(out.document).toContain('<w:del w:id="1" w:author="Declan (AgentFloor)" w:date="2026-12-07T10:00:00Z"><w:r><w:delText xml:space="preserve">within 60 days</w:delText></w:r></w:del>');
    expect(out.document).toContain('<w:ins w:id="2"');
    expect(out.document).toContain("within 15 days");
    expect(out.document).toContain("Changes to make by hand");
    expect(out.comments).toContain("Get paid &lt;sooner&gt; &amp; safer.");
    expect(out.document).toContain('<w:commentReference w:id="0"/>');
    expect(out.document.match(/<w:p>/g)!.length).toBeGreaterThan(3);
  });
  it("reads Declan's reply", () => {
    const r = parseRedline('```json\n{"changes":[{"ref":"8","quote":"within 60 days","replacement":"within 15 days","why":"x"},{"quote":"short","replacement":"y"}],"email":{"subject":"Our changes","body":"Hi"}}\n```', 1);
    expect(r?.changes).toHaveLength(1);
    expect(r?.email.subject).toBe("Our changes");
    expect(parseRedline("nothing")).toBeNull();
  });
});

describe("privacy scan", () => {
  const html = `<html><head><title>Harbor Cafe</title>
<script async src="https://www.googletagmanager.com/gtag/js?id=G-ABC123"></script>
<script>!function(f,b,e,v,n,t,s){}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','123');</script>
<link href="https://fonts.googleapis.com/css2?family=Inter" rel="stylesheet"></head><body>
<form action="/contact"><input type="text" name="full_name"><input type="email" name="email"><textarea name="message"></textarea><input type="hidden" name="t"><button>Send</button></form>
<form class="newsletter"><input type="email" placeholder="Your email"><button>Subscribe</button></form>
<footer><a href="/privacy-policy">Privacy</a> <a href="/terms">Terms</a></footer></body></html>`;
  const s0 = scanHtml({ url: "https://harbor.cafe/", finalUrl: "https://harbor.cafe/", status: 200, html, setCookies: ["_ga=GA1.1.1; Max-Age=63072000; Path=/", "session=abc; Secure; HttpOnly; SameSite=Lax"], now: 0 });
  const s: ScanResult = { ...s0, policyText: "", scannedAt: 0 };
  it("finds trackers, cookies, forms and links", () => {
    expect(s.trackers.map((t) => t.id)).toEqual(["ga", "meta", "gfonts"]);
    expect(s.cookies.map((c) => [c.name, c.use, c.days])).toEqual([["_ga", "analytics", 730], ["session", "essential", null]]);
    expect(s.forms).toMatchObject({ count: 2, newsletter: true });
    expect(s.forms.fields.sort()).toEqual(["email", "message", "name"]);
    expect(s.privacyLink).toBe("https://harbor.cafe/privacy-policy");
    expect(s.termsLink).toBe("https://harbor.cafe/terms");
    expect(s.title).toBe("Harbor Cafe");
    expect(s.consentTool).toBe("");
  });
  it("says a banner is needed, or not", () => {
    expect(bannerVerdict(s).level).toBe("red");
    expect(bannerVerdict({ ...s, consentTool: "Cookiebot" }).level).toBe("green");
    expect(bannerVerdict({ trackers: [], cookies: [], consentTool: "", hidden: false }).level).toBe("green");
  });
  it("compares the site with its policy", () => {
    const f = compareScan(s, "We collect your name and email when you contact us. You can ask us to delete your data.");
    const t = f.map((x) => x.text).join("\n");
    expect(f[0].level).toBe("red");
    expect(t).toMatch(/Google Analytics/);
    expect(t).toMatch(/Meta Pixel/);
    expect(t).toMatch(/newsletter/);
    expect(t).toMatch(/cookie banner/);
    expect(t).not.toMatch(/visitor's email/);
    const good = compareScan({ ...s, trackers: [], cookies: [], forms: { count: 0, fields: [], newsletter: false, password: false, upload: false } }, "Our privacy policy. You can delete your data. We use cookies.");
    expect(good).toEqual([{ level: "green", text: "What the site loads and asks for matches what its policy says." }]);
  });
  it("reads Set-Cookie headers", () => {
    expect(parseSetCookie("_fbp=fb.1; Expires=Wed, 06 Jan 2027 00:00:00 GMT; Secure", Date.parse("2026-12-07T00:00:00Z"))).toMatchObject({ name: "_fbp", use: "ads", days: 30, secure: true });
  });
  it("only fetches public website addresses", () => {
    expect(scanTarget("harbor.cafe")?.toString()).toBe("https://harbor.cafe/");
    expect(scanTarget("http://www.harbor.cafe/menu#x")?.toString()).toBe("http://www.harbor.cafe/menu");
    for (const bad of ["localhost", "http://127.0.0.1", "http://[::1]/", "http://10.0.0.1", "https://printer.local", "ftp://harbor.cafe", "https://user:pw@harbor.cafe", "https://harbor.cafe:8080", "http://2130706433", "http://0x7f000001", "https://intranet", "https://api.internal"]) expect(scanTarget(bad)).toBeNull();
  });
});
