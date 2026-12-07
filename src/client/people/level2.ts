// People Desk level 2 in the browser: applications read into CVs (names and contacts out before Julian sees
// them), the panel scorecards as a workbook, and the hiring pack ZIP with everything for one hire.
import PizZip from "pizzip";
import { icsCalendar } from "../../shared/commerce";
import { signStage } from "../../shared/legalplus";
import { candidateId, fallbackScorecard, fillPlaceholders, interviewMarkdown, jobMarkdown, jobPageHtml, onboardingMarkdown, PEOPLE_LIMITS, redactCv, reviewsMarkdown, weekEvents, type Candidate, type PeopleKit } from "../../shared/people";
import { panelSummary, type AppMeta, type PanelRec } from "../../shared/peopleplus";
import { api } from "../api";
import { documentText, readAttachment } from "../docs/attach";
import { tablesToXlsx } from "../docs/workbook";
import { signedPdf, slugOf } from "../legal/level2";
import { markdownToDocx } from "../meeting/docx";

export { slugOf };
const MIME = { pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", txt: "text/plain" } as const;

/** An application's CV, fetched for the owner and read here: the name, contacts, links and dates of birth are
 *  taken out before it becomes "Candidate C". Which application it was stays in this browser. */
export async function appToCandidate(jobId: string, token: string, a: AppMeta, index: number): Promise<Candidate> {
  const f = await api.hireJobFile(jobId, token, a.n);
  const bin = atob(f.data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  let raw: string;
  if (f.kind === "txt") raw = new TextDecoder().decode(bytes);
  else {
    const file = new File([bytes], f.name, { type: MIME[f.kind] });
    const att = await readAttachment(file);
    if (att.kind !== "doc") throw new Error(`${f.name} couldn't be read.`);
    raw = documentText(att);
  }
  // the applicant's own name and email are known here, so they go too, wherever they appear
  let known = 0;
  const out = (from: string | RegExp, tag: string) => {
    raw = raw.replace(typeof from === "string" ? new RegExp(from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g") : from, () => (known++, tag));
  };
  out(a.email, "[email]");
  const host = /^https?:\/\/([^/\s]+)/i.exec(a.link)?.[1]?.replace(/^www\./i, "");
  if (host) out(host, "[link]");
  for (const w of a.name.split(/\s+/).filter((x) => x.replace(/[^\p{L}]/gu, "").length >= 3)) out(new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "gi"), "[name]");
  const r = redactCv(raw);
  const text = r.text, removed = r.removed + known;
  if (text.length < 40) throw new Error(`Application #${a.n}'s CV has almost no text (a scanned CV can't be read yet).`);
  return { id: candidateId(index), file: `#${a.n} ${a.name}`, text, removed, app: a.n };
}
export const cvRoom = (kit: PeopleKit) => Math.max(0, PEOPLE_LIMITS.cvs - kit.candidates.length);

export async function panelXlsx(p: PanelRec): Promise<Blob | null> {
  if (!p.doc || !p.subs) return null;
  const s = panelSummary(p.doc, p.subs);
  const done = p.subs.filter((x) => x.submittedAt);
  return tablesToXlsx([
    {
      title: "Together",
      columns: ["Criterion", "Weight", "Average", "Lowest", "Highest", "Talk it over"],
      rows: [...s.rows.map((r) => [r.criterion, r.weight, r.mean, r.min, r.max, r.flag ? "Yes: scores far apart" : ""]), ["Score out of 100", null, s.total, null, null, `${s.verdicts.yes} hire · ${s.verdicts.unsure} not sure · ${s.verdicts.no} don't hire`]],
    },
    {
      title: "Each interviewer",
      columns: ["Interviewer", "Sent", ...p.doc.criteria.map((c) => c.criterion), "Call", "Notes"],
      rows: done.map((x) => [x.name, x.submittedAt ? new Date(x.submittedAt * 1000).toISOString().slice(0, 16).replace("T", " ") : "", ...p.doc!.criteria.map((_, i) => x.scores?.[i] ?? null), x.verdict === "yes" ? "Hire" : x.verdict === "no" ? "Don't hire" : "Not sure", x.notes.filter(Boolean).join(" / ")]),
    },
  ]);
}

/** Everything for one hire in one ZIP. Signed offers and panel scores are fetched fresh where they still exist. */
export async function hiringPackZip(kit: PeopleKit): Promise<{ blob: Blob; files: string[] }> {
  const zip = new PizZip();
  const files: string[] = [];
  const add = async (path: string, data: Blob | string) => {
    zip.file(path, typeof data === "string" ? data : new Uint8Array(await data.arrayBuffer()));
    files.push(path);
  };
  const role = slugOf(kit.job?.title || kit.role || "role");
  if (kit.job) {
    await add(`1-job/${role}-job-page.html`, jobPageHtml(kit.job, kit.business));
    await add(`1-job/${role}-job-post.md`, jobMarkdown(kit.job));
    if (kit.jobPage) await add("1-job/live-job-page.txt", `${kit.jobPage.url}\nPublished ${new Date(kit.jobPage.publishedAt).toISOString().slice(0, 10)}. Applications are deleted when the page closes.`);
  }
  const card = kit.interview?.scorecard.length ? kit.interview.scorecard : fallbackScorecard(kit.job);
  if (kit.candidates.length) {
    await add(
      `2-candidates/${role}-ranking.xlsx`,
      await tablesToXlsx([
        {
          title: "Candidates",
          columns: ["Rank", "Candidate", "File", "Score /100", ...card.map((c) => `${c.criterion} (×${c.weight})`), "Summary", "Strengths", "Gaps", "Ask them"],
          rows: kit.candidates.map((c, i) => [i + 1, c.id, c.file, c.total ?? null, ...card.map((k) => c.scores?.[k.criterion] ?? null), c.summary ?? "", (c.strengths ?? []).join("; "), (c.gaps ?? []).join("; "), (c.ask ?? []).join(" / ")]),
        },
      ]),
    );
  }
  if (kit.interview) await add(`3-interviews/${role}-interview-kit.docx`, markdownToDocx(`# Interview kit: ${kit.job?.title || kit.role}\n\n${interviewMarkdown(kit.interview)}`));
  for (const p of kit.panels ?? []) {
    try {
      const st = await api.hirePanelStatus(p.id, p.token);
      const x = await panelXlsx(st.doc && st.subs ? { ...p, doc: st.doc, subs: st.subs } : p);
      if (x) await add(`3-interviews/panel-${slugOf(p.candidate)}${p.stage ? `-${slugOf(p.stage)}` : ""}.xlsx`, x);
    } catch {
      /* expired: the rest still goes */
    }
  }
  let signed = 0;
  for (const s of kit.offerSigns ?? []) {
    if (signStage(s.track).stage !== "done") continue;
    try {
      const { copy } = await api.esignCopy(s.id, s.token);
      const pdf = await signedPdf(copy, s.id);
      await add(`4-offer/signed-offer${signed ? `-${signed + 1}` : ""}.pdf`, pdf);
      signed++;
    } catch {
      /* expired or deleted */
    }
  }
  if (kit.offer) {
    const body = fillPlaceholders(kit.offer.body, kit.offerVals ?? {});
    await add("4-offer/offer-letter.docx", markdownToDocx(`# ${fillPlaceholders(kit.offer.subject, kit.offerVals ?? {}) || "Offer letter"}\n\n${body}`));
  }
  if (kit.onboarding) {
    await add("5-onboarding/onboarding-plan.docx", markdownToDocx(`# Onboarding: ${kit.job?.title || kit.role}\n\n${onboardingMarkdown(kit.onboarding)}`));
    const w = kit.welcome?.[0];
    const start = w?.doc?.start;
    if (start) await add("5-onboarding/first-week.ics", icsCalendar(weekEvents(kit.onboarding, start, kit.job?.title || kit.role)));
    if (w) await add("5-onboarding/welcome-page.txt", `${w.name}'s welcome page (private: share it only with them)\n${w.url}`);
  }
  if (kit.handbook) await add("6-handbook/team-handbook.docx", markdownToDocx(`# Team handbook\n\n${kit.handbook.replace(/^## Team handbook\s*/i, "")}`));
  if (kit.reviews) await add("6-handbook/review-kit.docx", markdownToDocx(`# Review kit\n\n${reviewsMarkdown(kit.reviews)}`));
  const today = new Date().toISOString().slice(0, 10);
  zip.file(
    "README.txt",
    [
      `Hiring pack: ${kit.job?.title || kit.role} at ${kit.business}`,
      `Made with People Desk at AgentFloor on ${today}.`,
      "",
      "What's inside:",
      ...files.map((f) => `- ${f}`),
      "",
      "The ranking was screened with names and contacts taken out; the score out of 100 is worked out from the scorecard's weights. Use it to choose who to call, not to decide.",
      "Panel workbooks show each interviewer's scores, the average on each criterion, and where the scores were far apart.",
      "A signed offer ends with the signatures and a certificate of signing.",
      "",
      "General information, not legal advice. Have offer letters and policies checked against local employment law.",
    ].join("\n"),
  );
  return { blob: zip.generate({ type: "blob", mimeType: "application/zip" }) as Blob, files: ["README.txt", ...files] };
}
