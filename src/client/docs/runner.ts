// Office-document jobs, animated in the office: Jason briefs the right person, they work, they report back.
import { importContext } from "../../shared/helpdesk";
import { SUPPORT_LIMITS, SUPPORT_SECTIONS, articlesMarkdown, inboxMarkdown, parseArticles, parseInbox, type SupportKit } from "../../shared/supportdesk";
import { FINANCE_LIMITS, FINANCE_SECTIONS, booksMarkdown, budgetVsActual, buildBooks, defaultBudget, factsMarkdown, forecast, invoicesMarkdown, moneyShort, parseBooks, parseInvoices, parseTax, readTransactions, taxMarkdown, unsorted, withCategories, type Books, type FinanceKit, type Forecast, type ReadResult } from "../../shared/finance";
import type { EventsScreenState, FinanceScreenState, LegalScreenState, PeopleScreenState, PodcastScreenState } from "../office/upstairs";
import { level2 as dataLevel2, level2Facts, monthFacts, monthMarkdown, parseMonthNotes } from "../../shared/datadesk2";
import { closeFacts, closeMarkdown, matchReceipts, monthClose, transfersOf } from "../../shared/financeplus";
import { monthLabel, monthlyMarkdown } from "../../shared/monthly";
import { answerText, chartData, checkNumbers, fmt as fmtData, cleanQuery, columnsForTeam, compareLast, DATADESK_LIMITS, defaultCharts, factsForTeam, kitMarkdown as dataKitMarkdown, parseReading, parseWeekly, readTable, runQuery, type Ask as DataAsk, type Chart as DataChart, type ChartKind, type DataKit, type Unit as DataUnit } from "../../shared/datadesk";
import { budgetTotals, daysTo, eventMarkdown, parseComms, parsePlan as parseEventPlan, whenText, type EventKit, type EventPlan } from "../../shared/events";
import { PODCAST_LIMITS, clock, linkIn, parsePlan, parseQuestions, podcastMarkdown, type PodcastKit, type PodcastPlan, type SeasonItem } from "../../shared/podcast";
import { showsUi, useShows } from "../podcast/shows";
import { boothUi, useBooth } from "../podcast/booth";
import { LEGAL_LIMITS, LEGAL_SECTIONS, brandMarkdown, checkQuotes, contractMarkdown, keyDates, letterMarkdown, levelCounts, parseBrand, parseContract, parseLetter, parseReview, parseTerms, redactContract, reviewMarkdown, sortClauses, termsMarkdown, type ContractDoc, type LegalKit } from "../../shared/legal";
import { PEOPLE_LIMITS, PEOPLE_SECTIONS, fallbackScorecard, interviewMarkdown, jobMarkdown, offerMarkdown, onboardingMarkdown, parseInterview, parseJob, parseOffer, parseOnboarding, parseReviews, parseScreen, rankCandidates, reviewsMarkdown, weightedScore, type Candidate, type PeopleKit } from "../../shared/people";
import { BOARD, boardMarkdown, jsonOf as trustJson, parseAdvisor, parseBoardVerdict, parseProspects, prospectsMarkdown, type AdvisorView } from "../../shared/trust";
import { costMeter } from "../trust/cost";
import { memory } from "../trust/memory";
import { currentProfileBlock } from "../profile/profile";
import { langCode, type DeckSpec } from "../../shared/docs";
import { AGENT_IDS, FINANCE_IDS, PEOPLE_IDS, LEGAL_IDS, PODCAST_IDS, EVENTS_IDS, DATA_IDS, GAME_IDS, SUPPORT_IDS, COMMERCE_IDS, CREATIVE_IDS, LAUNCH_IDS, ONCHAIN_IDS, STUDIO_IDS, TEAM_BY_ID, type EmployeeId } from "../../shared/team";
import { ONCHAIN_SECTIONS, type OnchainStartRes } from "../../shared/onchain";
import { GAME_LIMITS, GAME_SECTIONS, PLAYTEST_NAMES, gameMarkdown, parseGameArt, parseGameCode, parseGameDesign, parseGameLevels, parseGameSound, runScore as gameScore, sequelTitle, withHero, type GameKit } from "../../shared/gamestudio";
import { runPlaytest } from "../game/playtest";
import { passages, pickSources, versusScore, type AgentVersus } from "../../shared/agentplus";
import { AGENT_LIMITS, AGENT_SECTIONS, agentMarkdown, parseDesign, parsePrompt, parseTests, parseTools, runScore, type AgentKit, type AgentTestCase, type AgentTestResult } from "../../shared/agentstudio";
import { COMMERCE_REVIEW_BATCH, COMMERCE_REVIEW_MAX, COMMERCE_SECTIONS, listingProducts, productFacts, weekCompare, type CommerceLanguage, type CommerceRole, type ProductRow, type ReviewItem } from "../../shared/commerce";
import { CREATIVE_SECTIONS, framesBrief, imageBrief, tables as creativeTables, type CreativeRole } from "../../shared/creative";
import { brandOf, firstTable, LAUNCH_SECTIONS, postsOf, type LaunchRole } from "../../shared/launch";
import type { WeekRow } from "../../shared/launchday";
import { FLOW, type FlowKey } from "../../shared/storefront";
import { api, ApiFailure } from "../api";
import { hit } from "../hits";
import { markdownToDocx } from "../meeting/docx";
import type { OfficeScene } from "../office/scene";
import { nextSpeakers, voiceMeetUi } from "../voicemeet";
import { actions, titleOf, useStore, type CommerceSection, type CreativeSection, type LaunchSection, type OnchainSection, type Result } from "../store";
import { documentText, type Attachment, type Cell } from "./attach";
import { ALL_SHEETS, executePlan, profileTable, resultsText, buildTable, stackSheets } from "./sheet";
import { applyTranslations, batches, extractUnits, fileKind, translatedName } from "./translate";
import { buildWorkbook } from "./workbook";
import { IMAGE_STYLES, withStyle, type GeneratedImage, type ImageQuality, type ImageSize, type ImageStyle } from "../../shared/images";
import { imagesLeft, paint } from "../images/pablo";
import { board } from "../board/board";
import { award } from "../progress/progress";
import type { XpEvent } from "../progress/xp";
import { cleanSiteHtml, SITE_LIMITS } from "../../shared/site";
import { APP_LIMITS, mergeFiles, type AppArch, type AppDesign, type AppFile, type AppQa, type AppReview, type AppRole, type AppSecurity, type AppSpec } from "../../shared/app";
import { briefs, keepsDemoStore, needsFix, specMarkdown, type AppBuild, type Draft } from "../studio/studio";
import { BRING_LIMITS, bringMarkdown, changeSummary, pickCode, type AppVersion } from "../../shared/appkit";
import type { QuotaInfo } from "../../shared/api";
import type { FloorId } from "../../shared/grid";
import { FOLDER_LEAD, type FolderMode } from "../../shared/folder";
import { collect } from "../files/collect";
import { baseName, displayPath, isLocal, join, write } from "../files/fs";

const JASON: EmployeeId = "jason";
const name = (id: EmployeeId) => TEAM_BY_ID[id].name;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

class JobCancelled extends Error {}

interface Job {
  card: string;
  xp: XpEvent;
  langs?: string[];
  done: boolean;
}

/** The visitor's business profile in front of any other reference material. */
/** A task's first line as a title: up to about 60 characters, cut at a word. */
/** What Finance Desk's screen shows for a kit: money in and out for the last full month, and the runway or net. */
function financeScreen(b: Books, f: Forecast | null): FinanceScreenState {
  const m = b.months.length > 1 ? b.months[b.months.length - 2] : b.months[0];
  const series = f ? [b.endBalance ?? 0, ...f.weeks.map((w) => w.balance)] : b.months.map((x) => x.net);
  return {
    title: m ? m.month : "YOUR BOOKS",
    kpis: [
      { k: "IN", v: moneyShort(m?.income ?? 0, b.currency), good: true },
      { k: "OUT", v: moneyShort(m?.expenses ?? 0, b.currency) },
      f?.runway != null ? { k: "RUNWAY", v: `${f.runway} mo`, good: f.runway >= 6 } : { k: "NET", v: moneyShort(m?.net ?? 0, b.currency), good: (m?.net ?? 0) >= 0 },
    ],
    series,
  };
}

/** What People Desk's pipeline screen shows for a kit: the role, and how far the hire has got. */
function peopleScreen(kit: PeopleKit, active: number): PeopleScreenState {
  const scored = kit.candidates.filter((c) => c.total != null);
  const strong = scored.filter((c) => (c.total ?? 0) >= 60).length;
  return {
    role: (kit.job?.title || kit.role || "YOUR ROLE").toUpperCase(),
    stages: [
      { k: "POSTED", n: kit.job ? 1 : 0 },
      { k: "SCREENED", n: scored.length },
      { k: "SHORTLIST", n: strong },
      { k: "OFFER", n: kit.offer ? 1 : 0 },
    ],
    active,
  };
}

const MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
/** What Legal Desk's screen shows: Naomi's clauses for the latest contract she read (red first, the next date that
 *  matters), or, while a kit is being made, its five parts. */
function legalScreen(kit: LegalKit, active: number): LegalScreenState {
  const d = [...kit.docs].reverse().find((x) => x.review);
  if (d?.review) {
    const today = new Date().toISOString().slice(0, 10);
    const next = keyDates([d]).find((x) => x.date && x.date >= today);
    const day = next ? `${Number(next.date.slice(8, 10))} ${MON[Number(next.date.slice(5, 7)) - 1]}` : "";
    return {
      title: (d.review.title || "CONTRACT").toUpperCase(),
      clauses: sortClauses(d.review.clauses).map((c) => ({ k: (c.topic || c.ref || "CLAUSE").toUpperCase(), level: c.level })),
      active,
      date: next ? `${next.computed ? (d.review.term?.renews ? "CANCEL BY" : "NOTICE BY") : "ON"} ${day}` : undefined,
    };
  }
  return {
    title: (kit.contract?.title || kit.need || "YOUR DEAL").toUpperCase(),
    clauses: LEGAL_SECTIONS.map((s) => ({ k: s.title.toUpperCase(), level: kit.sections.some((x) => x.role === s.role) ? "green" : "amber" })),
    active,
  };
}

function shortTitle(task: string): string {
  const line = task.split("\n")[0].trim();
  if (line.length <= 60) return line;
  const cut = line.slice(0, 60);
  return `${cut.slice(0, cut.lastIndexOf(" ") > 30 ? cut.lastIndexOf(" ") : 60).replace(/[,;:.\s]+$/, "")}…`;
}

function withProfile(context: string | undefined, max: number): string | undefined {
  return [currentProfileBlock(), context].filter(Boolean).join("\n\n").slice(0, max) || undefined;
}

/** The whole video kit as one document. */
function creativeKitMarkdown(idea: string, sections: CreativeSection[], painted: boolean, note = ""): string {
  return `# Video kit: ${idea}\n\n*Made by Creative Studio on floor 2: Dante (concept), Hazel (script and Shorts), Soren (storyboard), Valentina (thumbnail${painted ? ", painted by Pablo" : ""}) and Kwame (audio). AI-generated: check names, facts and claims before you publish.*${note ? `\n\n> ${note}` : ""}\n\n${sections.map((x) => x.markdown).join("\n\n")}`;
}

/** The whole store kit as one document (the appendix of figures from the visitor's sheet stays at the end). */
function commerceKitMarkdown(shop: string, sections: CommerceSection[], sheetNote: string, appendix: string, note = ""): string {
  return `# Store kit: ${shop}\n\n*Made by Commerce Desk on floor 2: Owen (plan), Margot (listings), Arjun (prices), Elif (replies), Sven (stock) and Beatriz (reviews).${sheetNote} AI-generated: check prices, policies and any claims before you publish.*${note ? `\n\n> ${note}` : ""}\n\n${sections.map((x) => x.markdown).join("\n\n")}${appendix}`;
}

/** The whole launch kit as one document. */
function launchKitMarkdown(product: string, sections: LaunchSection[], note = ""): string {
  return `# Launch kit: ${product}\n\n*Made by Launch Studio on floor 2: Marcus (plan), Sienna (brand), Hugo (SEO), Freya (social), Rafael (ads), Oscar (email), Camille (PR) and Jonas (metrics). AI-generated: check names, dates and any claims before you publish.*${note ? `\n\n> ${note}` : ""}\n\n${sections.map((x) => x.markdown).join("\n\n")}`;
}

/** Who follows when a launch-kit section changes. */
const LAUNCH_FOLLOW: Record<LaunchRole, LaunchRole[]> = {
  plan: ["social", "ads", "email", "metrics"],
  brand: ["social", "ads", "email"],
  seo: [],
  social: [],
  ads: [],
  email: [],
  pr: [],
  metrics: [],
};

/** Who follows when a store-kit section changes: their sections depend on it. */
const COMMERCE_FOLLOW: Record<CommerceRole, CommerceRole[]> = {
  plan: ["listing", "pricing", "support", "stock"],
  listing: ["support"],
  pricing: ["plan", "support"],
  support: [],
  stock: ["support"],
  reviews: [],
};

export class DocRunner {
  private involved = new Set<EmployeeId>();
  /** The board card and XP event for the job in progress. */
  private job: Job | null = null;

  constructor(private scene: OfficeScene) {}

  // ------------------------------------------------------------------------------------------
  // Shared choreography

  private async begin(
    label: string,
    xp: XpEvent = "doc",
    card = label,
    langs?: string[],
    starter: (visitorId: string, task: string) => Promise<{ token: string; quota: QuotaInfo }> = (visitorId, task) => api.startTask({ visitorId, task }),
  ): Promise<string | null> {
    const s = useStore.getState();
    if (s.running || s.meeting) {
      actions.toast("The team is busy. Try again in a moment.");
      return null;
    }
    useStore.setState({ running: true, tab: "activity" });
    costMeter.reset();
    actions.log(`You gave Jason a job: ${label}`);
    try {
      const start = await starter(s.visitorId, label.slice(0, 4000).padEnd(3, "."));
      hit("task");
      actions.setQuota(start.quota);
      this.claim(JASON);
      this.job = { card: board.add(card, "doc", { who: JASON }), xp, langs, done: false };
      this.scene.setStatus(JASON, "Reading the brief…", "work");
      void this.scene.goHome(JASON);
      return start.token;
    } catch (err) {
      useStore.setState({ running: false });
      if (err instanceof ApiFailure) {
        actions.setQuota(err.quota);
        actions.toast(err.message);
        if (err.code === "quota") this.scene.setStatus("rosa", xp === "site" ? "That's today's free website!" : xp === "app" ? "That's today's App Studio build!" : "That's today's free tasks!", "wait", 6000);
      }
      return null;
    }
  }

  private claim(id: EmployeeId) {
    this.involved.add(id);
    this.scene.setBusy(id, true);
  }

  private async brief(id: EmployeeId, note: string) {
    this.claim(id);
    if (this.job) board.update(this.job.card, { who: id, col: "doing" });
    if (!this.scene.isAtHome(id)) void this.scene.goHome(id);
    this.scene.setStatus(JASON, `Heading to ${name(id)}'s desk`, "walk");
    this.scene.setStatus(id, "Waiting for Jason", "wait");
    await this.scene.walkTo(JASON, { kind: "visit", id });
    this.scene.setStatus(JASON, "Giving instructions", "work");
    actions.log(`Jason briefed ${name(id)}: ${note}`, id);
    await sleep(1100);
    this.scene.setStatus(JASON, "Waiting for results", "wait");
    void this.scene.goHome(JASON);
    if (!this.scene.isAtHome(id)) await this.scene.goHome(id);
  }

  private work(id: EmployeeId, status: string) {
    costMeter.for(id);
    this.scene.setStatus(id, status, "work");
    this.scene.setWorking(id, true);
  }

  private async handOff(from: EmployeeId, to: EmployeeId, note: string) {
    this.scene.setWorking(from, false);
    this.claim(to);
    this.scene.setStatus(from, `Handing over to ${name(to)}`, "walk");
    await this.scene.walkTo(from, { kind: "visit", id: to });
    this.scene.setStatus(from, note, "work");
    actions.log(`${name(from)} handed the work to ${name(to)}.`, from);
    await sleep(1200);
    this.scene.setStatus(from, "Back to desk", "walk");
    void this.scene.goHome(from);
  }

  private async report(id: EmployeeId) {
    this.scene.setWorking(id, false);
    this.scene.setStatus(id, "Reporting results", "walk");
    await this.scene.walkTo(id, { kind: "visit", id: JASON });
    this.scene.setStatus(id, "Reporting results", "work");
    actions.log(`${name(id)} reported back to Jason.`, id);
    await sleep(1200);
    this.scene.setStatus(id, "Back to desk", "walk");
    void this.scene.goHome(id);
  }

  /** The job's card moves to Done (linked to its result) and the visitor earns XP. */
  private complete(resultId: string, who: EmployeeId[]) {
    if (!this.job || this.job.done) return;
    board.linkResult([this.job.card], resultId);
    this.job.done = true;
    award(this.job.xp, { employees: who, languages: this.job.langs });
  }

  private finish(result: Omit<Result, "id" | "createdAt">, who: EmployeeId[]) {
    const res = actions.addResult(result);
    for (const id of new Set([JASON, ...who])) memory.add(id, `Worked on “${res.title}”`, "task");
    this.complete(res.id, [JASON, ...who]);
    this.scene.setStatus(JASON, "Done! Result is ready", "work", 4000);
    this.scene.cheer([JASON, ...who]);
    actions.log("Jason delivered the result.", JASON);
  }

  private end() {
    useStore.setState({ running: false });
    if (this.job && !this.job.done) board.remove(this.job.card);
    this.job = null;
    const ids = [...this.involved];
    this.involved.clear();
    window.setTimeout(() => {
      for (const id of ids) {
        this.scene.setWorking(id, false);
        if (id !== JASON) this.scene.clearStatus(id);
        this.scene.setBusy(id, false);
      }
    }, 3500);
    api.quota(useStore.getState().visitorId).then(actions.setQuota).catch(() => {});
  }

  private fail(err: unknown) {
    if (err instanceof JobCancelled) return;
    const msg = err instanceof ApiFailure ? err.message : "Something went wrong with that file. Please try again.";
    console.error(err);
    actions.toast(msg);
    actions.log(`Problem: ${msg}`);
    this.scene.setStatus(JASON, "Something went wrong", "wait", 4000);
  }

  // ------------------------------------------------------------------------------------------
  // Sofia: analyse a spreadsheet

  async analyze(att: Extract<Attachment, { kind: "sheet" }>, sheetIndex: number, question: string) {
    let sheet = att.sheets[sheetIndex] ?? att.sheets[0];
    if (sheetIndex === ALL_SHEETS) {
      const stacked = stackSheets(att.sheets);
      if (!stacked.ok) return actions.toast(stacked.reason);
      sheet = { name: `All sheets (${stacked.used.join(", ")})`, rows: stacked.rows };
    }
    const token = await this.begin(`analyse ${att.name}: ${question}`, "data", `Analyse ${att.name}: ${question}`);
    if (!token) return;
    try {
      await this.brief("sofia", `analyse ${att.name}`);
      this.work("sofia", "Reading the file…");
      const table = buildTable(sheet.rows);
      if (!table.rows.length) throw new ApiFailure("invalid", "That sheet has no data rows.");
      const profile = profileTable(table, att.name, sheet.name);
      const profileText = JSON.stringify(profile).slice(0, 19000);
      await sleep(600);
      this.work("sofia", "Planning the analysis…");
      const { plan, mode } = await api.sheetPlan({ token, question, profile: profileText });
      actions.noteMode(mode as Result["mode"]);
      const usePlan = plan ?? {
        queries: [{ title: "Row count", ops: [{ op: "groupBy" as const, by: [], metrics: [{ fn: "count" as const, as: "Rows" }] }] }],
        charts: [],
      };
      this.work("sofia", "Crunching numbers…");
      const results = executePlan(table, usePlan);
      await sleep(700);
      this.work("sofia", "Writing up the findings…");
      const report = await api.sheetReport({ token, question, profile: profileText, results: resultsText(results) });
      await this.report("sofia");
      this.finish(
        {
          title: titleOf(report.markdown, `Analysis of ${att.name}`),
          markdown: report.markdown,
          task: question,
          mode: report.mode,
          extra: { kind: "analysis", file: att.name, table, profile, plan: usePlan, results, token },
        },
        ["sofia"],
      );
      useStore.setState((s) => ({ lastWork: { ...s.lastWork, sofia: report.markdown } }));
    } catch (err) {
      this.fail(err);
    } finally {
      this.end();
    }
  }

  /** Follow-up question on an existing analysis (same data, new plan). */
  async followUp(resultId: string, question: string) {
    const r = useStore.getState().results.find((x) => x.id === resultId);
    if (!r || r.extra?.kind !== "analysis") return;
    const ex = r.extra;
    if (useStore.getState().running) return actions.toast("The team is busy. Try again in a moment.");
    useStore.setState({ running: true });
    this.claim("sofia");
    this.work("sofia", "Looking into your question…");
    try {
      const profileText = JSON.stringify(ex.profile).slice(0, 19000);
      let token = ex.token;
      let planRes;
      try {
        planRes = await api.sheetPlan({ token, question, profile: profileText });
      } catch (err) {
        if (!(err instanceof ApiFailure) || err.code !== "token") throw err;
        // the original task session expired: start a new one (uses a task)
        const start = await api.startTask({ visitorId: useStore.getState().visitorId, task: question });
        hit("task");
        actions.setQuota(start.quota);
        token = start.token;
        planRes = await api.sheetPlan({ token, question, profile: profileText });
      }
      const plan = planRes.plan ?? ex.plan;
      const results = executePlan(ex.table, plan);
      this.work("sofia", "Crunching numbers…");
      const report = await api.sheetReport({ token, question, profile: profileText, results: resultsText(results) });
      actions.addResult({
        title: titleOf(report.markdown, question),
        markdown: report.markdown,
        task: question,
        mode: report.mode,
        extra: { ...ex, plan, results, token },
      });
      actions.log(`Sofia answered: “${question}”`, "sofia");
    } catch (err) {
      this.fail(err);
    } finally {
      useStore.setState({ running: false });
      this.scene.setWorking("sofia", false);
      this.scene.clearStatus("sofia");
      this.scene.setBusy("sofia", false);
      this.involved.delete("sofia");
    }
  }

  // ------------------------------------------------------------------------------------------
  // Sofia: build a new spreadsheet

  async workbook(task: string, context?: string) {
    const token = await this.begin(task, "data", `Spreadsheet: ${task}`);
    if (!token) return;
    try {
      await this.brief("sofia", "build a spreadsheet");
      this.work("sofia", "Building the spreadsheet…");
      const { spec, mode } = await api.workbook({ token, task, context: withProfile(context, 12000) });
      const { blob, issues } = await buildWorkbook(spec);
      await this.report("sofia");
      const summary = spec.sheets.map((s) => `- **${s.name}**: ${s.rows.length} rows, ${s.columns.length} columns`).join("\n");
      this.finish(
        {
          title: spec.title,
          markdown: `# ${spec.title}\n\n${summary}\n\n${spec.notes ? `**Notes from Sofia:** ${spec.notes}\n\n` : ""}*Built by Sofia. Calculated cells use live Excel formulas.*`,
          task,
          mode,
          extra: { kind: "workbook", spec, blob, issues },
        },
        ["sofia"],
      );
    } catch (err) {
      this.fail(err);
    } finally {
      this.end();
    }
  }

  // ------------------------------------------------------------------------------------------
  // Leo (content) → Kenji (design): slide decks

  async deck(task: string, context?: string) {
    const token = await this.begin(task, "doc", `Slides: ${task}`);
    if (!token) return;
    try {
      await this.brief("leo", "write the slides");
      this.work("leo", "Writing slides…");
      const outline = await api.deckOutline({ token, task, context: withProfile(context, 20000) });
      await this.handOff("leo", "kenji", "Here's the content for the deck");
      this.work("kenji", "Designing slides…");
      const { deck, mode } = await api.deckDesign({ token, task, outline: outline.markdown });
      await this.report("kenji");
      this.finish(
        {
          title: deck.title,
          markdown: deckMarkdown(deck),
          task,
          mode,
          extra: { kind: "deck", spec: deck },
        },
        ["leo", "kenji"],
      );
    } catch (err) {
      this.fail(err);
    } finally {
      this.end();
    }
  }

  // ------------------------------------------------------------------------------------------
  // Ravi: websites. Jason, Kenji and Leo plan → Pablo paints a hero (if credits are left) →
  // Ravi builds one HTML file → Omar checks it. Uses the daily website quota, not a team task.

  async site(task: string, context?: string) {
    const remixOf = useStore.getState().remixOf ?? undefined;
    useStore.setState({ remixOf: null });
    const token = await this.begin(task, "site", `Website: ${task}`, undefined, (visitorId, t) => api.siteStart({ visitorId, task: t }));
    if (!token) return;
    let timer = 0;
    try {
      await this.brief("kenji", "plan the website with Leo");
      this.work("kenji", "Planning the layout…");
      this.claim("leo");
      this.scene.setStatus("leo", "Joining Kenji", "walk");
      void this.scene.walkTo("leo", { kind: "visit", id: "kenji" }).then((ok) => ok && this.scene.setStatus("leo", "Writing the page copy", "work"));
      const { plan, mode: planMode } = await api.sitePlan({ token, task, context: withProfile(context, 8000) });
      actions.noteMode(planMode);
      this.scene.setStatus("leo", "Back to desk", "walk");
      void this.scene.goHome("leo");
      if (plan.refused) {
        this.scene.setWorking("kenji", false);
        this.scene.setStatus("kenji", "We can't build that one", "wait", 5000);
        const why = plan.reason || "The team can't build that kind of page.";
        actions.log(`Kenji: ${why}`, "kenji");
        actions.toast(why);
        return;
      }
      actions.log(`Kenji and Leo planned “${plan.title}”: ${plan.sections.length} sections.`, "kenji");

      let hero: GeneratedImage | undefined;
      if (plan.imagePrompt && imagesLeft() !== 0) {
        await this.handOff("kenji", "pablo", "Here's the hero image idea");
        this.work("pablo", "Painting the hero image…");
        const out = await paint(`${plan.imagePrompt}. Wide website hero image, no text, no logos.`, "landscape", "fast");
        this.scene.setWorking("pablo", false);
        if (out.ok) {
          hero = out.image;
          award("image");
          actions.log("Pablo painted the hero image.", "pablo");
        } else actions.log(`Pablo: ${out.message} Ravi will design without a photo.`, "pablo");
        await this.handOff("pablo", "ravi", hero ? "Hero image is ready" : "No photo this time");
      } else {
        await this.handOff("kenji", "ravi", "Here's the plan and the copy");
      }

      const steps = ["Building the site…", "Writing the HTML…", "Styling for mobile…", "Adding the details…", "Polishing…"];
      let i = 0;
      this.work("ravi", steps[0]);
      timer = window.setInterval(() => this.work("ravi", steps[Math.min(steps.length - 1, ++i)]), 6000);
      const built = await api.siteBuild({ token, task, plan: JSON.stringify(plan), hasImage: !!hero });
      window.clearInterval(timer);

      await this.handOff("ravi", "omar", "Can you test it?");
      this.work("omar", "Testing on mobile…");
      const checked = cleanSiteHtml(built.html);
      await sleep(900);
      this.work("omar", checked.fixes.length ? `Fixed ${checked.fixes.length} thing${checked.fixes.length > 1 ? "s" : ""}` : "All good!");
      await sleep(900);
      await this.report("omar");

      const who = ["kenji", "leo", ...(hero ? (["pablo"] as const) : []), "ravi", "omar"] as EmployeeId[];
      const credit = `*Planned by Jason, Kenji (design) and Leo (copy)${hero ? ", hero image by Pablo" : ""}, built by Ravi, tested by Omar.*`;
      this.finish(
        {
          title: plan.title,
          markdown: `# ${plan.title}

${plan.summary}

**Sections:** ${plan.sections.map((x) => x.heading || x.type).join(" · ")}

**Style:** ${plan.style}

Preview it below, ask Ravi for up to ${SITE_LIMITS.revisions} changes, and download the files to put it online anywhere.

${credit}`,
          task,
          mode: built.mode,
          extra: { kind: "site", html: checked.html, hero, plan, token, revisions: 0, fixes: checked.fixes, remixOf },
        },
        who,
      );
    } catch (err) {
      this.fail(err);
    } finally {
      window.clearInterval(timer);
      this.end();
    }
  }

  // ------------------------------------------------------------------------------------------
  // App Studio: ten engineers build an app. Jason briefs Clara, the work moves desk to desk
  // (spec → architecture → design → frontend → backend → database → QA → security → DevOps →
  // Ada's review, and one fix round when she asks for it). Uses the daily App Studio quota.

  async app(task: string, context?: string) {
    const remixOf = useStore.getState().remixOf ?? undefined;
    useStore.setState({ remixOf: null });
    const token = await this.begin(task, "app", `App: ${task}`, undefined, (visitorId, t) => api.appStart({ visitorId, task: t }));
    if (!token) return;
    const d: Draft = {};
    const ctx = withProfile(context, 8000);
    let step = 0;
    let timer = 0;
    /** the result's AI mode: the weakest of all steps (demo > fallback > normal) */
    let mode: Result["mode"] = "normal";
    const studio = (who: EmployeeId, label: string) => {
      step = STUDIO_IDS.indexOf(who) + 1;
      this.scene.setStudio({ step, who, label });
      if (this.job) board.update(this.job.card, { who, col: "doing" });
    };
    /** a step whose reply couldn't be read is tried once more (it uses one more step of the session) */
    const retryOnce = async <T,>(who: EmployeeId, call: () => Promise<T>): Promise<T> => {
      try {
        return await call();
      } catch (err) {
        if (!(err instanceof ApiFailure) || err.code !== "upstream") throw err;
        actions.log(`${name(who)} is giving it another go.`, who);
        this.scene.setStatus(who, "Trying that again…", "work");
        return call();
      }
    };
    /** one step: status line on the screen, rotating desk statuses while the model works */
    const run = async <T,>(who: EmployeeId, role: AppRole, labels: string[], brief = "", extra: { area?: "frontend" | "backend" } = {}) => {
      studio(who, labels[0]);
      this.work(who, labels[0]);
      let i = 0;
      window.clearInterval(timer);
      timer = window.setInterval(() => {
        i = Math.min(labels.length - 1, i + 1);
        this.work(who, labels[i]);
        this.scene.setStudio({ label: labels[i] });
      }, 7000);
      try {
        const r = await retryOnce(who, () => api.appStep<T>(role, { token, task, context: ctx, brief, ...extra }));
        actions.noteMode(r.mode);
        if (r.mode === "demo" || (r.mode === "fallback" && mode === "normal")) mode = r.mode;
        return r;
      } finally {
        window.clearInterval(timer);
      }
    };
    try {
      this.scene.setStudio({ project: task.length > 60 ? `${task.slice(0, 59)}…` : task, step: 0, who: null, label: "", bugs: 0, security: 0, verdict: null });
      await this.brief("clara", "build an app with App Studio");

      // 1 · Clara: the product spec
      const spec = (await run<{ data: AppSpec }>("clara", "spec", ["Writing user stories…", "Prioritising features…", "Cutting scope for v1…"])).data;
      if (spec.refused) {
        this.scene.setWorking("clara", false);
        this.scene.setStatus("clara", "We can't build that one", "wait", 5000);
        const why = spec.reason || "App Studio can't build that kind of app.";
        actions.log(`Clara: ${why}`, "clara");
        actions.toast(why);
        return;
      }
      d.spec = spec;
      this.scene.setStudio({ project: spec.title });
      actions.log(`Clara wrote the spec for “${spec.title}”: ${spec.features.length} features.`, "clara");

      // 2 · Henrik: architecture and the API contract
      await this.handOff("clara", "henrik", "Here's the spec");
      d.arch = (await run<{ data: AppArch }>("henrik", "architecture", ["Drawing the architecture…", "Designing the data model…", "Writing the API contract…"], briefs.architecture(d))).data;
      actions.log(`Henrik designed the architecture: ${d.arch.entities.length} entities, ${d.arch.api.length} API endpoints.`, "henrik");

      // 3 · Aiko: the screens
      await this.handOff("henrik", "aiko", "Here's the API contract");
      d.design = (await run<{ data: AppDesign }>("aiko", "design", ["Sketching the user flow…", "Designing the screens…", "Picking colours and type…"], briefs.design(d))).data;
      actions.log(`Aiko designed ${d.design.screens.length} screens.`, "aiko");

      // 4 · Mateo: the clickable prototype
      await this.handOff("aiko", "mateo", "Here are the screens");
      const fe = await run<{ html: string }>("mateo", "frontend", ["Building the screens…", "Wiring up navigation…", "Adding the demo data…", "Making it work on phones…", "Polishing…"], briefs.frontend(d));
      d.html = cleanSiteHtml(fe.html).html;
      actions.log("Mateo built the clickable prototype.", "mateo");

      // 5 · Felix: the backend, on the same contract
      await this.handOff("mateo", "felix", "Same API contract, your turn");
      const be = await run<{ files: AppFile[]; notes: string }>("felix", "backend", ["Writing the API…", "Adding validation…", "Handling errors…", "Connecting the database…"], briefs.backend(d));
      d.backend = be.files;
      actions.log(`Felix wrote the backend: ${be.files.length} files.`, "felix");

      // 6 · Priya: schema and demo data that match Felix's queries
      await this.handOff("felix", "priya", "These are my queries");
      const db = await run<{ files: AppFile[] }>("priya", "database", ["Designing the tables…", "Adding indexes…", "Writing demo data…"], briefs.database(d));
      d.database = db.files;
      actions.log("Priya wrote the database schema and demo data.", "priya");

      // 7 · Zoe: bugs and tests
      await this.handOff("priya", "zoe", "Ready for testing");
      const qa = (await run<{ data: AppQa }>("zoe", "qa", ["Clicking every button…", "Hunting for bugs…", "Writing tests…"], briefs.qa(d))).data;
      d.qa = qa;
      d.tests = qa.files;
      this.scene.setStudio({ bugs: qa.bugs.length });
      actions.log(qa.bugs.length ? `Zoe found ${qa.bugs.length} bug${qa.bugs.length > 1 ? "s" : ""} and wrote tests.` : "Zoe found no bugs and wrote tests.", "zoe");

      // 8 · Kofi: security review
      await this.handOff("zoe", "kofi", qa.bugs.length ? `Found ${qa.bugs.length} bugs` : "No bugs from me");
      d.security = (await run<{ data: AppSecurity }>("kofi", "security", ["Checking for weak spots…", "Reviewing input handling…", "Looking for secrets…"], briefs.security(d))).data;
      this.scene.setStudio({ security: d.security.findings.length });
      actions.log(d.security.findings.length ? `Kofi flagged ${d.security.findings.length} security point${d.security.findings.length > 1 ? "s" : ""}.` : "Kofi found no security problems.", "kofi");

      // 9 · Bruno: run, test and deploy
      await this.handOff("kofi", "bruno", "Security notes are in");
      const ops = await run<{ files: AppFile[] }>("bruno", "devops", ["Setting up the pipeline…", "Writing the Dockerfile…", "Writing the README…"], briefs.devops(d));
      d.devops = ops.files;
      actions.log("Bruno set up the build, CI and deploy files.", "bruno");

      // 10 · Ada: the review, and one fix round when she asks for it
      await this.handOff("bruno", "ada", "Everything's ready for review");
      let review = (await run<{ data: AppReview }>("ada", "review", ["Reviewing the code…", "Reading the QA report…", "Checking the security notes…", "Deciding…"], briefs.review(d))).data;
      d.review = review;
      const firstVerdict = review.verdict;
      this.scene.setStudio({ verdict: review.verdict });
      if (review.verdict === "revise") {
        actions.log("Ada asked for one more pass before release.", "ada");
        const areas = (["frontend", "backend"] as const).filter((a) => needsFix(d, a));
        const fixer = (a: "frontend" | "backend"): EmployeeId => (a === "frontend" ? "mateo" : "felix");
        for (const a of areas) {
          this.scene.setStatus("ada", `Notes for ${name(fixer(a))}`, "walk");
          await this.scene.walkTo("ada", { kind: "visit", id: fixer(a) });
          this.scene.setStatus("ada", "Here's what to change", "work");
          actions.log(`Ada gave ${name(fixer(a))} a list of changes.`, "ada");
          await sleep(1000);
        }
        this.scene.setStatus("ada", "Back to desk", "walk");
        void this.scene.goHome("ada");
        this.scene.setStudio({ step: 10, who: "ada", label: "Fix round: Mateo and Felix…" });
        const fixes = await Promise.all(
          areas.map(async (a) => {
            const who = fixer(a);
            this.work(who, a === "frontend" ? "Fixing the prototype…" : "Fixing the backend…");
            const r = await retryOnce(who, () => api.appStep<{ html?: string; files?: AppFile[] }>("fix", { token, task, context: ctx, brief: briefs.fix(d, a), area: a }));
            this.scene.setWorking(who, false);
            this.scene.setStatus(who, "Fixed!", "work", 3000);
            return { a, r };
          }),
        );
        for (const { a, r } of fixes) {
          if (a === "frontend" && r.html) {
            // a fix that loses the offline demo store would break the prototype: keep the version that works
            if (keepsDemoStore(r.html) || !keepsDemoStore(d.html ?? "")) d.html = cleanSiteHtml(r.html).html;
            else actions.log("Mateo's fix dropped the demo data, so the studio kept the working prototype.", "mateo");
          }
          if (a === "backend" && r.files?.length) d.backend = mergeFiles(d.backend ?? [], r.files);
        }
        actions.log(`${areas.map((a) => name(fixer(a))).join(" and ")} handled Ada's list.`, "ada");
        try {
          review = (await run<{ data: AppReview }>("ada", "rereview", ["Checking the fixes…", "Signing off…"], briefs.rereview(d, review))).data;
        } catch (err) {
          // the build is done: never lose it over the last check. Keep her first review, honestly labelled.
          if (!(err instanceof ApiFailure) || err.code === "token") throw err;
          actions.log("Ada's re-check didn't come through; her first review stands.", "ada");
          review = { ...review, summary: `${review.summary}\n\n(Mateo and Felix worked through this list; Ada's final re-check didn't come through, so it is shown as it was.)` };
        }
        d.review = review;
        this.scene.setStudio({ verdict: review.verdict });
      }
      actions.log(review.verdict === "approved" ? "Ada approved the release." : "Ada listed what is still open.", "ada");
      await this.report("ada");

      const build: Omit<AppBuild, "kind" | "token" | "revisions"> = {
        spec,
        arch: d.arch,
        design: d.design,
        html: d.html,
        files: mergeFiles([...(d.backend ?? []), ...(d.database ?? []), ...(d.tests ?? [])], d.devops ?? []),
        qa,
        security: d.security,
        review,
        firstVerdict,
      };
      this.scene.setStudio({ step: 11, who: null, label: "" });
      this.finish(
        {
          title: spec.title,
          markdown: specMarkdown(build),
          task,
          mode,
          extra: { kind: "app", ...build, token, revisions: 0, remixOf },
        },
        [...STUDIO_IDS],
      );
      window.setTimeout(() => this.scene.setStudio(null), 60_000);
    } catch (err) {
      this.fail(err);
      this.scene.setStudio(null);
    } finally {
      window.clearInterval(timer);
      this.end();
    }
  }

  // ------------------------------------------------------------------------------------------
  // Meetings you can watch: Jason picks who joins and the angle each brings, they talk it through
  // in the meeting room (speech bubbles), Jason sums up and Grace writes the minutes. One task.

  async debate(topic: string) {
    const token = await this.begin(topic, "minutes", `Team meeting: ${topic}`);
    if (!token) return;
    let ids: EmployeeId[] = [];
    let mode: Result["mode"] = "normal";
    const note = (m: Result["mode"]) => {
      actions.noteMode(m);
      if (m === "demo" || (m === "fallback" && mode === "normal")) mode = m;
    };
    try {
      this.work(JASON, "Choosing who joins the meeting…");
      const planned = await api.debatePlan({ token, topic, context: withProfile(undefined, 6000) });
      note(planned.mode);
      const plan = planned.plan;
      const people = plan.people.map((p) => p.id);
      ids = [JASON, "grace", ...people];
      for (const id of ids) {
        this.claim(id);
        this.scene.setWorking(id, false);
        this.scene.setStatus(id, "Heading to the meeting room", "walk");
      }
      actions.log(`Jason called a meeting, “${plan.title}”, with ${people.map(name).join(", ")}. Grace takes notes.`, JASON);
      if (this.job) board.update(this.job.card, { who: JASON, col: "doing" });
      await this.scene.gatherInMeetingRoom(ids);
      for (const id of ids) this.scene.setStatus(id, id === "grace" ? "Taking notes…" : "In the meeting", id === "grace" ? "work" : "wait");

      const lines: { id: EmployeeId; text: string }[] = [];
      const transcript = () => lines.map((l) => `${name(l.id)}: ${l.text}`).join("\n").slice(-11500);
      const turns: { id: EmployeeId; stance: string; phase: "open" | "reply" | "close" }[] = [
        ...plan.people.map((p) => ({ id: p.id, stance: p.stance, phase: "open" as const })),
        ...plan.people.map((p) => ({ id: p.id, stance: p.stance, phase: "reply" as const })),
        { id: JASON, stance: "", phase: "close" },
      ];
      const ask = (i: number) => api.debateTurn({ token, topic, speaker: turns[i].id, stance: turns[i].stance, transcript: transcript(), phase: turns[i].phase, lang: plan.lang });
      let next = ask(0);
      for (let i = 0; i < turns.length; i++) {
        const { line, mode: m } = await next;
        note(m);
        const id = turns[i].id;
        lines.push({ id, text: line });
        const words = line.split(/\s+/).length;
        const seconds = Math.min(10, Math.max(4, words / 2.6 + 1.5));
        this.scene.say(id, line.length > 140 ? `${line.slice(0, 138)}…` : line, seconds);
        actions.log(`${name(id)}: “${line}”`, id);
        const shown = Date.now();
        // the next speaker thinks while this one talks
        if (i + 1 < turns.length) next = ask(i + 1);
        await sleep(Math.max(1200, seconds * 1000 - (Date.now() - shown) - 400));
      }

      this.scene.setStatus("grace", "Writing the minutes…", "work");
      this.scene.setWorking("grace", true);
      const minutes = await api.debateMinutes({ token, topic, transcript: transcript(), lang: plan.lang });
      note(minutes.mode);
      this.scene.setWorking("grace", false);
      const record = lines.map((l) => `**${name(l.id)}:** ${l.text}`).join("\n\n");
      this.finish(
        {
          title: titleOf(minutes.markdown, plan.title),
          markdown: `${minutes.markdown}\n\n## Transcript\n\n${record}\n\n*A meeting you watched: ${people.map(name).join(", ")} and Jason, minutes by Grace.*`,
          task: topic,
          mode,
        },
        ["grace", ...people],
      );
    } catch (err) {
      this.fail(err);
    } finally {
      if (ids.length) void this.scene.returnToDesks(ids);
      this.end();
    }
  }

  // ------------------------------------------------------------------------------------------
  // Voice meetings: you talk, the people in the room answer out loud one by one (each in their own
  // voice), Jason sums up and Grace writes the minutes. One team task; each answer is one step.

  private vm: {
    token: string;
    topic: string;
    plan: import("../../shared/debate").DebatePlan;
    lines: { id: EmployeeId | "you"; text: string }[];
    ids: EmployeeId[];
    rr: number;
    steps: number;
    maxSteps: number;
    mode: Result["mode"];
    textOnly: boolean;
  } | null = null;

  private vmTranscript() {
    const v = this.vm!;
    return v.lines.map((l) => `${l.id === "you" ? "You" : name(l.id)}: ${l.text}`).join("\n").slice(-11500);
  }

  /** One person answers out loud (or as text): bubble, voice, and a line in the meeting. */
  private async vmAnswer(id: EmployeeId, stance: string, phase: "answer" | "close") {
    const v = this.vm!;
    voiceMeetUi.set({ status: "thinking", speaking: id });
    this.scene.setStatus(id, "Thinking…", "work");
    const { line, mode } = await api.debateTurn({ token: v.token, topic: v.topic, speaker: id, stance, transcript: this.vmTranscript(), phase, lang: v.plan.lang });
    v.steps++;
    actions.noteMode(mode);
    if (mode === "demo" || (mode === "fallback" && v.mode === "normal")) v.mode = mode;
    v.lines.push({ id, text: line });
    voiceMeetUi.set({ status: "talking", lines: v.lines.map((l) => ({ who: l.id, text: l.text })) });
    const words = line.split(/\s+/).length;
    const seconds = Math.min(12, Math.max(3.5, words / 2.6 + 1.2));
    this.scene.setStatus(id, "In the meeting", "wait");
    this.scene.say(id, line.length > 140 ? `${line.slice(0, 138)}…` : line, seconds + 1);
    actions.log(`${name(id)}: “${line}”`, id);
    let played = false;
    if (!v.textOnly) {
      try {
        const blob = await api.speak({ visitorId: useStore.getState().visitorId, text: line.slice(0, 600), voice: id });
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        await new Promise<void>((resolve) => {
          audio.onended = () => resolve();
          audio.onerror = () => resolve();
          void audio.play().catch(() => resolve());
          window.setTimeout(resolve, 30_000);
        });
        URL.revokeObjectURL(url);
        played = true;
      } catch (err) {
        v.textOnly = true;
        voiceMeetUi.set({ textOnly: true });
        actions.toast(err instanceof ApiFailure && err.code === "quota" ? "Today's read-alouds are used, so the team answers in text for the rest of the meeting." : "The voices didn't play, so the team answers in text.");
      }
    }
    if (!played) await sleep(seconds * 1000);
    voiceMeetUi.set({ speaking: null });
  }

  private vmTurnsLeft() {
    const v = this.vm!;
    // each time you speak, up to two people answer; keep two steps for the wrap-up and the minutes
    return Math.max(0, Math.floor((v.maxSteps - v.steps - 2) / 2));
  }

  /** The first thing you say: Jason picks who joins, they walk in, and each answers you. */
  async voiceStart(topic: string) {
    const token = await this.begin(topic, "minutes", `Voice meeting: ${topic}`);
    if (!token) {
      voiceMeetUi.set({ status: "ready" });
      return;
    }
    const owner = !!useStore.getState().quota?.owner;
    try {
      voiceMeetUi.set({ status: "gathering", lines: [{ who: "you", text: topic }] });
      this.work(JASON, "Choosing who joins the meeting…");
      const planned = await api.debatePlan({ token, topic, context: withProfile(undefined, 6000) });
      actions.noteMode(planned.mode);
      const plan = planned.plan;
      const people = plan.people.map((p) => p.id);
      const textOnly = !/^en\b/i.test(plan.lang);
      this.vm = { token, topic, plan, lines: [{ id: "you", text: topic }], ids: [JASON, "grace", ...people], rr: 0, steps: 1, maxSteps: owner ? 80 : 22, mode: planned.mode === "normal" ? "normal" : planned.mode, textOnly };
      voiceMeetUi.set({ title: plan.title, people, textOnly });
      if (textOnly) actions.toast("The team's voices speak English, so in this meeting they answer in text.");
      for (const id of this.vm.ids) {
        this.claim(id);
        this.scene.setWorking(id, false);
        this.scene.setStatus(id, "Heading to the meeting room", "walk");
      }
      actions.log(`You called a voice meeting, “${plan.title}”, with ${people.map(name).join(", ")}. Grace takes notes.`, JASON);
      if (this.job) board.update(this.job.card, { who: JASON, col: "doing" });
      await this.scene.gatherInMeetingRoom(this.vm.ids);
      for (const id of this.vm.ids) this.scene.setStatus(id, id === "grace" ? "Taking notes…" : "In the meeting", id === "grace" ? "work" : "wait");
      // two answer straight away (the rest take their turn as you keep talking)
      const first = plan.people.slice(0, 2);
      for (const p of first) await this.vmAnswer(p.id, p.stance, "answer");
      this.vm.rr = first.length % plan.people.length;
      voiceMeetUi.set({ status: "ready", turnsLeft: this.vmTurnsLeft() });
    } catch (err) {
      this.fail(err);
      await this.voiceAbort();
    }
  }

  /** You spoke again: the people you named, or the next two, answer. */
  async voiceSay(text: string) {
    const v = this.vm;
    if (!v) return this.voiceStart(text);
    if (this.vmTurnsLeft() <= 0) {
      actions.toast("That's all the time this meeting has. Press End meeting for the minutes.");
      voiceMeetUi.set({ status: "ready" });
      return;
    }
    v.lines.push({ id: "you", text });
    voiceMeetUi.set({ lines: v.lines.map((l) => ({ who: l.id, text: l.text })) });
    actions.log(`You: “${text}”`);
    try {
      const pick = nextSpeakers(text, v.plan.people.map((p) => ({ id: p.id, name: name(p.id) })), v.rr);
      v.rr = pick.rr;
      for (const id of pick.ids) await this.vmAnswer(id, v.plan.people.find((p) => p.id === id)?.stance ?? "", "answer");
      voiceMeetUi.set({ status: "ready", turnsLeft: this.vmTurnsLeft() });
    } catch (err) {
      actions.toast(err instanceof ApiFailure ? err.message : "That answer didn't come through. Try saying it again.");
      voiceMeetUi.set({ status: "ready", speaking: null });
    }
  }

  /** End the meeting: Jason sums up, Grace writes the minutes, everyone goes back to their desks. */
  async voiceEnd() {
    const v = this.vm;
    if (!v) {
      voiceMeetUi.close();
      return;
    }
    voiceMeetUi.set({ status: "ending" });
    try {
      if (v.lines.some((l) => l.id !== "you")) {
        await this.vmAnswer(JASON, "", "close");
        this.scene.setStatus("grace", "Writing the minutes…", "work");
        this.scene.setWorking("grace", true);
        const minutes = await api.debateMinutes({ token: v.token, topic: v.topic, transcript: this.vmTranscript(), lang: v.plan.lang });
        actions.noteMode(minutes.mode);
        this.scene.setWorking("grace", false);
        const people = v.plan.people.map((p) => p.id);
        const record = v.lines.map((l) => `**${l.id === "you" ? "You" : name(l.id)}:** ${l.text}`).join("\n\n");
        this.finish(
          { title: titleOf(minutes.markdown, v.plan.title), markdown: `${minutes.markdown}\n\n## Transcript\n\n${record}\n\n*A voice meeting with ${people.map(name).join(", ")} and Jason, minutes by Grace.*`, task: v.topic, mode: v.mode },
          ["grace", ...people],
        );
      } else this.end();
    } catch (err) {
      this.fail(err);
    } finally {
      void this.scene.returnToDesks(v.ids);
      this.vm = null;
      if (useStore.getState().running) this.end();
      voiceMeetUi.close();
    }
  }

  /** Leave without minutes (closed early, or something failed). */
  async voiceAbort() {
    const v = this.vm;
    this.vm = null;
    if (v) void this.scene.returnToDesks(v.ids);
    if (useStore.getState().running) this.end();
    voiceMeetUi.close();
  }

  // ------------------------------------------------------------------------------------------
  // Launch Studio (floor 2): Jason takes the lift up to brief Marcus, the kit moves desk to desk
  // (plan → brand → SEO → social → ads → email → PR → metrics), Marcus brings it down to Jason.

  /** The view follows someone to another floor (unless you switch floors yourself meanwhile). */
  private follow(id: EmployeeId, f: FloorId) {
    const from = this.scene.getFloor();
    const tick = window.setInterval(() => {
      if (this.scene.getFloor() !== from && this.scene.getFloor() !== f) return window.clearInterval(tick);
      if (this.scene.floorFor(id) === f) {
        this.scene.setFloor(f);
        window.clearInterval(tick);
      }
    }, 250);
    window.setTimeout(() => window.clearInterval(tick), 40_000);
  }

  async launch(task: string, context?: string) {
    const token = await this.begin(task, "launch", `Launch kit: ${task}`, undefined, (visitorId, t) => api.launchStart({ visitorId, task: t }));
    if (!token) return;
    const ctx = withProfile(context, 9000);
    const sections: LaunchSection[] = [];
    let mode: Result["mode"] = "normal";
    let timer = 0;
    try {
      const short = task.split("\n")[0].slice(0, 60);
      this.scene.setLaunch({ project: short, step: 0, who: null, label: "", bugs: 0, security: 0, verdict: null });
      actions.log("Jason took the lift to floor 2 to brief Launch Studio.", JASON);
      this.follow(JASON, 2);
      await this.brief("marcus", "launch this with Launch Studio");
      for (let i = 0; i < LAUNCH_SECTIONS.length; i++) {
        const sec = LAUNCH_SECTIONS[i];
        if (i > 0) await this.handOff(LAUNCH_SECTIONS[i - 1].who, sec.who, `${LAUNCH_SECTIONS[i - 1].title}: done`);
        this.scene.setLaunch({ step: LAUNCH_IDS.indexOf(sec.who) + 1, who: sec.who, label: sec.status[0] });
        if (this.job) board.update(this.job.card, { who: sec.who, col: "doing" });
        let k = 0;
        this.work(sec.who, sec.status[0]);
        window.clearInterval(timer);
        timer = window.setInterval(() => {
          k = Math.min(sec.status.length - 1, k + 1);
          this.work(sec.who, sec.status[k]);
          this.scene.setLaunch({ label: sec.status[k] });
        }, 6000);
        const brief = sections.map((x) => x.markdown).join("\n\n").slice(-55_000);
        const call = () => api.launchStep(sec.role, { token, task, context: ctx, brief });
        let res;
        try {
          res = await call();
        } catch (err) {
          if (!(err instanceof ApiFailure) || err.code !== "upstream") throw err;
          actions.log(`${name(sec.who)} is giving it another go.`, sec.who);
          res = await call();
        } finally {
          window.clearInterval(timer);
        }
        actions.noteMode(res.mode);
        if (res.mode === "demo" || (res.mode === "fallback" && mode === "normal")) mode = res.mode;
        sections.push({ role: sec.role, who: sec.who, title: sec.title, markdown: res.markdown });
        if (sec.role === "social") this.scene.setLaunch({ bugs: firstTable(res.markdown)?.rows.length ?? 0 });
        if (sec.role === "email") this.scene.setLaunch({ security: 3 });
        actions.log(`${name(sec.who)} finished: ${sec.title}.`, sec.who);
      }
      this.scene.setWorking("jonas", false);
      await this.handOff("jonas", "marcus", "Metrics are in");
      this.scene.setStatus("marcus", "Taking the kit down to Jason", "walk");
      if (this.scene.getFloor() === 2) this.follow("marcus", 1);
      await this.report("marcus");
      this.scene.setLaunch({ step: LAUNCH_IDS.length + 1, who: null, label: "" });
      const md = launchKitMarkdown(short, sections);
      this.finish({ title: `Launch kit: ${short}`, markdown: md, task, mode, extra: { kind: "launch", product: short, sections } }, [...LAUNCH_IDS]);
      window.setTimeout(() => this.scene.setLaunch(null), 60_000);
    } catch (err) {
      this.fail(err);
      this.scene.setLaunch(null);
    } finally {
      window.clearInterval(timer);
      this.end();
    }
  }

  // ------------------------------------------------------------------------------------------
  // Creative Studio (floor 2): Jason takes the lift up to brief Dante, the kit goes round the studio
  // desk (concept → script → storyboard → thumbnail → audio), Pablo paints the thumbnail from
  // Valentina's brief, and Dante brings it all down to Jason.

  async creative(task: string, context?: string) {
    const token = await this.begin(task, "creative", `Video kit: ${task}`, undefined, (visitorId, t) => api.creativeStart({ visitorId, task: t }));
    if (!token) return;
    const ctx = withProfile(context, 9000);
    const sections: CreativeSection[] = [];
    let mode: Result["mode"] = "normal";
    let timer = 0;
    let thumbnail: GeneratedImage | undefined;
    let thumbnailNote: string | undefined;
    let frames: GeneratedImage | undefined;
    let framesNote: string | undefined;
    try {
      const short = task.split("\n")[0].slice(0, 60);
      this.scene.setCreative({ project: short, step: 0, who: null, label: "", bugs: 0, security: 0, verdict: null });
      actions.log("Jason took the lift to floor 2 to brief Creative Studio.", JASON);
      this.follow(JASON, 2);
      await this.brief("dante", "turn this idea into a video with Creative Studio");
      for (let i = 0; i < CREATIVE_SECTIONS.length; i++) {
        const sec = CREATIVE_SECTIONS[i];
        if (i > 0) await this.handOff(CREATIVE_SECTIONS[i - 1].who, sec.who, `${CREATIVE_SECTIONS[i - 1].title}: done`);
        // Hazel's Shorts come after Kwame: the screen stays on the last step
        const stepNo = sec.role === "shorts" ? CREATIVE_IDS.length : CREATIVE_IDS.indexOf(sec.who) + 1;
        this.scene.setCreative({ step: stepNo, who: sec.who, label: sec.status[0] });
        if (this.job) board.update(this.job.card, { who: sec.who, col: "doing" });
        let k = 0;
        this.work(sec.who, sec.status[0]);
        window.clearInterval(timer);
        timer = window.setInterval(() => {
          k = Math.min(sec.status.length - 1, k + 1);
          this.work(sec.who, sec.status[k]);
          this.scene.setCreative({ label: sec.status[k] });
        }, 6000);
        const brief = sections.map((x) => x.markdown).join("\n\n").slice(-40_000);
        const call = () => api.creativeStep(sec.role, { token, task, context: ctx, brief });
        let res;
        try {
          res = await call();
        } catch (err) {
          if (!(err instanceof ApiFailure) || err.code !== "upstream") throw err;
          actions.log(`${name(sec.who)} is giving it another go.`, sec.who);
          res = await call();
        } finally {
          window.clearInterval(timer);
        }
        actions.noteMode(res.mode);
        if (res.mode === "demo" || (res.mode === "fallback" && mode === "normal")) mode = res.mode;
        sections.push({ role: sec.role, who: sec.who, title: sec.title, markdown: res.markdown });
        if (sec.role === "storyboard") this.scene.setCreative({ bugs: creativeTables(res.markdown)[0]?.rows.length ?? 0 });
        actions.log(`${name(sec.who)} finished: ${sec.title}.`, sec.who);
        // Pablo paints the thumbnail Valentina chose (it uses one of today's images)
        if (sec.role === "thumbnail") {
          const brief = imageBrief(res.markdown);
          const left = imagesLeft();
          if (!brief) thumbnailNote = "Valentina's concepts are below; there was no brief for Pablo this time.";
          else if (left === 0) thumbnailNote = "Today's images are used, so Pablo didn't paint the thumbnail. Valentina's brief is below: paste it into Image (Pablo) tomorrow.";
          else {
            actions.log("Valentina handed her thumbnail brief to Pablo.", sec.who);
            this.scene.setStatus("valentina", "Briefing Pablo…", "work");
            const out = await paint(`${brief} 16:9 YouTube-style thumbnail illustration, bold and clear, no text.`, "landscape", "fast");
            if (out.ok) {
              thumbnail = out.image;
              this.scene.setCreative({ security: 1 });
              actions.log("Pablo painted the thumbnail.", sec.who);
            } else thumbnailNote = out.reason === "refused" ? `Pablo didn't paint this one: ${out.message ?? "it didn't pass the image check"}` : `Pablo couldn't paint the thumbnail this time (${out.message ?? "try again later"}).`;
          }
          // then Soren's six key frames, for the painted storyboard and the animatic
          const board = sections.find((x) => x.role === "storyboard");
          const fb = board ? framesBrief(board.markdown) : null;
          if (fb && imagesLeft() !== 0) {
            actions.log("Soren handed his frames brief to Pablo.", "soren");
            this.scene.setStatus("pablo", "Painting Soren's six frames…", "work", 30000);
            const fr = await paint(`${fb} Wide storyboard sheet, six equal panels, 3 columns by 2 rows, thin white gutters, no text, no numbers, no captions.`, "landscape", "fast");
            if (fr.ok) {
              frames = fr.image;
              actions.log("Pablo painted Soren's six key frames.", "soren");
            } else framesNote = fr.reason === "refused" ? `Pablo didn't paint the frames: ${fr.message ?? "they didn't pass the image check"}` : `Pablo couldn't paint the frames this time (${fr.message ?? "try again later"}).`;
          } else if (fb) framesNote = "Today's images are used, so Pablo didn't paint the frames. Paint them here tomorrow.";
        }
      }
      this.scene.setWorking("hazel", false);
      await this.handOff("hazel", "dante", "Shorts are cut");
      this.scene.setStatus("dante", "Taking the kit down to Jason", "walk");
      if (this.scene.getFloor() === 2) this.follow("dante", 1);
      await this.report("dante");
      this.scene.setCreative({ step: CREATIVE_IDS.length + 1, who: null, label: "" });
      const md = creativeKitMarkdown(short, sections, !!thumbnail);
      this.finish({ title: `Video kit: ${short}`, markdown: md, task, mode, extra: { kind: "creative", idea: short, sections, thumbnail, thumbnailNote, frames, framesNote } }, [...CREATIVE_IDS]);
      window.setTimeout(() => this.scene.setCreative(null), 60_000);
    } catch (err) {
      this.fail(err);
      this.scene.setCreative(null);
    } finally {
      window.clearInterval(timer);
      this.end();
    }
  }

  /**
   * Change one part of a video kit (a team task). The visitor's change goes to the section's owner;
   * when the script changes (or a new cut is asked for), Soren re-times the storyboard to match, and
   * the captions, sheet, voice-over and draft video all come from the new sections.
   */
  async creativeChange(resultId: string, role: CreativeRole, change: string, cutLabel?: string) {
    const r = useStore.getState().results.find((x) => x.id === resultId);
    if (r?.extra?.kind !== "creative") return;
    const kit = r.extra;
    const label = cutLabel ? `${cutLabel} cut of “${kit.idea}”` : `change the ${role} of “${kit.idea}”: ${change}`;
    const token = await this.begin(label, "doc", cutLabel ? `Video kit: ${cutLabel} cut` : `Video kit: change ${role}`);
    if (!token) return;
    try {
      const sections = kit.sections.map((x) => ({ ...x }));
      const chain: { role: CreativeRole; change: string }[] = [{ role, change }];
      if ((role === "script" || role === "concept") && sections.some((x) => x.role === "storyboard")) {
        if (role === "concept") chain.push({ role: "script", change: "Rewrite the script so it follows the changed concept in the brief (its length, platform, hook and story)." });
        chain.push({ role: "storyboard", change: "Re-time and adjust the storyboard so it matches Hazel's script in the brief exactly: the same length, the same timing, the same on-screen text. Keep the style." });
      }
      if ((role === "script" || role === "concept") && sections.some((x) => x.role === "shorts")) chain.push({ role: "shorts", change: "Pick the three Shorts again from Hazel's changed script in the brief, using its new times." });
      const sec0 = CREATIVE_SECTIONS.find((x) => x.role === role)!;
      this.follow(JASON, 2);
      await this.brief(sec0.who, cutLabel ? `make a ${cutLabel} cut` : `change the ${sec0.title.toLowerCase()}`);
      let mode: Result["mode"] = r.mode;
      for (let i = 0; i < chain.length; i++) {
        const step = chain[i];
        const sec = CREATIVE_SECTIONS.find((x) => x.role === step.role)!;
        if (i > 0) await this.handOff(CREATIVE_SECTIONS.find((x) => x.role === chain[i - 1].role)!.who, sec.who, "Changed: your turn");
        this.work(sec.who, i === 0 && cutLabel ? `Cutting to ${cutLabel}…` : sec.status[0]);
        const idx = sections.findIndex((x) => x.role === step.role);
        if (idx < 0) continue;
        const brief = sections.filter((x) => x.role !== step.role).map((x) => x.markdown).join("\n\n").slice(-40_000);
        const res = await api.creativeRedo({ token, role: step.role, task: r.task.slice(0, 4000).padEnd(3, "."), brief, current: sections[idx].markdown.slice(0, 14_000), change: step.change });
        actions.noteMode(res.mode);
        if (res.mode !== "normal") mode = res.mode;
        sections[idx] = { ...sections[idx], markdown: res.markdown };
        actions.log(`${name(sec.who)} changed: ${sec.title}.`, sec.who);
      }
      const base = r.title.replace(/\s*\((?:changed|[^)]* cut)(?: \d+)?\)$/, "");
      const tag = cutLabel ? `${cutLabel} cut` : "changed";
      const note = cutLabel ? `${cutLabel} cut: Hazel rewrote the script and Soren re-timed the storyboard.` : `Changed: ${change.slice(0, 200)}`;
      const id = actions.addResult({
        title: `${base} (${tag})`,
        markdown: creativeKitMarkdown(kit.idea, sections, !!kit.thumbnail, note),
        task: cutLabel ? `${cutLabel} cut` : `Change: ${change}`,
        mode,
        extra: { ...kit, sections },
      }).id;
      await this.report(sec0.who);
      this.complete(id, [JASON, ...new Set(chain.map((c) => CREATIVE_SECTIONS.find((x) => x.role === c.role)!.who))]);
      this.scene.setStatus(JASON, "Done! The new version of the kit is ready", "work", 4000);
    } catch (err) {
      this.fail(err);
    } finally {
      this.end();
    }
  }

  /** Pablo paints Soren's six key frames as one sheet (one of today's images) and adds it to the kit. */
  async creativeFrames(resultId: string): Promise<string | null> {
    const r = useStore.getState().results.find((x) => x.id === resultId);
    if (r?.extra?.kind !== "creative") return "This isn't a video kit.";
    const board = r.extra.sections.find((x) => x.role === "storyboard");
    const brief = board ? framesBrief(board.markdown) : null;
    if (!brief) return "Soren's storyboard has no frames brief. Change the storyboard to get one.";
    if (imagesLeft() === 0) return "Today's images are used. Pablo can paint the frames tomorrow.";
    this.scene.setStatus("soren", "Briefing Pablo on the frames…", "work", 6000);
    this.scene.setStatus("pablo", "Painting six frames…", "work", 30000);
    const out = await paint(`${brief} Wide storyboard sheet, six equal panels, 3 columns by 2 rows, thin white gutters, no text, no numbers, no captions.`, "landscape", "fast");
    if (!out.ok) return out.reason === "refused" ? `Pablo didn't paint these: ${out.message ?? "they didn't pass the image check"}` : out.message ?? "Pablo couldn't paint the frames this time.";
    const cur = useStore.getState().results.find((x) => x.id === resultId);
    if (cur?.extra?.kind === "creative") actions.updateExtra(resultId, { ...cur.extra, frames: out.image });
    this.scene.setStatus("pablo", "Frames done!", "work", 3000);
    actions.log("Pablo painted Soren's six key frames.", "soren");
    return null;
  }

  // ------------------------------------------------------------------------------------------
  // Onchain Desk (floor 2): the chain is read once by code when the job starts; Jason takes the lift
  // up to brief Viktor, the kit goes round the desk (overview → contract → holders → tokenomics →
  // safety → FAQ), and Viktor brings it down to Jason.

  async onchain(task: string, context?: string) {
    let started: OnchainStartRes | null = null;
    const token = await this.begin(task, "onchain", `Chain kit: ${task}`, undefined, async (visitorId, t) => (started = await api.onchainStart({ visitorId, task: t, context: context?.slice(0, 10_000) })));
    if (!token || !started) return;
    const start = started as OnchainStartRes;
    const ctx = withProfile(context, 9000);
    const sections: OnchainSection[] = [];
    let mode: Result["mode"] = "normal";
    let timer = 0;
    try {
      const short = task.split("\n")[0].slice(0, 60);
      actions.log(start.items ? `Onchain Desk read ${start.items} item${start.items > 1 ? "s" : ""} from the chain (${start.chains.join(", ") || "nothing found"}).` : "No address or transaction in the request, so Onchain Desk works from the brief.", "viktor");
      actions.log("Jason took the lift to floor 2 to brief Onchain Desk.", JASON);
      this.follow(JASON, 2);
      await this.brief("viktor", "read the chain for this with Onchain Desk");
      for (let i = 0; i < ONCHAIN_SECTIONS.length; i++) {
        const sec = ONCHAIN_SECTIONS[i];
        if (i > 0) await this.handOff(ONCHAIN_SECTIONS[i - 1].who, sec.who, `${ONCHAIN_SECTIONS[i - 1].title}: done`);
        if (this.job) board.update(this.job.card, { who: sec.who, col: "doing" });
        let k = 0;
        this.work(sec.who, sec.status[0]);
        window.clearInterval(timer);
        timer = window.setInterval(() => {
          k = Math.min(sec.status.length - 1, k + 1);
          this.work(sec.who, sec.status[k]);
        }, 6000);
        const brief = sections.map((x) => x.markdown).join("\n\n").slice(-40_000);
        const call = () => api.onchainStep(sec.role, { token, task, context: ctx, facts: start.facts || undefined, brief });
        let res;
        try {
          res = await call();
        } catch (err) {
          if (!(err instanceof ApiFailure) || err.code !== "upstream") throw err;
          actions.log(`${name(sec.who)} is giving it another go.`, sec.who);
          res = await call();
        } finally {
          window.clearInterval(timer);
        }
        actions.noteMode(res.mode);
        if (res.mode === "demo" || (res.mode === "fallback" && mode === "normal")) mode = res.mode;
        sections.push({ role: sec.role, who: sec.who, title: sec.title, markdown: res.markdown });
        actions.log(`${name(sec.who)} finished: ${sec.title}.`, sec.who);
      }
      this.scene.setWorking("mei", false);
      await this.handOff("mei", "viktor", "FAQ is done");
      this.scene.setStatus("viktor", "Taking the kit down to Jason", "walk");
      if (this.scene.getFloor() === 2) this.follow("viktor", 1);
      await this.report("viktor");
      const read = start.items ? `Chain data read ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC from ${start.chains.join(", ")}. ` : "";
      const md = `# Chain kit: ${short}\n\n*Made by Onchain Desk on floor 2: Viktor (overview), Nadia (contract), Ines (holders), Felipe (tokenomics), Tobias (safety) and Mei (summary). ${read}Read-only, not an audit and not financial advice: check anything important yourself.*\n\n${sections.map((x) => x.markdown).join("\n\n")}`;
      this.finish({ title: `Chain kit: ${short}`, markdown: md, task, mode, extra: { kind: "onchain", subject: short, sections, facts: start.facts || undefined, chains: start.chains } }, [...ONCHAIN_IDS]);
    } catch (err) {
      this.fail(err);
    } finally {
      window.clearInterval(timer);
      this.end();
    }
  }

  // ------------------------------------------------------------------------------------------
  // Agent Studio (floor 3): Jason takes the lift up to brief Nora; the agent goes round the pods
  // (design → prompt → tools → tests), Sasha runs the tests for real on the arena screen, Nils packs
  // it for launch, and Nora brings the kit down. Failed tests go to Elias from the result, in one click.

  /** The arena screen while tests run (null: back to waiting). */
  private arena(name: string, step: string, tests: AgentTestCase[], results?: AgentTestResult[]) {
    this.scene.setArena({ name, step, tests: tests.map((t) => ({ label: t.input.replace(/\s+/g, " "), pass: results ? results.find((r) => r.id === t.id)?.pass ?? false : null })) });
  }

  async agent(task: string, context?: string) {
    const token = await this.begin(task, "agent", `Agent kit: ${task}`, undefined, (visitorId, t) => api.agentStart({ visitorId, task: t, context: context?.slice(0, 10_000) }));
    if (!token) return;
    const ctx = withProfile(context, 9000);
    let mode: Result["mode"] = "normal";
    let timer = 0;
    const note = (m: Result["mode"]) => {
      actions.noteMode(m);
      if (m === "demo" || (m === "fallback" && mode === "normal")) mode = m;
    };
    /** one step, with one retry when the reply can't be used */
    const step = async <T,>(i: number, brief: string, use: (text: string) => T | null): Promise<T> => {
      const sec = AGENT_SECTIONS[i];
      if (i > 0) await this.handOff(AGENT_SECTIONS[i - 1].who, sec.who, `${AGENT_SECTIONS[i - 1].title}: done`);
      if (this.job) board.update(this.job.card, { who: sec.who, col: "doing" });
      let k = 0;
      this.work(sec.who, sec.status[0]);
      window.clearInterval(timer);
      timer = window.setInterval(() => {
        k = Math.min(sec.status.length - 1, k + 1);
        this.work(sec.who, sec.status[k]);
      }, 6000);
      try {
        for (let attempt = 0; attempt < 2; attempt++) {
          let res;
          try {
            res = await api.agentStep(sec.role, { token, task, context: ctx, brief });
          } catch (err) {
            if (!(err instanceof ApiFailure) || err.code !== "upstream" || attempt) throw err;
            actions.log(`${name(sec.who)} is giving it another go.`, sec.who);
            continue;
          }
          note(res.mode);
          const v = use(res.text);
          if (v !== null) {
            actions.log(`${name(sec.who)} finished: ${sec.title}.`, sec.who);
            return v;
          }
          if (!attempt) actions.log(`${name(sec.who)} is redoing that step.`, sec.who);
        }
        throw new ApiFailure("upstream", `${name(sec.who)} couldn't finish ${sec.title.toLowerCase()}. Try again in a minute.`);
      } finally {
        window.clearInterval(timer);
      }
    };
    try {
      actions.log("Jason took the lift to floor 3 to brief Agent Studio.", JASON);
      this.follow(JASON, 3);
      await this.brief("nora", "design this agent with Agent Studio");
      const design = await step(0, "", parseDesign);
      const kit: AgentKit = { design, prompt: { prompt: "", short: "" }, tools: { tools: [], mcp: [] }, tests: [], runs: [], deploy: "" };
      const brief = () => JSON.stringify({ design: kit.design, prompt: kit.prompt.prompt ? kit.prompt : undefined, tools: kit.tools.tools.length ? kit.tools : undefined }).slice(0, AGENT_LIMITS.maxBrief - 1000);
      kit.prompt = await step(1, brief(), parsePrompt);
      kit.tools = await step(2, brief(), (t) => parseTools(t));
      kit.live = kit.tools.live ?? [];
      kit.tests = await step(3, brief(), (t) => {
        const tests = parseTests(t);
        return tests.length >= 3 ? tests : null;
      });
      // Sasha runs the tests for real, on the arena screen
      this.work("sasha", "Running the tests…");
      this.arena(design.name, "Sasha is testing", kit.tests);
      actions.log(`Sasha is running ${kit.tests.length} tests against ${design.name}.`, "sasha");
      const run = await api.agentTest({ token, prompt: kit.prompt.prompt, tests: kit.tests, live: kit.live });
      note(run.mode);
      kit.runs.push({ prompt: kit.prompt.prompt, results: run.results, at: Date.now() });
      const sc = runScore(kit.runs[0]);
      this.arena(design.name, `${sc.pass} of ${sc.total} passed`, kit.tests, run.results);
      actions.log(`${design.name} passed ${sc.pass} of ${sc.total} tests.${sc.pass < sc.total ? " The failures can go to Elias from the result." : ""}`, "sasha");
      kit.deploy = await step(4, `${brief()}\n\nTests: ${sc.pass} of ${sc.total} passed.`, (t) => (t.trim().length > 60 ? (/^##\s/m.test(t) ? t.trim() : `## Deploy\n\n${t.trim()}`) : null));
      this.scene.setWorking("nils", false);
      await this.handOff("nils", "nora", "Ready to launch");
      this.scene.setStatus("nora", "Taking the kit down to Jason", "walk");
      if (this.scene.getFloor() === 3) this.follow("nora", 1);
      await this.report("nora");
      const md = `# Agent kit: ${design.name}\n\n*Made by Agent Studio on floor 3: Nora (design), Elias (prompt), Kai (tools), Sasha (tests) and Nils (deploy). The tests ran for real against the prompt below. Check the agent yourself before you put it in front of people.*\n\n${agentMarkdown(kit)}`;
      this.finish({ title: `Agent kit: ${design.name}`, markdown: md, task, mode, extra: { kind: "agent", task, kit, token, tokenExp: Date.now() + AGENT_LIMITS.ttlSeconds * 1000 - 60_000 } }, [...AGENT_IDS]);
      window.setTimeout(() => this.scene.setArena(null), 20_000);
    } catch (err) {
      this.scene.setArena(null);
      this.fail(err);
    } finally {
      window.clearInterval(timer);
      this.end();
    }
  }

  /** Passages from the visitor's docs for each test (none without docs). */
  private testSources(kit: AgentKit) {
    if (!kit.docs?.length) return undefined;
    const list = passages(kit.docs);
    return kit.tests.map((t) => pickSources(list, t.input));
  }

  /**
   * The next version: Elias revises the prompt (the failed tests, and what the visitor asked to change),
   * then Sasha runs the same tests again, with the docs and the real tools the agent has now.
   */
  async agentFix(resultId: string, note?: string) {
    const r = useStore.getState().results.find((x) => x.id === resultId);
    if (!r || r.extra?.kind !== "agent") return;
    const ex = r.extra;
    const kit = ex.kit;
    const last = kit.runs[kit.runs.length - 1];
    const failed = last ? last.results.filter((x) => !x.pass) : [];
    const ask = note?.trim().slice(0, 600) || undefined;
    if (!failed.length && !ask) return actions.toast("Every test passed. Say what should change in the next version.");
    if (!ex.token || (ex.tokenExp ?? 0) < Date.now()) return actions.toast("This Agent Studio session has ended. Copy the prompt to keep improving it, or build the agent again.");
    if (kit.runs.length > AGENT_LIMITS.fixes) return actions.toast(`That's all ${AGENT_LIMITS.fixes + 1} versions for this agent.`);
    const s = useStore.getState();
    if (s.running || s.meeting) return actions.toast("The team is busy. Try again in a moment.");
    const v = kit.runs.length + 1;
    useStore.setState({ running: true });
    for (const id of ["sasha", "elias"] as const) this.claim(id);
    try {
      this.follow("elias", 3);
      await this.handOff("sasha", "elias", failed.length ? `${failed.length} test${failed.length > 1 ? "s" : ""} to fix` : `Notes for v${v}`);
      this.work("elias", `Writing v${v}…`);
      if (failed.length) actions.log(`Sasha sent ${failed.length} failed test${failed.length > 1 ? "s" : ""} to Elias.`, "sasha");
      if (ask) actions.log(`Elias is writing v${v}: "${ask.slice(0, 80)}${ask.length > 80 ? "…" : ""}"`, "elias");
      const fix = await api.agentFix({
        token: ex.token,
        task: ex.task,
        prompt: kit.prompt.prompt,
        note: ask,
        failures: failed.map((f) => {
          const t = kit.tests.find((x) => x.id === f.id)!;
          return { input: t.input, expect: t.expect, answer: f.answer.slice(0, 3000), reason: f.reason };
        }),
      });
      actions.noteMode(fix.mode);
      for (const c of fix.changes) actions.log(`Elias: ${c}`, "elias");
      await this.handOff("elias", "sasha", `v${v} is ready`);
      this.work("sasha", `Testing v${v}…`);
      this.arena(kit.design.name, `Sasha is testing v${v}`, kit.tests);
      const run = await api.agentTest({ token: ex.token, prompt: fix.prompt, tests: kit.tests, sources: this.testSources(kit), live: kit.live });
      const next: AgentKit = {
        ...kit,
        prompt: { prompt: fix.prompt, short: fix.short },
        runs: [...kit.runs, { prompt: fix.prompt, results: run.results, at: Date.now(), ...(ask ? { note: ask } : {}), changes: fix.changes.slice(0, 6) }],
      };
      const sc = runScore(next.runs[next.runs.length - 1]);
      this.arena(kit.design.name, `v${v}: ${sc.pass} of ${sc.total} passed`, kit.tests, run.results);
      actions.log(`${kit.design.name} v${v} passed ${sc.pass} of ${sc.total} tests.`, "sasha");
      actions.updateExtra(resultId, { ...ex, kit: next });
      actions.updateResult(resultId, r.markdown.replace(/\n## [\s\S]*$/, "") + "\n\n" + agentMarkdown(next));
      this.scene.setStatus("sasha", `v${v}: ${sc.pass} of ${sc.total} passed`, "work", 5000);
      if (sc.pass === sc.total) this.scene.cheer(["sasha", "elias"]);
      window.setTimeout(() => this.scene.setArena(null), 20_000);
    } catch (err) {
      this.scene.setArena(null);
      if (err instanceof ApiFailure && err.code === "token") actions.toast("This Agent Studio session has ended. Copy the prompt to keep improving it, or build the agent again.");
      else this.fail(err);
    } finally {
      useStore.setState({ running: false });
      for (const id of ["sasha", "elias"] as const) {
        this.scene.setWorking(id, false);
        this.scene.setBusy(id, false);
        this.involved.delete(id);
      }
    }
  }

  /** Agent vs Agent: two versions' answers to the same tests, side by side; Sasha picks the better one each time. */
  async agentVersus(resultId: string, a: number, b: number) {
    const r = useStore.getState().results.find((x) => x.id === resultId);
    if (!r || r.extra?.kind !== "agent") return;
    const ex = r.extra;
    const kit = ex.kit;
    const ra = kit.runs[a], rb = kit.runs[b];
    if (!ra || !rb || a === b) return actions.toast("Pick two different versions.");
    if (!ex.token || (ex.tokenExp ?? 0) < Date.now()) return actions.toast("This Agent Studio session has ended, so Sasha can't judge new rounds.");
    if ((kit.versus?.length ?? 0) >= AGENT_LIMITS.versus) return actions.toast(`That's all ${AGENT_LIMITS.versus} Agent vs Agent rounds for this agent.`);
    const s = useStore.getState();
    if (s.running || s.meeting) return actions.toast("The team is busy. Try again in a moment.");
    useStore.setState({ running: true });
    this.claim("sasha");
    const la = `v${a + 1}`, lb = `v${b + 1}`;
    const answers = (run: typeof ra) => kit.tests.map((t) => run.results.find((x) => x.id === t.id)?.answer ?? "");
    try {
      this.follow("sasha", 3);
      this.work("sasha", `${la} vs ${lb}…`);
      this.arena(kit.design.name, `Agent vs Agent: ${la} vs ${lb}`, kit.tests);
      actions.log(`Agent vs Agent: Sasha is judging ${kit.design.name} ${la} against ${lb}, test by test.`, "sasha");
      const res = await api.agentVersus({ token: ex.token, name: kit.design.name, tests: kit.tests, a: { label: la, answers: answers(ra) }, b: { label: lb, answers: answers(rb) }, sources: this.testSources(kit) });
      actions.noteMode(res.mode);
      const round: AgentVersus = { a, b, calls: res.calls, verdict: res.verdict, at: Date.now() };
      const sc = versusScore(round);
      const head = sc.a === sc.b ? `${la} and ${lb} tie ${sc.a}–${sc.b}` : sc.a > sc.b ? `${la} wins ${sc.a}–${sc.b}` : `${lb} wins ${sc.b}–${sc.a}`;
      this.scene.setArena({ name: kit.design.name, step: head, tests: kit.tests.map((t) => ({ label: t.input.replace(/\s+/g, " "), pass: null })) });
      actions.log(`Agent vs Agent: ${head}${sc.tie ? ` (${sc.tie} tie${sc.tie > 1 ? "s" : ""})` : ""}.`, "sasha");
      const latest = useStore.getState().results.find((x) => x.id === resultId);
      const cur = latest?.extra?.kind === "agent" ? latest.extra : ex;
      actions.updateExtra(resultId, { ...cur, kit: { ...cur.kit, versus: [...(cur.kit.versus ?? []), round] } });
      this.scene.setStatus("sasha", head, "work", 5000);
      window.setTimeout(() => this.scene.setArena(null), 20_000);
    } catch (err) {
      this.scene.setArena(null);
      if (err instanceof ApiFailure && err.code === "token") actions.toast("This Agent Studio session has ended, so Sasha can't judge new rounds.");
      else this.fail(err);
    } finally {
      useStore.setState({ running: false });
      this.scene.setWorking("sasha", false);
      this.scene.setBusy("sasha", false);
      this.involved.delete("sasha");
    }
  }

  // ------------------------------------------------------------------------------------------
  // Game Studio (floor 3): Jason takes the lift up to brief Milo; the game goes desk to desk (design →
  // levels → pixel art → sound → code), Lena playtests it for real on the TV, and Milo brings it down.
  // Failed checks go to Milo in one click; a remix changes the rules (both re-run the playtest).

  /** The playtest TV in the Gaming nook (null: back to the pong demo). */
  private playtestTv(title: string, step: string, checks: { name: string; pass: boolean | null }[]) {
    this.scene.setPlaytest({ name: title, step, tests: checks.map((c) => ({ label: c.name, pass: c.pass })) });
  }

  /** What Milo's script is built from (no sprite pixels: the game reads those itself). */
  private gameBrief(kit: Partial<GameKit>) {
    return JSON.stringify({
      design: kit.design,
      levels: kit.levels,
      sprites: kit.art ? Object.fromEntries(Object.entries(kit.art.sprites).map(([n, r]) => [n, `${r[0].length}x${r.length}`])) : undefined,
      sfx: kit.sound ? Object.keys(kit.sound.sfx) : undefined,
    }).slice(0, GAME_LIMITS.maxBrief - 1000);
  }

  /** A Part 2 (or 3…): the same hero, genre and controls, a new place and new levels. Uses a game from today's quota. */
  async gameSequel(resultId: string) {
    const r = useStore.getState().results.find((x) => x.id === resultId);
    if (!r || r.extra?.kind !== "game") return;
    const prev = r.extra.kit;
    const part = (prev.part ?? 1) + 1;
    await this.game(`Part ${part} of the game "${prev.design.title}": the same hero, a new place and new levels.`, undefined, prev);
  }

  async game(task: string, context?: string, prequel?: GameKit) {
    const token = await this.begin(task, "game", `Game: ${task}`, undefined, (visitorId, t) => api.gameStart({ visitorId, task: t, context: context?.slice(0, 10_000) }));
    if (!token) return;
    const ctx = withProfile(context, 9000);
    let mode: Result["mode"] = "normal";
    let timer = 0;
    const note = (m: Result["mode"]) => {
      actions.noteMode(m);
      if (m === "demo" || (m === "fallback" && mode === "normal")) mode = m;
    };
    const step = async <T,>(i: number, brief: string, use: (text: string) => T | null): Promise<T> => {
      const sec = GAME_SECTIONS[i];
      const prevWho = i > 0 ? GAME_SECTIONS[i - 1].who : null;
      if (prevWho && prevWho !== sec.who) await this.handOff(prevWho, sec.who, `${GAME_SECTIONS[i - 1].title}: done`);
      if (this.job) board.update(this.job.card, { who: sec.who, col: "doing" });
      let k = 0;
      this.work(sec.who, sec.status[0]);
      window.clearInterval(timer);
      timer = window.setInterval(() => {
        k = Math.min(sec.status.length - 1, k + 1);
        this.work(sec.who, sec.status[k]);
      }, 7000);
      try {
        for (let attempt = 0; attempt < 2; attempt++) {
          let res;
          try {
            res = await api.gameStep(sec.role, { token, task, context: ctx, brief });
          } catch (err) {
            if (!(err instanceof ApiFailure) || err.code !== "upstream" || attempt) throw err;
            actions.log(`${name(sec.who)} is giving it another go.`, sec.who);
            continue;
          }
          note(res.mode);
          const v = use(res.text);
          if (v !== null) {
            actions.log(`${name(sec.who)} finished: ${sec.title}.`, sec.who);
            return v;
          }
          if (!attempt) actions.log(`${name(sec.who)} is redoing that step.`, sec.who);
        }
        throw new ApiFailure("upstream", `${name(sec.who)} couldn't finish ${sec.title.toLowerCase()}. Try again in a minute.`);
      } finally {
        window.clearInterval(timer);
      }
    };
    try {
      actions.log("Jason took the lift to floor 3 to brief Game Studio.", JASON);
      this.follow(JASON, 3);
      const part = prequel ? (prequel.part ?? 1) + 1 : undefined;
      await this.brief("milo", prequel ? `make part ${part} of ${prequel.design.title}` : "make this game with Game Studio");
      const prequelBrief = prequel
        ? JSON.stringify({ prequel: { title: prequel.design.title, pitch: prequel.design.pitch, genre: prequel.design.genre, controls: prequel.design.controls, hero: prequel.design.hero, rules: prequel.design.rules }, part })
        : "";
      const design = await step(0, prequelBrief, (t) => {
        const d = parseGameDesign(t);
        if (!d || !prequel || !part) return d;
        // same hero, same controls; the title carries the part number
        return { ...d, title: sequelTitle(d.title, prequel.design.title, part), genre: prequel.design.genre, controls: prequel.design.controls };
      });
      const kit: Partial<GameKit> = { design };
      kit.levels = await step(1, this.gameBrief(kit), (t) => {
        const l = parseGameLevels(t);
        return l.length === GAME_LIMITS.levels ? l : null;
      });
      kit.art = await step(2, this.gameBrief(kit), parseGameArt);
      // Part 2 keeps the hero, exactly as the player knows it
      if (prequel) kit.art = withHero(kit.art, { palette: prequel.art.palette, rows: prequel.art.sprites.player });
      kit.sound = await step(3, this.gameBrief(kit), (t) => parseGameSound(t));
      const code = await step(4, this.gameBrief(kit), (t) => parseGameCode(t));
      const full: GameKit = { design, levels: kit.levels, art: kit.art, sound: kit.sound, code, runs: [], remixes: 0, ...(prequel ? { part, prequel: prequel.design.title } : {}) };
      // Lena plays it for real, on the TV
      await this.handOff("milo", "lena", "Game ready to test");
      this.work("lena", "Playtesting…");
      actions.log(`Lena is playtesting ${design.title}.`, "lena");
      this.playtestTv(design.title, "Lena is playing", PLAYTEST_NAMES.map((n) => ({ name: n, pass: null })));
      const checks = await runPlaytest(full);
      full.runs.push({ checks, at: Date.now(), after: "" });
      const sc = gameScore(full.runs[0]);
      this.playtestTv(design.title, `${sc.pass} of ${sc.total} passed`, checks);
      actions.log(`${design.title} passed ${sc.pass} of ${sc.total} playtest checks.${sc.pass < sc.total ? " The failures can go to Milo from the result." : ""}`, "lena");
      this.scene.setWorking("lena", false);
      await this.handOff("lena", "milo", "Playtest done");
      this.scene.setStatus("milo", "Taking the game down to Jason", "walk");
      if (this.scene.getFloor() === 3) this.follow("milo", 1);
      await this.report("milo");
      const md = `# Game: ${design.title}\n\n*Made by Game Studio on floor 3: Milo (design and code), Harper (levels), Celeste (pixel art), Ezra (sound) and Lena (playtest). ${prequel ? `Part ${part}, after ${prequel.design.title}.` : "An original game:"} Play it above, then publish it or remix the rules.*\n\n${gameMarkdown(full)}`;
      this.finish({ title: `Game: ${design.title}`, markdown: md, task, mode, extra: { kind: "game", task, kit: full, token, tokenExp: Date.now() + GAME_LIMITS.ttlSeconds * 1000 - 60_000 } }, [...GAME_IDS]);
      window.setTimeout(() => this.scene.setPlaytest(null), 20_000);
    } catch (err) {
      this.scene.setPlaytest(null);
      this.fail(err);
    } finally {
      window.clearInterval(timer);
      this.end();
    }
  }

  /** Milo changes the script (fixes Lena's failed checks, or a remix of the rules), then Lena plays it again. */
  async gameChange(resultId: string, change: string, kind: "fix" | "remix") {
    const r = useStore.getState().results.find((x) => x.id === resultId);
    if (!r || r.extra?.kind !== "game") return;
    const ex = r.extra;
    const kit = ex.kit;
    const owner = useStore.getState().quota?.owner ?? false;
    if (!ex.token || (ex.tokenExp ?? 0) < Date.now()) return actions.toast("This Game Studio session has ended. Download the game to keep it, or make a new one.");
    const fixes = kit.runs.filter((x) => x.after.startsWith("Fix")).length;
    if (!owner && kind === "fix" && fixes >= GAME_LIMITS.fixes) return actions.toast(`That's all ${GAME_LIMITS.fixes} fixes for this game.`);
    if (!owner && kind === "remix" && kit.remixes >= GAME_LIMITS.remixes) return actions.toast(`That's all ${GAME_LIMITS.remixes} remixes for this game.`);
    const s = useStore.getState();
    if (s.running || s.meeting) return actions.toast("The team is busy. Try again in a moment.");
    useStore.setState({ running: true });
    for (const id of ["milo", "lena"] as const) this.claim(id);
    try {
      this.follow("milo", 3);
      if (kind === "fix") {
        await this.handOff("lena", "milo", "Bugs to fix");
        actions.log("Lena sent her failed checks to Milo.", "lena");
      } else actions.log(`You asked Milo: “${change.length > 80 ? `${change.slice(0, 79)}…` : change}”`, "milo");
      this.work("milo", kind === "fix" ? "Fixing the game…" : "Changing the rules…");
      const res = await api.gameCode({ token: ex.token, task: ex.task, brief: this.gameBrief(kit), code: kit.code, change });
      actions.noteMode(res.mode);
      const next: GameKit = { ...kit, code: res.code, remixes: kit.remixes + (kind === "remix" ? 1 : 0) };
      await this.handOff("milo", "lena", "New version");
      this.work("lena", "Playtesting again…");
      this.playtestTv(kit.design.title, "Lena is playing again", PLAYTEST_NAMES.map((n) => ({ name: n, pass: null })));
      const checks = await runPlaytest(next);
      next.runs = [...kit.runs, { checks, at: Date.now(), after: kind === "fix" ? "Fix" : `Remix: ${change.slice(0, 120)}` }];
      const sc = gameScore(next.runs[next.runs.length - 1]);
      this.playtestTv(kit.design.title, `${sc.pass} of ${sc.total} passed`, checks);
      actions.log(`${kit.design.title} now passes ${sc.pass} of ${sc.total} playtest checks.`, "lena");
      actions.updateExtra(resultId, { ...ex, kit: next });
      actions.updateResult(resultId, r.markdown.replace(/\n## [\s\S]*$/, "") + "\n\n" + gameMarkdown(next));
      this.scene.setStatus("lena", `${sc.pass} of ${sc.total} passed`, "work", 5000);
      if (sc.pass === sc.total) this.scene.cheer(["milo", "lena"]);
      window.setTimeout(() => this.scene.setPlaytest(null), 20_000);
    } catch (err) {
      this.scene.setPlaytest(null);
      if (err instanceof ApiFailure && err.code === "token") actions.toast("This Game Studio session has ended. Download the game to keep it, or make a new one.");
      else this.fail(err);
    } finally {
      useStore.setState({ running: false });
      for (const id of ["milo", "lena"] as const) {
        this.scene.setWorking(id, false);
        this.scene.setBusy(id, false);
        this.involved.delete(id);
      }
    }
  }

  // ------------------------------------------------------------------------------------------
  // The sales desk: Diego finds target companies on the web and drafts outreach to each one's team,
  // for you to approve and send yourself. Companies only: never a person's name or contact details.
  async sales(task: string, context?: string) {
    const token = await this.begin(task, "doc", `Target companies: ${task}`);
    if (!token) return;
    try {
      const short = shortTitle(task);
      await this.brief("diego", "find companies that fit and draft the outreach");
      this.work("diego", "Searching for companies…");
      const t = window.setTimeout(() => this.work("diego", "Writing the outreach drafts…"), 9000);
      const res = await api.salesDesk({ token, task, context: withProfile(context, 9000) }).finally(() => window.clearTimeout(t));
      actions.noteMode(res.mode);
      const list = parseProspects(res.text, res.sources);
      if (!list.length) throw new ApiFailure("upstream", "Diego didn't find companies that fit. Describe your ideal customer more concretely (what they do, where, how big) and try again.");
      const brief = String(trustJson(res.text)?.brief ?? "").slice(0, 200);
      actions.log(`Diego found ${list.length} target companies${res.sources.length ? ` from ${res.sources.length} web sources` : ""}.`, "diego");
      await this.report("diego");
      const md = `# Target companies: ${short}\n\n*From the sales desk: Diego found these companies on the web and drafted outreach to each one's team. Companies only, no personal contact data. Approve the drafts, then send them yourself from the company's own contact page.*\n\n${prospectsMarkdown(list, brief)}`;
      this.finish({ title: `Target companies: ${short}`, markdown: md, task, mode: res.mode, extra: { kind: "prospects", list, brief } }, ["diego"]);
    } catch (err) {
      this.fail(err);
    } finally {
      this.end();
    }
  }

  // ------------------------------------------------------------------------------------------
  // The Board of Advisors: Lukas (the investor), Chloe (the customer), Diego (the competitor) and Amara (the
  // risk officer) stress-test your idea in the meeting room, one after another; Jason gives the verdict.
  async advisors(task: string, context?: string) {
    const token = await this.begin(task, "doc", `Board: ${task}`);
    if (!token) return;
    const ids = BOARD.map((b) => b.who);
    for (const id of ids) this.claim(id);
    try {
      const short = shortTitle(task);
      actions.log("Jason called the Board of Advisors to the meeting room.", JASON);
      for (const id of [JASON, ...ids]) this.scene.setStatus(id, "Heading to the board meeting", "walk");
      await this.scene.gatherInMeetingRoom([JASON, ...ids]);
      const views: AdvisorView[] = [];
      let mode: Result["mode"] = "normal";
      for (let i = 0; i < BOARD.length; i++) {
        const b = BOARD[i];
        this.work(b.who, `${b.seat}: stress-testing…`);
        let v: AdvisorView | null = null;
        // one more try when a seat's answer can't be read
        for (let attempt = 0; attempt < 2 && !v; attempt++) {
          const res = await api.boardSeat({ token, task, context: withProfile(context, 9000), seat: i, brief: JSON.stringify(views) });
          actions.noteMode(res.mode);
          if (res.mode !== "normal") mode = res.mode;
          v = parseAdvisor(res.text, i);
        }
        this.scene.setWorking(b.who, false);
        if (!v) {
          actions.log(`${name(b.who)} passed on this one.`, b.who);
          continue;
        }
        views.push(v);
        this.scene.say(b.who, v.question || v.verdict, 4.5);
        this.scene.setStatus(b.who, `${b.seat}: ${v.score}/10`, "work", 5000);
        actions.log(`${b.seat} (${name(b.who)}): ${v.score}/10. “${v.question.slice(0, 140)}”`, b.who);
        await sleep(1500);
      }
      if (!views.length) throw new ApiFailure("upstream", "The board couldn't meet this time. Try again in a minute.");
      this.work(JASON, "Weighing the board's views…");
      const chair = await api.boardSeat({ token, task, context: withProfile(context, 9000), seat: BOARD.length, brief: JSON.stringify(views) });
      actions.noteMode(chair.mode);
      const verdict = parseBoardVerdict(chair.text) ?? { decision: "not yet" as const, summary: "The board couldn't agree on a verdict; read each seat's view below.", conditions: [], nextTests: [] };
      this.scene.setWorking(JASON, false);
      this.scene.say(JASON, verdict.decision === "go" ? "The board says go." : verdict.decision === "go with conditions" ? "Go, with conditions." : "Not yet: test these first.", 4);
      await sleep(1800);
      void this.scene.returnToDesks([JASON, ...ids]);
      const md = `# Board of Advisors: ${short}\n\n*Four seats stress-tested the idea like a skeptical investor panel: Lukas (the investor), Chloe (the customer), Diego (the competitor) and Amara (the risk officer). Jason chaired. Opinions to think with, not professional financial or legal advice.*\n\n${boardMarkdown(views, verdict)}`;
      this.finish({ title: `Board of Advisors: ${short}`, markdown: md, task, mode, extra: { kind: "board", views, verdict } }, ids);
    } catch (err) {
      void this.scene.returnToDesks([JASON, ...ids]);
      this.fail(err);
    } finally {
      this.end();
    }
  }

  // ------------------------------------------------------------------------------------------
  // Support Desk (floor 3): Jason takes the lift up to brief Iris; the kit goes desk to desk (playbook →
  // help center → inbox → policy → insights) while the queue screen fills with the sorted tickets, and
  // Iris brings it down. Every reply is a draft for the visitor's OK.
  async support(task: string, context?: string) {
    const token = await this.begin(task, "support", `Support kit: ${task}`, undefined, (visitorId, t) => api.supportStart({ visitorId, task: t, context: context?.slice(0, 16_000) }));
    if (!token) return;
    const ctx = withProfile(context, 15_000);
    let mode: Result["mode"] = "normal";
    let timer = 0;
    const kit: SupportKit = { business: shortTitle(task), sections: [], articles: [], tickets: [], macros: [] };
    try {
      actions.log("Jason took the lift to floor 3 to brief Support Desk.", JASON);
      this.follow(JASON, 3);
      await this.brief("iris", "set up customer support for this business");
      for (let i = 0; i < SUPPORT_SECTIONS.length; i++) {
        const sec = SUPPORT_SECTIONS[i];
        if (i > 0) await this.handOff(SUPPORT_SECTIONS[i - 1].who, sec.who, `${SUPPORT_SECTIONS[i - 1].title}: done`);
        if (this.job) board.update(this.job.card, { who: sec.who, col: "doing" });
        let k = 0;
        this.work(sec.who, sec.status[0]);
        window.clearInterval(timer);
        timer = window.setInterval(() => {
          k = Math.min(sec.status.length - 1, k + 1);
          this.work(sec.who, sec.status[k]);
        }, 6000);
        const brief = kit.sections.map((x) => x.markdown).join("\n\n").slice(-30_000);
        if (sec.role === "inbox") this.scene.setQueue({ name: kit.business, step: "Ruby is sorting", tests: [] });
        let res;
        try {
          res = await api.supportStep(sec.role, { token, task, context: ctx, brief });
        } catch (err) {
          if (!(err instanceof ApiFailure) || err.code !== "upstream") throw err;
          actions.log(`${name(sec.who)} is giving it another go.`, sec.who);
          res = await api.supportStep(sec.role, { token, task, context: ctx, brief });
        } finally {
          window.clearInterval(timer);
        }
        actions.noteMode(res.mode);
        if (res.mode === "demo" || (res.mode === "fallback" && mode === "normal")) mode = res.mode;
        let md = res.text;
        if (sec.role === "help") {
          kit.articles = parseArticles(res.text);
          md = `## Help center\n\n${articlesMarkdown(kit.articles)}`;
          actions.log(`Otto wrote ${kit.articles.length} help articles.`, "otto");
        } else if (sec.role === "inbox") {
          const inbox = parseInbox(res.text);
          kit.tickets = inbox.tickets;
          kit.macros = inbox.macros;
          md = `## Inbox\n\n${inboxMarkdown(kit.tickets, kit.macros) || "No customer messages were pasted, so Ruby wrote reply templates only."}`;
          // the queue screen fills with what she sorted: urgent ones first
          if (kit.tickets.length) {
            const urgent = kit.tickets.filter((t) => t.urgency === "urgent").length;
            this.scene.setQueue({ name: "Inbox", step: "", summary: `${urgent} URGENT · ${kit.tickets.length} SORTED`, marks: ["✓", "!"], tests: kit.tickets.slice(0, 8).map((t) => ({ label: t.summary, pass: t.urgency !== "urgent" })) });
          }
          actions.log(kit.tickets.length ? `Ruby sorted ${kit.tickets.length} messages and drafted a reply to each.` : `Ruby wrote ${kit.macros.length} reply templates.`, "ruby");
        }
        kit.sections.push({ role: sec.role, who: sec.who, title: sec.title, markdown: md });
        actions.log(`${name(sec.who)} finished: ${sec.title}.`, sec.who);
      }
      this.scene.setWorking("jade", false);
      await this.handOff("jade", "iris", "Insights are done");
      this.scene.setStatus("iris", "Taking the kit down to Jason", "walk");
      if (this.scene.getFloor() === 3) this.follow("iris", 1);
      await this.report("iris");
      const md = `# Support kit: ${kit.business}\n\n*Made by Support Desk on floor 3: Iris (playbook), Otto (help center), Ruby (inbox), Silas (policy) and Jade (insights). Written from what you told the team; fill in every [placeholder] and approve each reply before it goes to a customer.*\n\n${kit.sections.map((x) => x.markdown).join("\n\n")}`;
      this.finish({ title: `Support kit: ${kit.business}`, markdown: md, task, mode, extra: { kind: "support", kit, token, tokenExp: Date.now() + SUPPORT_LIMITS.ttlSeconds * 1000 - 60_000 } }, [...SUPPORT_IDS]);
      window.setTimeout(() => this.scene.setQueue(null), 25_000);
    } catch (err) {
      this.scene.setQueue(null);
      this.fail(err);
    } finally {
      window.clearInterval(timer);
      this.end();
    }
  }

  // ------------------------------------------------------------------------------------------
  // Finance Desk (floor 4): the file is read here, in the browser, and every number worked out by code. Jason
  // takes the lift up to brief Evelyn; the kit goes desk to desk (books → report → cash → invoices → tax →
  // Evelyn's one page) while the numbers screen shows the real totals. The team sees totals, categories and
  // merchant names without numbers, never a raw row.
  async finance(task: string, context?: string, sheet?: { name: string; rows: Cell[][] }) {
    let read: ReadResult | null = null;
    if (sheet) {
      try {
        read = readTransactions(sheet.rows);
      } catch (err) {
        actions.toast((err as Error).message);
        return;
      }
    }
    const token = await this.begin(task, "finance", `Finance kit: ${task}`, undefined, (visitorId, t) => api.financeStart({ visitorId, task: t, context: context?.slice(0, 16_000) }));
    if (!token) return;
    const ctx = withProfile(context, 15_000);
    let mode: Result["mode"] = "normal";
    let timer = 0;
    const kit: FinanceKit = {
      business: shortTitle(task),
      file: read && sheet ? { name: sheet.name, columns: read.columns, skipped: read.skipped } : null,
      currency: read?.currency ?? "USD",
      txns: read?.txns ?? [],
      endBalance: read?.endBalance ?? null,
      teamCats: {},
      sections: [],
      reminders: [],
      terms: "",
      tax: { region: "General", items: [], deadlines: [] },
    };
    let books: Books = buildBooks(kit.txns, kit.currency, kit.endBalance);
    let ahead: Forecast | null = null;
    const refresh = () => {
      books = buildBooks(kit.txns, kit.currency, kit.endBalance);
      ahead = kit.txns.length ? forecast(books, { salesPct: 0, costPct: 0, oneOff: 0, oneOffWeek: 0, start: kit.endBalance ?? 0 }) : null;
      if (kit.txns.length) this.scene.setFinanceScreen(financeScreen(books, ahead));
      return kit.txns.length ? factsMarkdown(books, ahead, budgetVsActual(books, defaultBudget(books))) : "";
    };
    try {
      actions.log("Jason took the lift to floor 4 to brief Finance Desk.", JASON);
      this.follow(JASON, 4);
      await this.brief("evelyn", read ? `sort out the books from ${sheet?.name}` : "do the money side of this business");
      let facts = refresh();
      if (read) actions.log(`Finance Desk read ${read.txns.length} transactions from ${sheet?.name}, in your browser${read.skipped ? ` (${read.skipped} rows skipped)` : ""}. Only totals and categories go to the team.`, "tomas");
      let tips: string[] = [];
      for (let i = 0; i < FINANCE_SECTIONS.length; i++) {
        const sec = FINANCE_SECTIONS[i];
        if (i > 0) await this.handOff(FINANCE_SECTIONS[i - 1].who, sec.who, `${FINANCE_SECTIONS[i - 1].title}: done`);
        if (this.job) board.update(this.job.card, { who: sec.who, col: "doing" });
        let k = 0;
        this.work(sec.who, sec.status[0]);
        window.clearInterval(timer);
        timer = window.setInterval(() => {
          k = Math.min(sec.status.length - 1, k + 1);
          this.work(sec.who, sec.status[k]);
        }, 6000);
        const brief = kit.sections.map((x) => x.markdown).join("\n\n").slice(-26_000);
        const body = { token, task, context: ctx, facts, brief, ...(sec.role === "books" ? { merchants: unsorted(kit.txns) } : {}) };
        let res;
        try {
          res = await api.financeStep(sec.role, body);
        } catch (err) {
          if (!(err instanceof ApiFailure) || err.code !== "upstream") throw err;
          actions.log(`${name(sec.who)} is giving it another go.`, sec.who);
          res = await api.financeStep(sec.role, body);
        } finally {
          window.clearInterval(timer);
        }
        actions.noteMode(res.mode);
        if (res.mode === "demo" || (res.mode === "fallback" && mode === "normal")) mode = res.mode;
        let md = res.text;
        if (sec.role === "books") {
          const p = parseBooks(res.text);
          kit.teamCats = p.categories;
          kit.txns = withCategories(kit.txns, kit.teamCats, {});
          facts = refresh();
          md = kit.txns.length ? `## The books\n\n${booksMarkdown(books, p.notes)}` : `## The books\n\nNo file came with the request, so there were no transactions to sort. Attach a bank or payment export (CSV or Excel) with Finance kit picked, and Tomas sorts every line.\n\n${p.notes}`;
          const n = Object.keys(kit.teamCats).length;
          actions.log(kit.txns.length ? `Tomas sorted ${kit.txns.length} transactions${n ? `, ${n} merchants by hand` : ""}.` : "Tomas looked over what you wrote.", "tomas");
        } else if (sec.role === "invoices") {
          const p = parseInvoices(res.text);
          kit.reminders = p.reminders;
          kit.terms = p.terms;
          tips = p.tips;
          md = `## Invoices and reminders\n\n${invoicesMarkdown(p.terms, p.reminders, tips)}`;
          actions.log(`Leila wrote the payment terms and ${p.reminders.length} reminders.`, "leila");
        } else if (sec.role === "tax") {
          kit.tax = parseTax(res.text);
          md = `## Tax prep\n\n${taxMarkdown(kit.tax)}`;
          actions.log(`Greta wrote ${kit.tax.items.length} checklist items${kit.tax.deadlines.length ? ` and ${kit.tax.deadlines.length} deadlines` : ""} (${kit.tax.region}).`, "greta");
        }
        kit.sections.push({ role: sec.role, who: sec.who, title: sec.title, markdown: md });
        actions.log(`${name(sec.who)} finished: ${sec.title}.`, sec.who);
      }
      this.scene.setStatus("evelyn", "Taking the kit down to Jason", "walk");
      if (this.scene.getFloor() === 4) this.follow("evelyn", 1);
      await this.report("evelyn");
      const lead = kit.sections.find((x) => x.role === "lead");
      const rest = kit.sections.filter((x) => x.role !== "lead");
      const from = kit.file ? `Worked out in your browser from ${kit.file.name} (${kit.txns.length} transactions); the team saw totals, categories and merchant names only.` : "No file came with the request: attach a bank or payment export next time for real figures.";
      const md = `# Finance kit: ${kit.business}\n\n*Made by Finance Desk on floor 4: Evelyn (lead), Tomas (books), Caleb (report), Malik (cash flow), Leila (invoices) and Greta (tax prep). ${from} General information, not tax or investment advice.*\n\n${[lead, ...rest].filter(Boolean).map((x) => x!.markdown).join("\n\n")}`;
      this.finish({ title: `Finance kit: ${kit.business}`, markdown: md, task, mode, extra: { kind: "finance", kit, token, tokenExp: Date.now() + FINANCE_LIMITS.ttlSeconds * 1000 - 60_000 } }, [...FINANCE_IDS]);
    } catch (err) {
      this.fail(err);
    } finally {
      window.clearInterval(timer);
      this.end();
    }
  }

  // ------------------------------------------------------------------------------------------
  // People Desk (floor 4): Jason takes the lift up to brief Audrey; the kit goes desk to desk (job post →
  // interview kit → offer letter → onboarding → handbook → reviews → Audrey's one page) while the pipeline
  // screen fills in. CVs are screened afterwards from the kit (peopleScreen), with personal details taken out
  // in the browser first.
  async people(task: string, context?: string) {
    const token = await this.begin(task, "people", `People kit: ${task}`, undefined, (visitorId, t) => api.peopleStart({ visitorId, task: t, context: context?.slice(0, 16_000) }));
    if (!token) return;
    const ctx = withProfile(context, 15_000);
    let mode: Result["mode"] = "normal";
    let timer = 0;
    const kit: PeopleKit = { business: shortTitle(task), role: shortTitle(task), job: null, interview: null, offer: null, onboarding: null, handbook: "", reviews: null, sections: [], candidates: [] };
    try {
      actions.log("Jason took the lift to floor 4 to brief People Desk.", JASON);
      this.follow(JASON, 4);
      await this.brief("audrey", "plan this hire and set the team up for it");
      this.scene.setPeopleScreen(peopleScreen(kit, 0));
      for (let i = 0; i < PEOPLE_SECTIONS.length; i++) {
        const sec = PEOPLE_SECTIONS[i];
        if (i > 0 && PEOPLE_SECTIONS[i - 1].who !== sec.who) await this.handOff(PEOPLE_SECTIONS[i - 1].who, sec.who, `${PEOPLE_SECTIONS[i - 1].title}: done`);
        if (this.job) board.update(this.job.card, { who: sec.who, col: "doing" });
        let k = 0;
        this.work(sec.who, sec.status[0]);
        window.clearInterval(timer);
        timer = window.setInterval(() => {
          k = Math.min(sec.status.length - 1, k + 1);
          this.work(sec.who, sec.status[k]);
        }, 6000);
        const brief = kit.sections.map((x) => x.markdown).join("\n\n").slice(-PEOPLE_LIMITS.maxBrief + 2000);
        const body = { token, task, context: ctx, brief };
        let res;
        try {
          res = await api.peopleStep(sec.role, body);
        } catch (err) {
          if (!(err instanceof ApiFailure) || err.code !== "upstream") throw err;
          actions.log(`${name(sec.who)} is giving it another go.`, sec.who);
          res = await api.peopleStep(sec.role, body);
        } finally {
          window.clearInterval(timer);
        }
        actions.noteMode(res.mode);
        if (res.mode === "demo" || (res.mode === "fallback" && mode === "normal")) mode = res.mode;
        let md = res.text;
        if (sec.role === "job") {
          kit.job = parseJob(res.text);
          if (kit.job) kit.role = kit.job.title;
          md = `## Job post\n\n${kit.job ? jobMarkdown(kit.job) : res.text}`;
          this.scene.setPeopleScreen(peopleScreen(kit, 1));
          actions.log(kit.job ? `Julian wrote the job post for ${kit.job.title}.` : "Julian wrote the job post.", "julian");
        } else if (sec.role === "interview") {
          kit.interview = parseInterview(res.text);
          md = `## Interview kit\n\n${kit.interview ? interviewMarkdown(kit.interview) : res.text}`;
          if (kit.interview) actions.log(`Mira planned ${kit.interview.stages.length} interview stages and a ${kit.interview.scorecard.length}-point scorecard.`, "mira");
        } else if (sec.role === "offer") {
          kit.offer = parseOffer(res.text);
          md = `## Offer letter\n\n${kit.offer ? offerMarkdown(kit.offer) : res.text}`;
          this.scene.setPeopleScreen(peopleScreen(kit, 3));
        } else if (sec.role === "onboarding") {
          kit.onboarding = parseOnboarding(res.text);
          md = `## Onboarding\n\n${kit.onboarding ? onboardingMarkdown(kit.onboarding) : res.text}`;
        } else if (sec.role === "handbook") {
          kit.handbook = res.text.replace(/^##\s*Team handbook\s*/i, "").trim();
          md = `## Team handbook\n\n${kit.handbook}`;
        } else if (sec.role === "reviews") {
          kit.reviews = parseReviews(res.text);
          md = `## Reviews and growth\n\n${kit.reviews ? reviewsMarkdown(kit.reviews) : res.text}`;
        }
        kit.sections.push({ role: sec.role, who: sec.who, title: sec.title, markdown: md });
        actions.log(`${name(sec.who)} finished: ${sec.title}.`, sec.who);
      }
      this.scene.setStatus("audrey", "Taking the kit down to Jason", "walk");
      if (this.scene.getFloor() === 4) this.follow("audrey", 1);
      await this.report("audrey");
      const lead = kit.sections.find((x) => x.role === "lead");
      const rest = kit.sections.filter((x) => x.role !== "lead");
      const md = `# People kit: ${kit.role}\n\n*Made by People Desk on floor 4: Audrey (lead), Julian (job post), Mira (interviews), Talia (offer letter and handbook), Rowan (onboarding) and Ansel (reviews). Fill in every [placeholder]. Screen CVs in the CVs tab: names and contacts are taken out in your browser first. General information, not legal advice.*\n\n${[lead, ...rest].filter(Boolean).map((x) => x!.markdown).join("\n\n")}`;
      this.finish({ title: `People kit: ${kit.role}`, markdown: md, task, mode, extra: { kind: "people", kit, token, tokenExp: Date.now() + PEOPLE_LIMITS.ttlSeconds * 1000 - 60_000 } }, [...PEOPLE_IDS]);
    } catch (err) {
      this.fail(err);
    } finally {
      window.clearInterval(timer);
      this.end();
    }
  }

  /** Julian screens CVs (personal details already taken out in the browser) against Mira's scorecard, four at a
   *  time; the weighted totals and the ranking are worked out here, in code. */
  async peopleScreen(resultId: string, candidates: Candidate[]) {
    const r = useStore.getState().results.find((x) => x.id === resultId);
    const ex = r?.extra;
    if (!r || ex?.kind !== "people") return;
    if (!candidates.length) return actions.toast("Add one or more CVs first (PDF, Word or text).");
    if (!ex.token || (ex.tokenExp ?? 0) < Date.now()) return actions.toast("This People Desk session has ended. Ask the desk for a new kit to screen more CVs.");
    const st = useStore.getState();
    if (st.running || st.meeting) return actions.toast("The team is busy. Try again in a moment.");
    useStore.setState({ running: true });
    this.claim("julian");
    const card = ex.kit.interview?.scorecard.length ? ex.kit.interview.scorecard : fallbackScorecard(ex.kit.job);
    const criteria = card.map((c) => ({ name: c.criterion, weight: c.weight }));
    const role = ex.kit.job ? jobMarkdown(ex.kit.job).slice(0, 6000) : ex.kit.role;
    let done = [...ex.kit.candidates.filter((c) => !candidates.some((n) => n.id === c.id))];
    try {
      this.follow("julian", 4);
      this.work("julian", `Reading ${candidates.length} CV${candidates.length === 1 ? "" : "s"}…`);
      actions.log(`Julian got ${candidates.length} CV${candidates.length === 1 ? "" : "s"} to screen, with names and contacts taken out in your browser.`, "julian");
      let scoredNow = 0;
      for (let i = 0; i < candidates.length; i += PEOPLE_LIMITS.cvBatch) {
        const batch = candidates.slice(i, i + PEOPLE_LIMITS.cvBatch);
        this.work("julian", `Scoring candidate${batch.length > 1 ? "s" : ""} ${batch.map((c) => c.id).join(", ")}…`);
        const res = await api.peopleScreen({ token: ex.token, role, criteria, candidates: batch.map((c) => ({ id: c.id, text: c.text })) });
        actions.noteMode(res.mode);
        const got = parseScreen(res.text, criteria.map((c) => c.name));
        for (const c of batch) {
          const g = got.find((x) => x.id === c.id);
          done.push(g ? { ...c, scores: g.scores, total: weightedScore(g.scores, card), summary: g.summary, strengths: g.strengths, gaps: g.gaps, ask: g.ask } : c);
          if (g) scoredNow++;
        }
        done = rankCandidates(done);
        const cur = useStore.getState().results.find((x) => x.id === resultId)?.extra;
        if (cur?.kind !== "people") return;
        const kit = { ...cur.kit, candidates: done };
        actions.updateExtra(resultId, { ...cur, kit });
        this.scene.setPeopleScreen(peopleScreen(kit, 2));
      }
      const top = done[0];
      actions.log(`Julian scored ${scoredNow} CV${scoredNow === 1 ? "" : "s"}${top?.total != null ? `. Top so far: Candidate ${top.id} (${top.file}) at ${top.total}/100` : ""}.`, "julian");
      actions.toast(scoredNow ? `Julian scored ${scoredNow} CV${scoredNow === 1 ? "" : "s"}. The ranking is in the CVs tab.` : "Julian couldn't score those CVs. Try again, or with fewer at once.");
    } catch (err) {
      if (err instanceof ApiFailure && err.code === "token") actions.toast("This People Desk session has run out of steps. Ask the desk for a new kit to screen more CVs.");
      else this.fail(err);
    } finally {
      useStore.setState({ running: false });
      this.scene.setWorking("julian", false);
      this.scene.setBusy("julian", false);
      this.involved.delete("julian");
    }
  }

  // ------------------------------------------------------------------------------------------
  // Legal Desk (floor 4, the old boardroom): Jason takes the lift up to brief Simone; the kit goes desk to desk
  // (Declan's contract → Lorenzo's terms and privacy → Adele's name check → Wesley's letter → Simone's one page)
  // while the contract screen fills in. A contract the visitor was sent is cut down in the browser first (party
  // names, signatures, contacts, account numbers out); Naomi reviews it before Simone writes her page, and her
  // quotes are checked against the contract here. More contracts can be reviewed from the kit (legalReview).
  async legal(task: string, doc?: { file: string; raw: string }) {
    let sent: ContractDoc | null = null;
    if (doc) {
      const { text, removed } = redactContract(doc.raw);
      if (text.length >= 200) sent = { file: doc.file, text: text.slice(0, LEGAL_LIMITS.docChars), removed };
      else actions.toast(`${doc.file} has almost no text (a scanned contract can't be read yet), so Legal Desk will work from what you wrote.`);
    }
    const context = sent ? `A contract the visitor was sent, with party names, contacts and numbers taken out:\n${sent.text}`.slice(0, 16_000) : undefined;
    const token = await this.begin(task, "legal", `Legal kit: ${task}`, undefined, (visitorId, t) => api.legalStart({ visitorId, task: t, context }));
    if (!token) return;
    const ctx = withProfile(context, 15_000);
    let mode: Result["mode"] = "normal";
    let timer = 0;
    const kit: LegalKit = { business: shortTitle(task), need: shortTitle(task), contract: null, terms: null, brand: null, letter: null, sections: [], docs: [] };
    let reviewMd = "";
    const step = async (who: EmployeeId, status: string[], call: () => Promise<{ text: string; mode: Result["mode"] }>) => {
      let k = 0;
      this.work(who, status[0]);
      window.clearInterval(timer);
      timer = window.setInterval(() => {
        k = Math.min(status.length - 1, k + 1);
        this.work(who, status[k]);
      }, 6000);
      try {
        try {
          return await call();
        } catch (err) {
          if (!(err instanceof ApiFailure) || err.code !== "upstream") throw err;
          actions.log(`${name(who)} is giving it another go.`, who);
          return await call();
        }
      } finally {
        window.clearInterval(timer);
      }
    };
    try {
      actions.log("Jason took the lift to floor 4 to brief Legal Desk.", JASON);
      this.follow(JASON, 4);
      await this.brief("simone", sent ? "draft what this deal needs and have Naomi read the contract they were sent" : "draft what this deal needs");
      this.scene.setLegalScreen(legalScreen(kit, 0));
      let prev: EmployeeId = "simone";
      for (let i = 0; i < LEGAL_SECTIONS.length; i++) {
        const sec = LEGAL_SECTIONS[i];
        if (sec.role === "lead" && sent) {
          // Naomi reads the contract they were sent before Simone writes her page
          await this.handOff(prev, "naomi", `Here's the contract they were sent (${sent.removed} names and numbers taken out)`);
          if (this.job) board.update(this.job.card, { who: "naomi", col: "doing" });
          const res = await step("naomi", ["Reading it clause by clause…", "Marking what to push back on…", "Copying the exact words…"], () => api.legalReview({ token, side: task.slice(0, 1200), text: sent!.text }));
          actions.noteMode(res.mode);
          if (res.mode === "demo" || (res.mode === "fallback" && mode === "normal")) mode = res.mode;
          const review = parseReview(res.text);
          if (review) {
            const checked = checkQuotes(review, sent.text);
            kit.docs.push({ ...sent, review: checked });
            const n = levelCounts(checked);
            reviewMd = `## Contract review: ${sent.file}\n\n${reviewMarkdown({ ...checked, clauses: sortClauses(checked.clauses) })}`;
            actions.log(`Naomi read ${sent.file}: ${n.red} to push back on, ${n.amber} to ask about, ${n.green} fine.`, "naomi");
          } else {
            kit.docs.push(sent);
            actions.log(`Naomi couldn't finish reading ${sent.file}. You can review it again from the kit.`, "naomi");
          }
          this.scene.setLegalScreen(legalScreen(kit, 0));
          prev = "naomi";
        }
        if (prev !== sec.who) await this.handOff(prev, sec.who, i > 0 ? `${LEGAL_SECTIONS[i - 1].title}: done` : "your part");
        prev = sec.who;
        if (this.job) board.update(this.job.card, { who: sec.who, col: "doing" });
        if (!kit.docs.length) this.scene.setLegalScreen(legalScreen(kit, i));
        const brief = [...kit.sections.map((x) => x.markdown), reviewMd].filter(Boolean).join("\n\n").slice(-LEGAL_LIMITS.maxBrief + 2000);
        const res = await step(sec.who, sec.status, () => api.legalStep(sec.role, { token, task, context: ctx, brief }));
        actions.noteMode(res.mode);
        if (res.mode === "demo" || (res.mode === "fallback" && mode === "normal")) mode = res.mode;
        let md = res.text;
        if (sec.role === "contract") {
          kit.contract = parseContract(res.text);
          md = `## The contract\n\n${kit.contract ? contractMarkdown(kit.contract) : res.text}`;
          if (kit.contract) actions.log(`Declan drafted the ${kit.contract.kind || "contract"}, with a blank for every detail nobody gave.`, "declan");
        } else if (sec.role === "terms") {
          kit.terms = parseTerms(res.text);
          md = `## Terms and privacy\n\n${kit.terms ? termsMarkdown(kit.terms) : res.text}`;
        } else if (sec.role === "brand") {
          kit.brand = parseBrand(res.text);
          md = `## Name and ownership\n\n${kit.brand ? brandMarkdown(kit.brand) : res.text}`;
        } else if (sec.role === "letter") {
          kit.letter = parseLetter(res.text);
          md = `## The letter\n\n${kit.letter ? letterMarkdown(kit.letter) : res.text}`;
        } else {
          md = /^##\s/.test(res.text.trim()) ? res.text.trim() : `## The deal in one page\n\n${res.text.trim()}`;
        }
        kit.sections.push({ role: sec.role, who: sec.who, title: sec.title, markdown: md });
        if (kit.contract && !kit.docs.length) kit.need = kit.contract.title || kit.need;
        actions.log(`${name(sec.who)} finished: ${sec.title}.`, sec.who);
      }
      if (!kit.docs.length) this.scene.setLegalScreen(legalScreen(kit, -1));
      this.scene.setStatus("simone", "Taking the kit down to Jason", "walk");
      if (this.scene.getFloor() === 4) this.follow("simone", 1);
      await this.report("simone");
      const lead = kit.sections.find((x) => x.role === "lead");
      const rest = kit.sections.filter((x) => x.role !== "lead");
      const title = `Legal kit: ${kit.business}`;
      const md = `# ${title}\n\n*Made by Legal Desk on floor 4: Simone (lead), Declan (contract), ${sent ? "Naomi (review), " : ""}Lorenzo (terms and privacy), Adele (name and ownership) and Wesley (letter). Fill in every [placeholder]. ${sent ? `Names, contacts and numbers were taken out of ${sent.file} in your browser before Naomi read it, and her quotes were checked against it. ` : ""}Review more contracts in the Review tab. General information, not legal advice: have a lawyer where you are check before anything is signed or sent.*\n\n${[lead?.markdown, reviewMd, ...rest.map((x) => x.markdown)].filter(Boolean).join("\n\n")}`;
      this.finish({ title, markdown: md, task, mode, extra: { kind: "legal", kit, token, tokenExp: Date.now() + LEGAL_LIMITS.ttlSeconds * 1000 - 60_000 } }, [...LEGAL_IDS].filter((id) => id !== "naomi" || !!sent));
    } catch (err) {
      this.fail(err);
    } finally {
      window.clearInterval(timer);
      this.end();
    }
  }

  /** Naomi reviews a contract from the kit (already cut down in the browser), clause by clause; her quotes are
   *  checked against the contract here, and the key dates (the notice deadline worked out in code) go on the screen. */
  async legalReview(resultId: string, doc: ContractDoc) {
    const r = useStore.getState().results.find((x) => x.id === resultId);
    const ex = r?.extra;
    if (!r || ex?.kind !== "legal") return;
    if (!ex.token || (ex.tokenExp ?? 0) < Date.now()) return actions.toast("This Legal Desk session has ended. Ask the desk for a new kit to review more contracts.");
    if (ex.kit.docs.filter((d) => d.review).length >= LEGAL_LIMITS.docs) return actions.toast(`Up to ${LEGAL_LIMITS.docs} contracts per kit.`);
    const st = useStore.getState();
    if (st.running || st.meeting) return actions.toast("The team is busy. Try again in a moment.");
    useStore.setState({ running: true });
    this.claim("naomi");
    try {
      this.follow("naomi", 4);
      this.work("naomi", `Reading ${doc.file}…`);
      actions.log(`Naomi got ${doc.file} to review, with ${doc.removed} names, contacts and numbers taken out in your browser.`, "naomi");
      const res = await api.legalReview({ token: ex.token, side: (r.task ?? ex.kit.need).slice(0, 1200), text: doc.text });
      actions.noteMode(res.mode);
      const review = parseReview(res.text);
      if (!review) return actions.toast("Naomi couldn't read that one. Try again, or with a shorter contract.");
      const checked = checkQuotes(review, doc.text);
      const cur = useStore.getState().results.find((x) => x.id === resultId)?.extra;
      if (cur?.kind !== "legal") return;
      const kit = { ...cur.kit, docs: [...cur.kit.docs.filter((d) => d.file !== doc.file), { ...doc, review: checked }] };
      actions.updateExtra(resultId, { ...cur, kit });
      this.scene.setLegalScreen(legalScreen(kit, 0));
      const n = levelCounts(checked);
      const lost = checked.clauses.filter((c) => c.quote && !c.found).length;
      actions.log(`Naomi read ${doc.file}: ${n.red} to push back on, ${n.amber} to ask about, ${n.green} fine.${lost ? ` ${lost} quote${lost === 1 ? "" : "s"} couldn't be found in the contract word for word.` : ""}`, "naomi");
      actions.toast(`Naomi reviewed ${doc.file}: ${n.red} red, ${n.amber} amber, ${n.green} green.`);
    } catch (err) {
      if (err instanceof ApiFailure && err.code === "token") actions.toast("This Legal Desk session has run out of steps. Ask the desk for a new kit to review more contracts.");
      else this.fail(err);
    } finally {
      useStore.setState({ running: false });
      this.scene.setWorking("naomi", false);
      this.scene.setBusy("naomi", false);
      this.involved.delete("naomi");
    }
  }

  // ------------------------------------------------------------------------------------------
  // Podcast Studio (floor 5): Jason takes the lift up to brief Quinn; Quinn finds the one idea and hands it to
  // Jude, who writes the script for two hosts; Nina and Max record it a batch of lines at a time while the on-air
  // screen fills in; Bea paints the cover (one of the visitor's images; a show that has one keeps it); Wren puts
  // the episode together and it goes up on the visitor's show with its feed; Quinn takes it down to Jason.
  // Level 2: a link in the request (or an attached PDF) is what the episode is made from; with "you're the guest"
  // Jude writes the questions, the booth opens, and the visitor's answers go in between the hosts' lines (the
  // hosts answer what was really said); a new show gets a season of eight, and the next episode follows it.
  async podcast(task: string, context?: string, file?: { name: string; text: string }) {
    const pick = useShows.getState().pick;
    const saved = pick ? useShows.getState().shows.find((x) => x.id === pick) : undefined;
    const asGuest = useBooth.getState().wanted;
    const link = file ? null : linkIn(task);
    const token = await this.begin(task, "podcast", `Podcast episode: ${task}`, undefined, (visitorId, t) => api.podcastStart({ visitorId, task: t }));
    if (!token) return;
    let mode: Result["mode"] = "normal";
    let timer = 0;
    const step = async <T,>(who: EmployeeId, status: string[], call: () => Promise<T>): Promise<T> => {
      let k = 0;
      this.work(who, status[0]);
      window.clearInterval(timer);
      timer = window.setInterval(() => {
        k = Math.min(status.length - 1, k + 1);
        this.work(who, status[k]);
      }, 6000);
      try {
        try {
          return await call();
        } catch (err) {
          if (!(err instanceof ApiFailure) || err.code !== "upstream") throw err;
          actions.log(`${name(who)} is giving it another go.`, who);
          return await call();
        }
      } finally {
        window.clearInterval(timer);
      }
    };
    const screen = (p: PodcastPlan | null, episode: string, done: number): PodcastScreenState => ({
      show: p?.show.title ?? saved?.title ?? "New show",
      episode,
      bars: p ? p.lines.map((l) => Math.min(1, 0.25 + l.text.length / 320)) : [],
      done,
    });
    try {
      // the show this joins: its title, description, past episodes, the last one and its season plan, from its page
      let show: { title: string; about: string; past: string[]; last?: { title: string; description: string }; season?: SeasonItem[] } | undefined;
      let showHasCover = false;
      let showHasSeason = false;
      if (saved) {
        const info = (await fetch(`/api/podcast/show/${saved.id}`)
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null)) as { title: string; about: string; hasCover: boolean; season?: SeasonItem[]; episodes: { title: string; description?: string }[] } | null;
        if (info) {
          const last = info.episodes[0];
          show = { title: info.title, about: info.about, past: info.episodes.map((e) => e.title).slice(0, 12), ...(last ? { last: { title: last.title, description: (last.description ?? "").slice(0, 1200) } } : {}), ...(info.season?.length ? { season: info.season } : {}) };
          showHasCover = info.hasCover;
          showHasSeason = !!info.season?.length;
        } else showsUi.remove(saved.id);
      }
      const joining = show && saved ? saved : undefined;
      actions.log("Jason took the lift to floor 5 to brief Podcast Studio.", JASON);
      this.follow(JASON, 5);
      await this.brief("quinn", show ? `the next episode of “${show.title}”` : "a new show and its first episode");
      this.scene.setPodcastScreen(screen(null, "Planning the episode…", 0));
      // what the episode is made from: an attached file, or the page at the link in the request
      let source: { title: string; text: string; url?: string } | undefined = file ? { title: file.name, text: file.text.slice(0, PODCAST_LIMITS.sourceChars) } : undefined;
      if (link) {
        const page = await step("quinn", ["Reading the page…", "Finding what's worth talking about…"], () => api.podcastSource({ token, url: link }));
        source = { title: page.title, text: page.text, url: page.url };
        actions.log(`Quinn read “${page.title}” to make the episode from.`, "quinn");
      } else if (source) actions.log(`Quinn read ${source.title} to make the episode from.`, "quinn");
      else {
        this.work("quinn", show?.season ? "Checking what's next in the season…" : "Finding the one idea…");
        await sleep(2200);
      }
      const src = source ? { title: source.title, text: source.text } : undefined;

      // you're the guest: Jude writes the questions, the booth opens, and the answers are heard
      let guest: { name: string; answers: { q: string; text: string }[] } | undefined;
      if (asGuest) {
        await this.handOff("quinn", "jude", "We've got a guest. Questions, please");
        const qs = parseQuestions((await step("jude", ["Writing questions for you…"], () => api.podcastWrite({ token, task, stage: "questions", show, guest: { name: "Guest" }, source: src }))).text);
        if (qs.length < 2) actions.toast("Jude's questions didn't come through, so Nina and Max record this one on their own.");
        else {
          this.scene.setStatus("nina", "Waiting for you in the booth…", "work");
          this.scene.setStatus("max", "Waiting for you in the booth…", "work");
          actions.log(`Nina and Max have ${qs.length} questions for you. The booth is open.`, "nina");
          const got = await boothUi.ask(qs);
          if (!got || got.answers.length < 2) actions.log("No guest this time: Nina and Max record it on their own.", "quinn");
          else {
            const answers: { q: string; text: string }[] = [];
            for (let k = 0; k < got.answers.length; k++) {
              const a = got.answers[k];
              const heard = await step("wren", ["Cleaning up your answer…", "Levelling your voice…"], () => api.podcastGuest({ token, k, q: a.q, mp3: a.base64 }));
              answers.push({ q: a.q, text: heard.text });
            }
            guest = { name: got.name, answers };
            actions.log(`Wren has your ${answers.length} answers, ${clock(got.answers.reduce((n, a) => n + a.seconds, 0))} in all.`, "wren");
          }
        }
      } else await this.handOff("quinn", "jude", source ? "Here's what we're talking about" : "Here's the idea and the running order");
      if (this.job) board.update(this.job.card, { who: "jude", col: "doing" });
      const res = await step("jude", guest ? ["Building the interview around your answers…", "Writing Nina and Max's follow-ups…", "Reading it out loud…"] : ["Writing the cold open…", "Writing the back-and-forth…", "Reading it out loud…", "Cutting what drags…"], () =>
        api.podcastWrite({ token, task, show, context: context?.slice(0, 6000), source: src, ...(guest ? { guest: { name: guest.name, answers: guest.answers } } : {}) }),
      );
      actions.noteMode(res.mode);
      if (res.mode === "demo" || (res.mode === "fallback" && mode === "normal")) mode = res.mode;
      const plan = parsePlan(res.text, task, guest ? { name: guest.name, answers: guest.answers.map((a) => a.text) } : undefined);
      if (!plan) {
        actions.toast("Jude's script didn't come through. Please try again.");
        return;
      }
      if (show) plan.show = { ...plan.show, title: show.title, about: show.about || plan.show.about };
      if (source) plan.source = { title: source.title, ...(source.url ? { url: source.url } : {}) };
      if (showHasSeason) delete plan.season;
      const hostLines = plan.lines.filter((l) => l.who !== "guest").length;
      actions.log(`Jude wrote ${hostLines} lines for Nina and Max${guest ? ` around your ${guest.answers.length} answers` : ""}: “${plan.episode.title}”.${plan.season ? ` And a season of ${plan.season.length}.` : ""}`, "jude");
      this.scene.setPodcastScreen(screen(plan, plan.episode.title, 0));

      // Nina and Max record it, a batch at a time
      await this.handOff("jude", "nina", "The script, ready to read");
      this.claim("max");
      if (this.job) board.update(this.job.card, { who: "nina", col: "doing" });
      const secs: number[] = [];
      for (let i = 0; i < plan.lines.length; i += PODCAST_LIMITS.batch) {
        const batch = plan.lines.slice(i, i + PODCAST_LIMITS.batch).map((l) => (l.who === "guest" ? { who: "guest" as const, k: l.k ?? 0 } : { who: l.who, text: l.text }));
        this.work("max", "On the mic…");
        const v = await step("nina", ["On the mic…", "Another take…", "Keeping the energy up…"], () => api.podcastVoice({ token, from: i, lines: batch }));
        secs.push(...v.secs);
        this.scene.setPodcastScreen(screen(plan, plan.episode.title, Math.min(0.999, (i + batch.length) / plan.lines.length)));
        actions.log(`Nina and Max recorded lines ${i + 1}–${i + batch.length} of ${plan.lines.length}.`, "nina");
      }
      this.scene.setWorking("nina", false);
      this.scene.setWorking("max", false);

      // Bea's cover (a show that already has one keeps it)
      let cover: { dataUrl: string; sig: string } | undefined;
      let coverNote: string | undefined;
      if (!showHasCover) {
        await this.handOff("max", "bea", "Recorded. Over to the cover");
        const prompt = plan.cover.prompt || `A bold, simple podcast cover illustration that reads at thumbnail size, warm colours, the title "${plan.show.title}" in big clean letters, no people, no logos, no other text.`;
        const out = await step("bea", ["Sketching the cover…", "Making the title read small…", "Picking the colours…"], () => paint(prompt, "cover", "high"));
        if (out.ok && out.image.sig && /^data:image\/(jpeg|png);/.test(out.image.dataUrl)) {
          cover = { dataUrl: out.image.dataUrl, sig: out.image.sig };
          actions.log("Bea painted the cover.", "bea");
        } else {
          coverNote = !out.ok && out.reason === "quota" ? "Bea paints the cover with one of your daily images, and today's are used. Paint it from the kit tomorrow." : !out.ok && out.reason === "refused" ? "Bea couldn't paint that cover. Paint another from the kit." : "Bea couldn't finish the cover. Paint it again from the kit.";
          actions.log(`No cover yet: ${coverNote}`, "bea");
        }
        await this.handOff("bea", "wren", cover ? "The cover's done" : "No cover yet, go ahead");
      } else await this.handOff("max", "wren", "Recorded. It's yours");

      // Wren puts it together and it goes up on the show
      if (this.job) board.update(this.job.card, { who: "wren", col: "doing" });
      const visitorId = useStore.getState().visitorId;
      const pub = await step("wren", ["Setting the levels…", "Laying in the music…", "Placing the chapters…", "Putting it on the feed…"], () =>
        api.podcastPublish({
          token,
          visitorId,
          count: plan.lines.length,
          show: joining ? { id: joining.id, key: joining.key, title: plan.show.title, about: plan.show.about, category: plan.show.category } : { title: plan.show.title, about: plan.show.about, category: plan.show.category },
          episode: { title: plan.episode.title, description: plan.episode.description, notes: plan.notes },
          segments: plan.segments,
          cover,
          ...(plan.guest ? { guestName: plan.guest.name } : {}),
          ...(plan.season ? { season: plan.season } : {}),
        }),
      );
      const { key, ...published } = pub;
      if (key) showsUi.save({ id: pub.showId, key, title: plan.show.title });
      showsUi.pick(pub.showId);
      this.scene.setPodcastScreen(screen(plan, plan.episode.title, 1));
      actions.log(`Wren put “${plan.episode.title}” on ${joining ? "the show" : "a new show"}: ${clock(pub.seconds)} long, ${pub.chapters.length} chapters, with its RSS feed.`, "wren");

      this.scene.setStatus("quinn", "Taking the episode down to Jason", "walk");
      if (this.scene.getFloor() === 5) this.follow("quinn", 1);
      await this.report("quinn");
      const kit: PodcastKit = { plan, show: { id: pub.showId, title: plan.show.title, about: plan.show.about, category: plan.show.category, isNew: !joining }, secs, published, ...(coverNote ? { coverNote } : {}) };
      this.finish({ title: `Podcast: ${plan.episode.title}`, markdown: podcastMarkdown(kit), task, mode, extra: { kind: "podcast", kit } }, [...PODCAST_IDS].filter((id) => id !== "bea" || !showHasCover));
    } catch (err) {
      this.fail(err);
    } finally {
      window.clearInterval(timer);
      this.end();
    }
  }

  // ------------------------------------------------------------------------------------------
  // Events Desk (floor 5): Jason takes the lift up to brief Sloane; Sloane writes the plan and Remy times the run
  // of show (one step), then Juno writes the page and the invites, Nico the budget and who to book, and Esme the
  // thank-you and the feedback questions (one step), while the event board fills in. Sloane brings it down to Jason.
  async events(task: string, context?: string) {
    const token = await this.begin(task, "events", `Event kit: ${task}`, undefined, (visitorId, t) => api.eventsStart({ visitorId, task: t }));
    if (!token) return;
    const d = new Date();
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    let mode: Result["mode"] = "normal";
    let timer = 0;
    const step = async <T,>(who: EmployeeId, status: string[], call: () => Promise<T>): Promise<T> => {
      let k = 0;
      this.work(who, status[0]);
      window.clearInterval(timer);
      timer = window.setInterval(() => {
        k = Math.min(status.length - 1, k + 1);
        this.work(who, status[k]);
      }, 6000);
      try {
        try {
          return await call();
        } catch (err) {
          if (!(err instanceof ApiFailure) || err.code !== "upstream") throw err;
          actions.log(`${name(who)} is giving it another go.`, who);
          return await call();
        }
      } finally {
        window.clearInterval(timer);
      }
    };
    const STEPS = ["PLAN", "RUN", "PAGE", "BUDGET", "THANKS"];
    const screen = (p: EventPlan | null, done: number): EventsScreenState => ({
      name: p?.name ?? "New event",
      when: p ? whenText(p) : "Planning…",
      days: p ? daysTo(p.date, today) : null,
      going: 0,
      cap: p?.capacity ?? null,
      steps: STEPS.map((k, i) => ({ k, done: i < done })),
    });
    try {
      actions.log("Jason took the lift to floor 5 to brief Events Desk.", JASON);
      this.follow(JASON, 5);
      await this.brief("sloane", "plan the event and get it ready to run");
      this.scene.setEventsScreen(screen(null, 0));
      const pr = await step("sloane", ["Asking what a guest should leave with…", "Picking the format…", "Drafting the agenda…"], () => api.eventsStep("plan", { token, task, today, context: context?.slice(0, 6000) }));
      actions.noteMode(pr.mode);
      if (pr.mode === "demo" || (pr.mode === "fallback" && mode === "normal")) mode = pr.mode;
      const plan = parseEventPlan(pr.text, task);
      if (!plan) {
        actions.toast("Sloane's plan didn't come through. Please try again.");
        return;
      }
      actions.log(`Sloane planned “${plan.name}”: ${whenText(plan)}, ${plan.agenda.length} items on the agenda.`, "sloane");
      this.scene.setEventsScreen(screen(plan, 1));
      await this.handOff("sloane", "remy", "The agenda: time it");
      this.work("remy", "Timing the day…");
      await sleep(1800);
      actions.log(`Remy timed the run of show: ${plan.run.length} cues, from set-up to pack-down.`, "remy");
      this.scene.setEventsScreen(screen(plan, 2));
      await this.handOff("remy", "juno", "Timed. Over to the page and the invites");
      if (this.job) board.update(this.job.card, { who: "juno", col: "doing" });
      const brief = JSON.stringify({ name: plan.name, tagline: plan.tagline, goal: plan.goal, audience: plan.audience, format: plan.format, date: plan.date, start: plan.start, end: plan.end, where: plan.where, capacity: plan.capacity, agenda: plan.agenda }).slice(0, 11_000);
      const cr = await step("juno", ["Writing the event page…", "Writing the invite…", "Writing the reminder…"], () => api.eventsStep("comms", { token, task, today, brief }));
      actions.noteMode(cr.mode);
      if (cr.mode === "demo" || (cr.mode === "fallback" && mode === "normal")) mode = cr.mode;
      const comms = parseComms(cr.text);
      this.scene.setEventsScreen(screen(plan, 3));
      if (comms) {
        actions.log("Juno wrote the event page, the invite and the reminder.", "juno");
        await this.handOff("juno", "nico", "Now the budget");
        this.work("nico", "Working out the cost per guest…");
        await sleep(1500);
        const b = budgetTotals(comms.budget, plan.capacity);
        actions.log(`Nico priced ${comms.budget.length} lines: about ${new Intl.NumberFormat("en-US", { style: "currency", currency: comms.currency, maximumFractionDigits: 0 }).format(b.total)} in all${b.perGuest != null ? `, ${new Intl.NumberFormat("en-US", { style: "currency", currency: comms.currency, maximumFractionDigits: 2 }).format(b.perGuest)} a guest` : ""} (worked out in code).`, "nico");
        this.scene.setEventsScreen(screen(plan, 4));
        await this.handOff("nico", "esme", "And the follow-up");
        this.work("esme", "Writing the thank-you…");
        await sleep(1500);
        actions.log(`Esme wrote the thank-you and ${comms.feedback.length} feedback questions.`, "esme");
      } else actions.log("The page and the invites didn't come through. The plan is ready; ask Events Desk again for the rest.", "juno");
      this.scene.setEventsScreen(screen(plan, comms ? 5 : 2));
      this.scene.setStatus("sloane", "Taking the plan down to Jason", "walk");
      if (this.scene.getFloor() === 5) this.follow("sloane", 1);
      await this.report("sloane");
      const kit: EventKit = { plan, comms };
      this.finish({ title: `Event kit: ${plan.name}`, markdown: eventMarkdown(kit), task, mode, extra: { kind: "events", kit } }, [...EVENTS_IDS]);
    } catch (err) {
      this.fail(err);
    } finally {
      window.clearInterval(timer);
      this.end();
    }
  }

  // ------------------------------------------------------------------------------------------
  // Data Desk (floor 5): Jason takes the lift up to brief Marlow. Dorian's tidying and every number are worked out
  // here in the browser (the file never leaves it); Marlow and Anya read the column totals and pick the charts,
  // Oona writes the weekly note from this period against the last, and Rhea lays out the dashboard. Questions
  // afterwards go to Tariq (dataAsk), whose query runs here on the rows.
  async datadesk(task: string, sheet?: { name: string; rows: Cell[][] }) {
    if (!sheet) {
      actions.toast("Attach a CSV or Excel file with Data kit picked: Data Desk reads it in your browser.");
      return;
    }
    let read: ReturnType<typeof readTable>;
    try {
      read = readTable(sheet.rows, sheet.name);
    } catch {
      actions.toast("Data Desk couldn't read that file. Try saving it as CSV.");
      return;
    }
    if (read.table.rows.length < 2 || read.table.columns.length < 1) {
      actions.toast("That file has fewer than two rows of data after tidying.");
      return;
    }
    const token = await this.begin(task, "data", `Data kit: ${sheet.name}`, undefined, (visitorId, t) => api.dataStart({ visitorId, task: t }));
    if (!token) return;
    let mode: Result["mode"] = "normal";
    let timer = 0;
    const step = async <T,>(who: EmployeeId, status: string[], call: () => Promise<T>): Promise<T> => {
      let k = 0;
      this.work(who, status[0]);
      window.clearInterval(timer);
      timer = window.setInterval(() => {
        k = Math.min(status.length - 1, k + 1);
        this.work(who, status[k]);
      }, 6000);
      try {
        try {
          return await call();
        } catch (err) {
          if (!(err instanceof ApiFailure) || err.code !== "upstream") throw err;
          actions.log(`${name(who)} is giving it another go.`, who);
          return await call();
        }
      } finally {
        window.clearInterval(timer);
      }
    };
    const { table, cleaning } = read;
    const kit: DataKit = { name: shortTitle(task.length >= 3 && !/^a data kit from /i.test(task) ? task : sheet.name.replace(/\.[a-z0-9]+$/i, "")), file: sheet.name, table, cleaning, reading: null, charts: [], compare: null, weekly: null, asks: [] };
    try {
      actions.log("Jason took the lift to floor 5 to brief Data Desk.", JASON);
      this.follow(JASON, 5);
      await this.brief("marlow", `read ${sheet.name} and say what it means`);
      await this.handOff("marlow", "dorian", "First, tidy the file");
      this.work("dorian", "Tidying the file…");
      await sleep(1600);
      const fixed = cleaning.fixes.reduce((a, f) => a + f.n, 0);
      actions.log(fixed ? `Dorian tidied ${sheet.name} in your browser: ${cleaning.fixes.map((f) => `${f.n.toLocaleString("en-US")} ${f.what}`).join(", ")}. ${cleaning.rowsOut.toLocaleString("en-US")} rows left.` : `Dorian checked ${sheet.name} in your browser: ${cleaning.rowsOut.toLocaleString("en-US")} rows, nothing needed fixing.`, "dorian");
      const personal = table.columns.filter((c) => c.kind === "personal");
      if (personal.length) actions.log(`Dorian kept ${personal.map((c) => `“${c.name}”`).join(", ")} in your browser: ${personal.length === 1 ? "it looks" : "they look"} personal.`, "dorian");
      kit.compare = compareLast(table);
      const l2 = dataLevel2(table);
      const l2f = level2Facts(l2);
      const facts = factsForTeam(table, cleaning, kit.compare);
      const readFacts = l2f ? `${facts}\n\nWorked out in the browser:\n${l2f}` : facts;
      await this.handOff("dorian", "marlow", "Tidy. Only totals go to the team");
      if (this.job) board.update(this.job.card, { who: "marlow", col: "doing" });
      const rr = await step("marlow", ["Reading the totals…", "Asking what would change a decision…", "Picking the charts with Anya…"], () => api.dataStep("read", { token, task, facts: readFacts }));
      actions.noteMode(rr.mode);
      if (rr.mode === "demo" || (rr.mode === "fallback" && mode === "normal")) mode = rr.mode;
      kit.reading = parseReading(rr.text, table, readFacts);
      if (kit.reading?.dashTitle) kit.name = kit.reading.dashTitle;
      if (kit.reading) actions.log(`Marlow wrote ${kit.reading.findings.length} findings${kit.reading.dropped.length ? ` (and took out ${kit.reading.dropped.length} line${kit.reading.dropped.length === 1 ? "" : "s"} with a number that wasn't in the file)` : ""}.`, "marlow");
      await this.handOff("marlow", "anya", "Draw these");
      this.work("anya", "Drawing the charts…");
      const specs = [...(kit.reading?.charts ?? [])];
      for (const d of defaultCharts(table)) if (specs.length < 4 && !specs.some((x) => JSON.stringify(x.query) === JSON.stringify(d.query))) specs.push(d);
      kit.charts = specs.map((sp) => ({ ...sp, answer: runQuery(table, sp.query) })).filter((c) => !c.answer.error && c.answer.rows.length).slice(0, DATADESK_LIMITS.charts);
      await sleep(1500);
      actions.log(`Anya drew ${kit.charts.length} charts, every number worked out from your file in the browser.`, "anya");
      let holder: EmployeeId = "anya";
      if (kit.compare) {
        await this.handOff("anya", "oona", `And the latest ${kit.compare.period} against the last`);
        const wr = await step("oona", ["Lining up the two periods…", "Marking what went up…", "Writing the Monday note…"], () => api.dataStep("weekly", { token, task, facts: readFacts }));
        actions.noteMode(wr.mode);
        // Oona sees what the browser worked out too (who came back, the odd days), so she never says the file can't show it
        kit.weekly = parseWeekly(wr.text, readFacts);
        actions.log(`Oona compared ${kit.compare.cur.from} to ${kit.compare.cur.to} with the ${kit.compare.period} before.`, "oona");
        holder = "oona";
      } else {
        actions.log("The file has no dates over two weeks or more, so there's no week-against-week note.", "oona");
      }
      // level 2, worked out here in the browser: who came back, the odd days, the forecast and the latest whole month
      const unit = (v: number, u: { unit: DataUnit; symbol: string }) => fmtData(v, u.unit, u.symbol);
      if (l2.ret || l2.fc || l2.odd) {
        this.work("tariq", "Matching customers across the months…");
        await sleep(1200);
        if (l2.ret) actions.log(`Tariq matched ${l2.ret.customers.toLocaleString("en-US")} customers by “${l2.ret.customerCol}” in your browser: ${l2.ret.returning.toLocaleString("en-US")} (${l2.ret.returningPct}%) came back${l2.ret.returningSharePct != null ? ` and brought ${l2.ret.returningSharePct}% of ${l2.ret.measure}` : ""}.`, "tariq");
        if (l2.odd) actions.log(l2.odd.days.length ? `Dorian flagged ${l2.odd.days.length} odd day${l2.odd.days.length === 1 ? "" : "s"}, each with the rows behind ${l2.odd.days.length === 1 ? "it" : "them"}: ${l2.odd.days.slice(0, 3).map((x) => x.date).join(", ")}${l2.odd.days.length > 3 ? "…" : ""}.` : `Dorian checked ${l2.odd.checked} days against the usual for their weekday: none stood out.`, "dorian");
        if (l2.fc) actions.log(`Marlow's forecast for the next 30 days: ${unit(l2.fc.next30.total, l2.fc)}, likely between ${unit(l2.fc.next30.low, l2.fc)} and ${unit(l2.fc.next30.high, l2.fc)}.`, "marlow");
      }
      if (l2.month) {
        if (holder !== "oona") await this.handOff(holder, "oona", `And the ${l2.month.label} report`);
        else this.scene.say("oona", `Now ${l2.month.label}`, 3);
        const mf = monthFacts(l2.month, l2.ret, l2.fc, l2.odd?.days ?? []);
        const mr = await step("oona", [`Going through ${l2.month.label}…`, "Checking every figure with Marlow…", "Writing the monthly notes…"], () => api.dataStep("monthly", { token, task, facts: mf }));
        actions.noteMode(mr.mode);
        kit.monthNotes = parseMonthNotes(mr.text, mf);
        actions.log(`Oona wrote the ${l2.month.label} report: ${unit(l2.month.total, l2.month)}${l2.month.pct != null ? ` (${l2.month.pct > 0 ? "+" : ""}${l2.month.pct}% on the month before)` : ""}. The PDF and the slides are in the kit.`, "oona");
        holder = "oona";
      }
      await this.handOff(holder, "rhea", "Lay it out");
      this.work("rhea", "Laying out the dashboard…");
      await sleep(1400);
      actions.log("Rhea laid out the dashboard: publish it from the kit to share a link with totals only.", "rhea");
      this.scene.setStatus("marlow", "Taking the kit down to Jason", "walk");
      if (this.scene.getFloor() === 5) this.follow("marlow", 1);
      await this.report("marlow");
      this.finish({ title: `Data kit: ${kit.name}`, markdown: dataKitMarkdown(kit), task, mode, extra: { kind: "datadesk", kit, token, tokenExp: Date.now() + DATADESK_LIMITS.ttlSeconds * 1000 - 60_000 } }, [...DATA_IDS]);
    } catch (err) {
      this.fail(err);
    } finally {
      window.clearInterval(timer);
      this.end();
    }
  }

  /** New monthly notes from Oona (after a join, the figures change): the figures are worked out here again. */
  async dataMonthly(resultId: string) {
    const r = useStore.getState().results.find((x) => x.id === resultId);
    const ex = r?.extra;
    if (!r || ex?.kind !== "datadesk") return;
    if (!ex.token || (ex.tokenExp ?? 0) < Date.now()) return actions.toast("This Data Desk session has ended. Ask the desk for a new kit for new notes.");
    const st = useStore.getState();
    if (st.running || st.meeting) return actions.toast("The team is busy. Try again in a moment.");
    const l2 = dataLevel2(ex.kit.table);
    if (!l2.month) return actions.toast("The file needs a whole month of dates for a monthly report.");
    useStore.setState({ running: true });
    this.claim("oona");
    try {
      this.follow("oona", 5);
      this.work("oona", `Writing the ${l2.month.label} notes again…`);
      const mf = monthFacts(l2.month, l2.ret, l2.fc, l2.odd?.days ?? []);
      const res = await api.dataStep("monthly", { token: ex.token, task: r.task.length >= 3 ? r.task : "Data kit", facts: mf });
      actions.noteMode(res.mode);
      const notes = parseMonthNotes(res.text, mf);
      const cur = useStore.getState().results.find((x) => x.id === resultId)?.extra;
      if (cur?.kind !== "datadesk") return;
      actions.updateExtra(resultId, { ...cur, kit: { ...cur.kit, monthNotes: notes } });
      actions.log(`Oona wrote new notes for ${l2.month.label}.`, "oona");
    } catch (err) {
      if (err instanceof ApiFailure && err.code === "token") actions.toast("This Data Desk session has run out of steps. Ask the desk for a new kit for new notes.");
      else this.fail(err);
    } finally {
      useStore.setState({ running: false });
      this.scene.setWorking("oona", false);
      this.scene.setBusy("oona", false);
      this.involved.delete("oona");
    }
  }

  // ------------------------------------------------------------------------------------------
  // Your month: once a month ends, Evelyn closes it from the finance kit and Oona makes the monthly report again from
  // the data kit (both kits already hold the month's new files, added in the browser). The old sessions ended long
  // ago, so each desk opens a new one; every figure is worked out here, and only totals go to the team.
  async monthly(o: { business: string; month: string; financeId: string | null; dataId: string | null }): Promise<string | null> {
    const st = useStore.getState();
    const fin = st.results.find((x) => x.id === o.financeId)?.extra;
    const dat = st.results.find((x) => x.id === o.dataId)?.extra;
    const label = monthLabel(o.month);
    const books = fin?.kind === "finance" ? buildBooks(fin.kit.txns, fin.kit.currency, fin.kit.endBalance) : null;
    const canClose = !!books?.months.some((m) => m.month === o.month);
    const l2 = dat?.kind === "datadesk" ? dataLevel2(dat.kit.table) : null;
    const canReport = l2?.month?.month === o.month;
    if (!canClose && !canReport) {
      actions.toast(`Neither kit has all of ${label} in it yet. Add the month's files first.`);
      return null;
    }
    const task = `Close ${label} for ${o.business}`;
    const token = await this.begin(task, "doc", `${label}: ${o.business}`, undefined, canClose ? (visitorId, t) => api.financeStart({ visitorId, task: t }) : (visitorId, t) => api.dataStart({ visitorId, task: t }));
    if (!token) return null;
    const started = Date.now();
    let mode: Result["mode"] = "normal";
    const notes: string[] = [];
    const who: EmployeeId[] = [];
    let closeMd: string | null = null, reportMd: string | null = null, holder: EmployeeId = JASON;
    const retry = async <T,>(id: EmployeeId, call: () => Promise<T>): Promise<T> => {
      try {
        return await call();
      } catch (err) {
        if (!(err instanceof ApiFailure) || err.code !== "upstream") throw err;
        actions.log(`${name(id)} is giving it another go.`, id);
        return await call();
      }
    };
    try {
      if (canClose && fin?.kind === "finance" && books) {
        const kit = fin.kit;
        await this.brief("evelyn", `close ${label} for ${o.business}`);
        if (this.job) board.update(this.job.card, { who: "evelyn", col: "doing" });
        this.work("evelyn", `Closing ${label}…`);
        const matched = new Set(matchReceipts(kit.receipts ?? [], kit.txns).map((m) => m.row).filter((x): x is number => x !== null));
        const c = monthClose(books, o.month, { matched, invoices: kit.invoices, transfers: transfersOf(kit.txns) });
        const lead = kit.sections.find((s) => s.role === "lead")?.markdown ?? "";
        const res = await retry("evelyn", () => api.financeClose({ token, business: kit.business.slice(0, 200), figures: closeFacts(c, kit.currency), brief: lead.slice(0, 6000) }));
        actions.noteMode(res.mode);
        if (res.mode === "demo" || res.mode === "fallback") mode = res.mode;
        closeMd = closeMarkdown(c, kit.currency, res.markdown);
        const cur = useStore.getState().results.find((x) => x.id === o.financeId)?.extra;
        if (cur?.kind === "finance") actions.updateExtra(o.financeId!, { ...cur, token, tokenExp: Date.now() + FINANCE_LIMITS.ttlSeconds * 1000 - 60_000, kit: { ...cur.kit, closes: [{ month: o.month, markdown: closeMd, read: res.markdown, at: Date.now() }, ...(cur.kit.closes ?? []).filter((x) => x.month !== o.month)].slice(0, 12) } });
        actions.log(`Evelyn closed ${label}: income ${moneyShort(c.now.income, kit.currency)}, expenses ${moneyShort(c.now.expenses, kit.currency)}, net ${moneyShort(c.now.net, kit.currency)}${c.partial ? " (the bank file ends before the month does: figures so far)" : ""}. It's in the finance kit too.`, "evelyn");
        if (c.partial) notes.push(`The bank file ends on ${books.last}, before ${label} does: the close shows the figures so far.`);
        who.push("evelyn");
        holder = "evelyn";
      } else if (fin?.kind === "finance") notes.push(`The finance kit has no ${label} transactions yet: add the month's bank file to close it.`);

      if (canReport && dat?.kind === "datadesk" && l2?.month) {
        let dataToken: string | null = token;
        if (canClose) {
          try {
            const s2 = await api.dataStart({ visitorId: useStore.getState().visitorId, task: `${label} report for ${o.business}` });
            actions.setQuota(s2.quota);
            dataToken = s2.token;
          } catch (err) {
            if (!(err instanceof ApiFailure)) throw err;
            actions.setQuota(err.quota);
            dataToken = null;
            notes.push(err.code === "quota" ? `Data Desk's allowance for today is used, so the ${label} report waits: press “Make it again” tomorrow.` : `The ${label} report didn't start: ${err.message}`);
          }
        }
        if (dataToken) {
          if (holder !== JASON) this.scene.say(holder, `Over to Oona on floor 5 for the ${label} report.`, 3);
          await this.brief("oona", `the ${label} report for ${o.business}`);
          if (this.job) board.update(this.job.card, { who: "oona", col: "doing" });
          this.work("oona", `Going through ${label}…`);
          const mf = monthFacts(l2.month, l2.ret, l2.fc, l2.odd?.days ?? []);
          const tk = dataToken;
          const mr = await retry("oona", () => api.dataStep("monthly", { token: tk, task: `${label} report for ${o.business}`, facts: mf }));
          actions.noteMode(mr.mode);
          if (mr.mode === "demo" || (mr.mode === "fallback" && mode === "normal")) mode = mr.mode;
          const mn = parseMonthNotes(mr.text, mf);
          const cur = useStore.getState().results.find((x) => x.id === o.dataId)?.extra;
          if (cur?.kind === "datadesk") {
            actions.updateExtra(o.dataId!, { ...cur, token: tk, tokenExp: Date.now() + DATADESK_LIMITS.ttlSeconds * 1000 - 60_000, kit: { ...cur.kit, monthNotes: mn } });
            reportMd = monthMarkdown(cur.kit.name, l2, mn);
          }
          actions.log(`Oona made the ${label} report again: ${fmtData(l2.month.total, l2.month.unit, l2.month.symbol)}${l2.month.pct != null ? ` (${l2.month.pct > 0 ? "+" : ""}${l2.month.pct}% on the month before)` : ""}. The PDF and the slides are in the data kit too.`, "oona");
          who.push("oona");
          holder = "oona";
        }
      } else if (dat?.kind === "datadesk") notes.push(`The data kit doesn't have all of ${label} yet: add the month's sales file (it has to reach the month's last day) for the report.`);

      if (!closeMd && !reportMd) {
        actions.toast(`${label} couldn't be made this time.`);
        return null;
      }
      if (holder !== JASON) {
        this.scene.setStatus(holder, "Taking it down to Jason", "walk");
        if (this.scene.getFloor() === (holder === "oona" ? 5 : 4)) this.follow(holder, 1);
        await this.report(holder);
      }
      this.finish({ title: `${o.business}: ${label}`, markdown: monthlyMarkdown({ business: o.business, month: o.month, close: closeMd, report: reportMd, notes }), task, mode, extra: { kind: "monthly", business: o.business, month: o.month, financeId: closeMd ? o.financeId : null, dataId: reportMd ? o.dataId : null, notes } }, who);
      return useStore.getState().results.find((x) => x.createdAt >= started && x.extra?.kind === "monthly")?.id ?? null;
    } catch (err) {
      this.fail(err);
      return null;
    } finally {
      this.end();
    }
  }

  /** Ask the data: Tariq turns the question into a query, and it runs here on the rows. */
  async dataAsk(resultId: string, question: string) {
    const r = useStore.getState().results.find((x) => x.id === resultId);
    const ex = r?.extra;
    if (!r || ex?.kind !== "datadesk") return;
    const q = question.trim().slice(0, DATADESK_LIMITS.questionChars);
    if (q.length < 3) return actions.toast("Ask a question about the file.");
    if (!ex.token || (ex.tokenExp ?? 0) < Date.now()) return actions.toast("This Data Desk session has ended. Ask the desk for a new kit to ask more questions.");
    const st = useStore.getState();
    if (st.running || st.meeting) return actions.toast("The team is busy. Try again in a moment.");
    useStore.setState({ running: true });
    this.claim("tariq");
    try {
      this.follow("tariq", 5);
      this.work("tariq", "Looking it up in the rows…");
      const t = ex.kit.table;
      const facts = `Columns:\n${columnsForTeam(t)}\n\nRows: ${t.rows.length}.`;
      const res = await api.dataStep("ask", { token: ex.token, task: r.task.length >= 3 ? r.task : "Data kit", facts, question: q });
      actions.noteMode(res.mode);
      let ask: DataAsk;
      const s = res.text.indexOf("{"), e = res.text.lastIndexOf("}");
      let j: Record<string, unknown> | null = null;
      try {
        j = s >= 0 && e > s ? JSON.parse(res.text.slice(s, e + 1)) : null;
      } catch {
        j = null;
      }
      const query = j && !j.cannot ? cleanQuery(j.query, t) : null;
      if (!query) {
        const why = typeof j?.cannot === "string" ? j.cannot.slice(0, 300) : "Tariq couldn't turn that into a question this file can answer. Try naming the column.";
        ask = { q, query: null, text: checkNumbers([why], "").kept[0] ?? why, chart: null, rowIdx: [] };
      } else {
        const answer = runQuery(t, query);
        const kind: ChartKind = query.period ? "line" : !query.by ? "number" : j?.kind === "hbar" || answer.rows.length > 8 ? "hbar" : "bar";
        const chart: DataChart = { title: typeof j?.title === "string" && j.title.trim() ? j.title.trim().slice(0, 80) : q.slice(0, 80), why: "", kind, query, answer };
        ask = { q, query, text: answerText(query, answer), chart: answer.error || !answer.rows.length ? null : chartData(chart), rowIdx: answer.rowIdx };
      }
      const cur = useStore.getState().results.find((x) => x.id === resultId)?.extra;
      if (cur?.kind !== "datadesk") return;
      const kit = { ...cur.kit, asks: [ask, ...cur.kit.asks].slice(0, 20) };
      actions.updateExtra(resultId, { ...cur, kit });
      actions.log(`Tariq answered “${q.slice(0, 80)}”${ask.query ? ` from ${runQuery(t, { ...ask.query, by: null, period: null }).matched.toLocaleString("en-US")} rows` : ""}.`, "tariq");
    } catch (err) {
      if (err instanceof ApiFailure && err.code === "token") actions.toast("This Data Desk session has run out of steps. Ask the desk for a new kit to ask more questions.");
      else this.fail(err);
    } finally {
      useStore.setState({ running: false });
      this.scene.setWorking("tariq", false);
      this.scene.setBusy("tariq", false);
      this.involved.delete("tariq");
    }
  }

  // Support Desk level 2: an inbox import. The visitor pastes messages or drops a CSV; Ruby sorts the new
  // ones (urgent first, a draft reply to each in the customer's own language) and they join the inbox.
  async supportImport(resultId: string, messages: string[]) {
    const r = useStore.getState().results.find((x) => x.id === resultId);
    const ex = r?.extra;
    if (!r || ex?.kind !== "support") return;
    if (!messages.length) return actions.toast("No customer messages found. Paste one message per paragraph, or use a CSV with a message column.");
    if (!ex.token || (ex.tokenExp ?? 0) < Date.now()) return actions.toast("This Support Desk session has ended. Ask the desk for a new kit with these messages.");
    const st = useStore.getState();
    if (st.running || st.meeting) return actions.toast("The team is busy. Try again in a moment.");
    useStore.setState({ running: true });
    this.claim("ruby");
    try {
      this.follow("ruby", 3);
      this.scene.setQueue({ name: "Inbox import", step: "Ruby is sorting", tests: [] });
      this.work("ruby", `Sorting ${messages.length} new message${messages.length === 1 ? "" : "s"}…`);
      actions.log(`Ruby got ${messages.length} new customer message${messages.length === 1 ? "" : "s"} to sort.`, "ruby");
      const brief = ex.kit.sections.filter((x) => x.role !== "inbox").map((x) => x.markdown).join("\n\n").slice(-20_000);
      const res = await api.supportStep("inbox", { token: ex.token, task: r.task || ex.kit.business, context: importContext(messages), brief, import: true });
      const got = parseInbox(res.text).tickets;
      if (!got.length) {
        actions.toast("Ruby couldn't read those as customer messages. Try one message per paragraph.");
        return;
      }
      const cur = useStore.getState().results.find((x) => x.id === resultId)?.extra;
      if (cur?.kind !== "support") return;
      const n = (cur.kit.imports ?? 0) + 1;
      const order = { urgent: 0, high: 1, normal: 2, low: 3 } as const;
      const tickets = [...got.map((t) => ({ ...t, id: `i${n}-${t.id}` })), ...cur.kit.tickets].sort((a, b) => order[a.urgency] - order[b.urgency]).slice(0, 60);
      actions.updateExtra(resultId, { ...cur, kit: { ...cur.kit, tickets, imports: n } });
      const urgent = got.filter((t) => t.urgency === "urgent").length;
      const langs = [...new Set(got.map((t) => t.lang).filter(Boolean))];
      this.scene.setQueue({ name: "Inbox", step: "", summary: `${urgent} URGENT · ${got.length} SORTED`, marks: ["✓", "!"], tests: got.slice(0, 8).map((t) => ({ label: t.summary, pass: t.urgency !== "urgent" })) });
      actions.log(`Ruby sorted ${got.length} new message${got.length === 1 ? "" : "s"}${urgent ? `, ${urgent} urgent` : ""}${langs.length > 1 ? `, in ${langs.length} languages` : ""}, with a draft reply to each.`, "ruby");
      actions.toast(`Ruby sorted ${got.length} message${got.length === 1 ? "" : "s"}. They're at the top of the inbox.`);
      window.setTimeout(() => this.scene.setQueue(null), 20_000);
    } catch (err) {
      this.scene.setQueue(null);
      if (err instanceof ApiFailure && err.code === "token") actions.toast("This Support Desk session has ended. Ask the desk for a new kit with these messages.");
      else this.fail(err);
    } finally {
      useStore.setState({ running: false });
      this.scene.setWorking("ruby", false);
      this.scene.setBusy("ruby", false);
      this.involved.delete("ruby");
    }
  }

  // ------------------------------------------------------------------------------------------
  // Commerce Desk (floor 2): Jason takes the lift up to brief Owen, the kit moves round the long desk
  // (plan → listings → prices → replies → stock → reviews), Owen brings it down to Jason. A product
  // or review spreadsheet is turned into figures by code first (margins, stock cover, ratings).

  async commerce(task: string, context?: string, sheet?: { name: string; rows: Cell[][] }) {
    const facts = sheet ? productFacts(sheet.rows, sheet.name) : null;
    if (sheet && !facts?.markdown) {
      actions.toast("Commerce Desk couldn't find products or reviews in that sheet. Name the columns, e.g. Product, Price, Cost, Stock, Sold, Rating, Review.");
      return;
    }
    const token = await this.begin(task, "commerce", `Store kit: ${task}`, undefined, (visitorId, t) => api.commerceStart({ visitorId, task: t }));
    if (!token) return;
    const ctx = withProfile(context, 9000);
    const sections: CommerceSection[] = [];
    let mode: Result["mode"] = "normal";
    let timer = 0;
    try {
      const short = task.split("\n")[0].slice(0, 60);
      this.scene.setCommerce({ project: short, step: 0, who: null, label: "", bugs: facts?.products ?? 0, security: 0, verdict: null });
      actions.log("Jason took the lift to floor 2 to brief Commerce Desk.", JASON);
      if (facts) actions.log(`The figures in ${sheet!.name} were worked out by code first: ${[facts.products ? `${facts.products} products` : "", facts.reviews ? `${facts.reviews} reviews` : ""].filter(Boolean).join(" and ")}.`, JASON);
      this.follow(JASON, 2);
      await this.brief("owen", "help this shop sell with Commerce Desk");
      for (let i = 0; i < COMMERCE_SECTIONS.length; i++) {
        const sec = COMMERCE_SECTIONS[i];
        if (i > 0) await this.handOff(COMMERCE_SECTIONS[i - 1].who, sec.who, `${COMMERCE_SECTIONS[i - 1].title}: done`);
        this.scene.setCommerce({ step: COMMERCE_IDS.indexOf(sec.who) + 1, who: sec.who, label: sec.status[0] });
        if (this.job) board.update(this.job.card, { who: sec.who, col: "doing" });
        let k = 0;
        this.work(sec.who, sec.status[0]);
        window.clearInterval(timer);
        timer = window.setInterval(() => {
          k = Math.min(sec.status.length - 1, k + 1);
          this.work(sec.who, sec.status[k]);
          this.scene.setCommerce({ label: sec.status[k] });
        }, 6000);
        const brief = sections.map((x) => x.markdown).join("\n\n").slice(-45_000);
        const call = () => api.commerceStep(sec.role, { token, task, context: ctx, facts: facts?.markdown || undefined, brief });
        let res;
        try {
          res = await call();
        } catch (err) {
          if (!(err instanceof ApiFailure) || err.code !== "upstream") throw err;
          actions.log(`${name(sec.who)} is giving it another go.`, sec.who);
          res = await call();
        } finally {
          window.clearInterval(timer);
        }
        actions.noteMode(res.mode);
        if (res.mode === "demo" || (res.mode === "fallback" && mode === "normal")) mode = res.mode;
        sections.push({ role: sec.role, who: sec.who, title: sec.title, markdown: res.markdown });
        const h3 = (md: string) => (md.match(/^###\s+/gm) ?? []).length;
        if (sec.role === "listing" && !facts?.products) this.scene.setCommerce({ bugs: h3(res.markdown) });
        if (sec.role === "support") this.scene.setCommerce({ security: Math.max(h3(res.markdown), 7) });
        actions.log(`${name(sec.who)} finished: ${sec.title}.`, sec.who);
      }
      this.scene.setWorking("beatriz", false);
      await this.handOff("beatriz", "owen", "Reviews are in");
      this.scene.setStatus("owen", "Taking the kit down to Jason", "walk");
      if (this.scene.getFloor() === 2) this.follow("owen", 1);
      await this.report("owen");
      this.scene.setCommerce({ step: COMMERCE_IDS.length + 1, who: null, label: "" });
      const md = commerceKitMarkdown(short, sections, facts ? ` Figures from ${sheet!.name} were calculated by code.` : "", facts ? `\n\n## Appendix: figures from ${sheet!.name}\n\n${facts.markdown.replace(/^Figures calculated by code[^\n]*\n\n/, "")}` : "");
      this.finish({ title: `Store kit: ${short}`, markdown: md, task, mode, extra: { kind: "commerce", shop: short, sections, facts: facts?.markdown || undefined, items: facts?.items.length ? facts.items : undefined, reviews: facts?.reviewList.length ? facts.reviewList : undefined } }, [...COMMERCE_IDS]);
      window.setTimeout(() => this.scene.setCommerce(null), 60_000);
    } catch (err) {
      this.fail(err);
      this.scene.setCommerce(null);
    } finally {
      window.clearInterval(timer);
      this.end();
    }
  }

  /** Show a result that a job changed in place. */
  private show(resultId: string) {
    useStore.setState({ currentResultId: resultId, tab: "result", sheetOpen: true });
  }

  /**
   * Change one part of a store kit (a team task). The section's owner rewrites it; the people whose
   * sections depend on it follow (a new price: Owen's plan and Elif's replies agree with it).
   */
  async commerceChange(resultId: string, role: CommerceRole, change: string) {
    const r = useStore.getState().results.find((x) => x.id === resultId);
    if (r?.extra?.kind !== "commerce") return;
    const kit = r.extra;
    const sec0 = COMMERCE_SECTIONS.find((x) => x.role === role)!;
    const token = await this.begin(`change the ${sec0.title.toLowerCase()} of “${kit.shop}”: ${change}`, "doc", `Store kit: change ${sec0.title.toLowerCase()}`);
    if (!token) return;
    try {
      const sections = kit.sections.map((x) => ({ ...x }));
      const chain: { role: CommerceRole; change: string }[] = [{ role, change }];
      for (const f of COMMERCE_FOLLOW[role]) {
        if (sections.some((x) => x.role === f)) chain.push({ role: f, change: `${sec0.title} changed (${change.slice(0, 300)}). Update your section so it agrees with the new ${sec0.title.toLowerCase()} in the brief. Change only what has to change and keep the rest as it is.` });
      }
      this.follow(JASON, 2);
      await this.brief(sec0.who, `change the ${sec0.title.toLowerCase()}`);
      let mode: Result["mode"] = r.mode;
      for (let i = 0; i < chain.length; i++) {
        const step = chain[i];
        const sec = COMMERCE_SECTIONS.find((x) => x.role === step.role)!;
        if (i > 0) await this.handOff(COMMERCE_SECTIONS.find((x) => x.role === chain[i - 1].role)!.who, sec.who, "Changed: your turn");
        this.work(sec.who, sec.status[0]);
        this.scene.setCommerce({ project: kit.shop.slice(0, 60), step: COMMERCE_IDS.indexOf(sec.who) + 1, who: sec.who, label: sec.status[0] });
        const idx = sections.findIndex((x) => x.role === step.role);
        const brief = sections.filter((x) => x.role !== step.role).map((x) => x.markdown).join("\n\n").slice(-40_000);
        const res = await api.commerceRedo({ token, role: step.role, task: r.task.slice(0, 4000).padEnd(3, "."), facts: kit.facts, brief, current: sections[idx].markdown.slice(0, 14_000), change: step.change });
        actions.noteMode(res.mode);
        if (res.mode !== "normal") mode = res.mode;
        sections[idx] = { ...sections[idx], markdown: res.markdown };
        actions.log(`${name(sec.who)} changed: ${sec.title}.`, sec.who);
      }
      const base = r.title.replace(/\s*\(changed(?: \d+)?\)$/, "");
      const appendix = /\n\n## Appendix: figures from [\s\S]*$/.exec(r.markdown)?.[0] ?? "";
      const sheetNote = /( Figures from .+? were calculated by code\.)/.exec(r.markdown)?.[1] ?? "";
      const followers = chain.slice(1).map((c) => name(COMMERCE_SECTIONS.find((x) => x.role === c.role)!.who));
      const note = `Changed: ${change.slice(0, 200)}${followers.length ? ` (${followers.join(", ")} updated their parts to match)` : ""}`;
      const id = actions.addResult({
        title: `${base} (changed)`,
        markdown: commerceKitMarkdown(kit.shop, sections, sheetNote, appendix, note),
        task: `Change: ${change}`,
        mode,
        extra: { ...kit, sections, reviewRead: role === "reviews" ? undefined : kit.reviewRead, translations: role === "listing" ? undefined : kit.translations },
      }).id;
      await this.report(sec0.who);
      this.complete(id, [JASON, ...new Set(chain.map((c) => COMMERCE_SECTIONS.find((x) => x.role === c.role)!.who))]);
      this.scene.setStatus(JASON, "Done! The new version of the kit is ready", "work", 4000);
    } catch (err) {
      this.fail(err);
    } finally {
      window.setTimeout(() => this.scene.setCommerce(null), 20_000);
      this.end();
    }
  }

  /**
   * Beatriz reads the reviews (a team task): she picks the themes once, then tags and answers every
   * review, 30 at a time. The ratings and the theme counts are counted by code in the dashboard.
   */
  async commerceReviews(resultId: string, reviews?: ReviewItem[]) {
    const r = useStore.getState().results.find((x) => x.id === resultId);
    if (r?.extra?.kind !== "commerce") return;
    const all = (reviews ?? r.extra.reviews ?? []).slice();
    const texted = all.filter((x) => x.text.length > 2).sort((a, b) => (a.stars ?? 3) - (b.stars ?? 3)).slice(0, COMMERCE_REVIEW_MAX);
    if (!texted.length) {
      actions.toast("Beatriz needs reviews with some text. Paste them in or attach a sheet with a Review column.");
      return;
    }
    const shop = r.extra.shop;
    const token = await this.begin(`read the reviews of “${shop}”`, "doc", `Reviews: ${shop}`);
    if (!token) return;
    try {
      this.follow(JASON, 2);
      await this.brief("beatriz", `read ${texted.length} reviews and answer them`);
      const sample = texted.map((x) => `${x.stars != null ? `(${x.stars}★) ` : ""}${x.text}`.slice(0, 200));
      let themes: { name: string; tone: "good" | "bad" | "mixed" }[] = [];
      const items: { stars: number | null; text: string; themes: number[]; reply: string }[] = [];
      for (let i = 0; i < texted.length; i += COMMERCE_REVIEW_BATCH) {
        const batch = texted.slice(i, i + COMMERCE_REVIEW_BATCH);
        this.work("beatriz", i === 0 ? "Finding the patterns…" : `Answering reviews ${i + 1}–${i + batch.length}…`);
        const res = await api.commerceReviews({ token, shop, themes: themes.length ? themes.map((t) => t.name) : undefined, sample: themes.length ? undefined : sample, reviews: batch });
        actions.noteMode(res.mode);
        if (!themes.length) themes = res.themes;
        batch.forEach((rv, k) => items.push({ ...rv, themes: res.items[k]?.themes ?? [], reply: res.items[k]?.reply ?? "" }));
        actions.log(`Beatriz read ${Math.min(texted.length, i + batch.length)} of ${texted.length} reviews.`, "beatriz");
      }
      const cur = useStore.getState().results.find((x) => x.id === resultId);
      if (cur?.extra?.kind === "commerce") actions.updateExtra(resultId, { ...cur.extra, reviews: all, reviewRead: { themes, items } });
      await this.report("beatriz");
      this.complete(resultId, [JASON, "beatriz"]);
      this.scene.setStatus(JASON, "Done! Beatriz's review dashboard is ready", "work", 4000);
      this.show(resultId);
    } catch (err) {
      this.fail(err);
    } finally {
      this.end();
    }
  }

  /** Margot writes the listings for buyers in other languages (a team task, up to three languages). */
  async commerceTranslate(resultId: string, languages: CommerceLanguage[]) {
    const r = useStore.getState().results.find((x) => x.id === resultId);
    if (r?.extra?.kind !== "commerce") return;
    const listing = r.extra.sections.find((x) => x.role === "listing");
    if (!listing || !languages.length) return;
    const langs = languages.slice(0, 3);
    const shop = r.extra.shop;
    const token = await this.begin(`listings for “${shop}” in ${langs.join(", ")}`, "doc", `Listings in ${langs.join(", ")}`);
    if (!token) return;
    try {
      this.follow(JASON, 2);
      await this.brief("margot", `write the listings in ${langs.join(", ")}`);
      const done: { language: CommerceLanguage; markdown: string }[] = [];
      for (const language of langs) {
        this.work("margot", `Writing for ${language} buyers…`);
        const res = await api.commerceTranslate({ token, language, shop, listing: listing.markdown.slice(0, 14_000) });
        actions.noteMode(res.mode);
        done.push({ language, markdown: res.markdown });
        actions.log(`Margot wrote the listings in ${language}.`, "margot");
      }
      const cur = useStore.getState().results.find((x) => x.id === resultId);
      if (cur?.extra?.kind === "commerce") {
        const keep = (cur.extra.translations ?? []).filter((t) => !langs.includes(t.language));
        actions.updateExtra(resultId, { ...cur.extra, translations: [...keep, ...done].slice(-8) });
      }
      await this.report("margot");
      this.complete(resultId, [JASON, "margot"]);
      this.scene.setStatus(JASON, "Done! The listings are ready in more languages", "work", 4000);
      this.show(resultId);
    } catch (err) {
      this.fail(err);
    } finally {
      this.end();
    }
  }

  /** This week vs last week (a team task): two product sheets compared by code, read by Owen. */
  async commerceCompare(resultId: string, before: { name: string; rows: ProductRow[] }, now: { name: string; rows: ProductRow[] }) {
    const r = useStore.getState().results.find((x) => x.id === resultId);
    if (r?.extra?.kind !== "commerce") return;
    const shop = r.extra.shop;
    const cmp = weekCompare(before.rows, now.rows);
    const token = await this.begin(`compare this week with last week for “${shop}”`, "data", `Week vs week: ${shop}`);
    if (!token) return;
    try {
      this.follow(JASON, 2);
      await this.brief("owen", "read this week against last week");
      this.work("owen", "Comparing the two weeks…");
      const brief = r.extra.sections.filter((x) => x.role === "plan" || x.role === "pricing" || x.role === "stock").map((x) => x.markdown).join("\n\n").slice(0, 20_000);
      const res = await api.commerceCompare({ token, shop, figures: `Before: ${before.name}. Now: ${now.name}.\n\n${cmp.markdown}`.slice(0, 12_000), brief });
      actions.noteMode(res.mode);
      const cur = useStore.getState().results.find((x) => x.id === resultId);
      // next time, this sheet is "last week"
      if (cur?.extra?.kind === "commerce") actions.updateExtra(resultId, { ...cur.extra, items: now.rows });
      await this.report("owen");
      this.finish(
        {
          title: `This week vs last week: ${shop}`,
          markdown: `# This week vs last week: ${shop}\n\n*Compared by code from ${before.name} (before) and ${now.name} (now); Owen's read of it below. AI-generated: check before you act on it.*\n\n${res.markdown}\n\n## The figures\n\n${cmp.markdown}`,
          task: `Compare ${before.name} with ${now.name}`,
          mode: res.mode,
        },
        ["owen"],
      );
    } catch (err) {
      this.fail(err);
    } finally {
      this.end();
    }
  }

  /** Level 2: Elif writes the email flow (a team task); it's kept on the kit with the waits. */
  async commerceEmails(resultId: string, o: { offer: string; shipping: string; url: string; only?: FlowKey[] }) {
    const r = useStore.getState().results.find((x) => x.id === resultId);
    if (r?.extra?.kind !== "commerce") return;
    const shop = r.extra.shop;
    const which = o.only?.length ? o.only.map((k) => FLOW.find((f) => f.key === k)!.label.toLowerCase()).join(", ") : "the four flow emails";
    const token = await this.begin(`write ${which} for “${shop}”`, "doc", `Email flow: ${shop}`);
    if (!token) return;
    try {
      this.follow(JASON, 2);
      await this.brief("elif", o.only?.length ? `write ${which} again` : "write the shop's email flow");
      this.work("elif", "Writing the welcome email…");
      const brief = r.extra.sections.filter((x) => x.role === "plan" || x.role === "listing" || x.role === "pricing" || x.role === "support").map((x) => x.markdown).join("\n\n").slice(0, 20_000);
      const res = await api.commerceEmails({ token, shop: shop.slice(0, 200), brief, offer: o.offer.slice(0, 160), shipping: o.shipping.slice(0, 120), only: o.only });
      actions.noteMode(res.mode);
      this.scene.setStatus("elif", "Checking every subject line…", "work", 3000);
      const cur = useStore.getState().results.find((x) => x.id === resultId);
      if (cur?.extra?.kind === "commerce") {
        const keep = (cur.extra.flow?.emails ?? []).filter((e) => !res.emails.some((n) => n.key === e.key));
        const emails = FLOW.map((f) => res.emails.find((e) => e.key === f.key) ?? keep.find((e) => e.key === f.key)).filter((e): e is NonNullable<typeof e> => !!e);
        actions.updateExtra(resultId, { ...cur.extra, flow: { emails, waits: cur.extra.flow?.waits ?? {}, offer: o.offer, url: o.url } });
      }
      await this.report("elif");
      this.complete(resultId, [JASON, "elif"]);
      this.scene.setStatus(JASON, "Done! Elif's email flow is under the store kit", "work", 4000);
      actions.log(`Elif wrote ${which} for ${shop}.`, "elif");
      this.show(resultId);
    } catch (err) {
      this.fail(err);
    } finally {
      this.end();
    }
  }

  /** Level 2: Owen reads the 90-day forecast worked out by code (a team task); kept on the kit for the PDF. */
  async commerceForecast(resultId: string, figures: string, settings: import("../../shared/storefront").ForecastSettings) {
    const r = useStore.getState().results.find((x) => x.id === resultId);
    if (r?.extra?.kind !== "commerce") return;
    const shop = r.extra.shop;
    const token = await this.begin(`read the 90-day forecast for “${shop}”`, "data", `90-day forecast: ${shop}`);
    if (!token) return;
    try {
      this.follow(JASON, 2);
      await this.brief("owen", "read the 90-day forecast");
      this.work("owen", "Reading the three paces…");
      const brief = r.extra.sections.filter((x) => x.role === "plan" || x.role === "pricing" || x.role === "stock").map((x) => x.markdown).join("\n\n").slice(0, 20_000);
      const res = await api.commerceForecast({ token, shop: shop.slice(0, 200), figures: figures.slice(0, 12_000), brief });
      actions.noteMode(res.mode);
      const cur = useStore.getState().results.find((x) => x.id === resultId);
      if (cur?.extra?.kind === "commerce") actions.updateExtra(resultId, { ...cur.extra, forecast: { settings, read: res.markdown, at: Date.now(), figures } });
      await this.report("owen");
      this.complete(resultId, [JASON, "owen"]);
      this.scene.setStatus(JASON, "Done! Owen's read of the forecast is under the store kit", "work", 4000);
      actions.log(`Owen read the 90-day forecast for ${shop}.`, "owen");
      this.show(resultId);
    } catch (err) {
      this.fail(err);
    } finally {
      this.end();
    }
  }

  /** Pablo paints a lifestyle shot of Margot's first product (one of today's images). */
  async commerceLifestyle(resultId: string, productName?: string): Promise<string | null> {
    const r = useStore.getState().results.find((x) => x.id === resultId);
    if (r?.extra?.kind !== "commerce") return "This isn't a store kit.";
    const listing = r.extra.sections.find((x) => x.role === "listing");
    const products = listing ? listingProducts(listing.markdown) : [];
    const p = products.find((x) => x.name === productName) ?? products[0];
    if (!p) return "Margot's listings have no products to paint.";
    if (imagesLeft() === 0) return "Today's images are used. Pablo can paint it tomorrow.";
    this.scene.setStatus("margot", "Briefing Pablo on the shot…", "work", 6000);
    this.scene.setStatus("pablo", "Painting a lifestyle shot…", "work", 30000);
    const out = await paint(`Lifestyle product photo for an online shop: ${p.title}. ${p.description.slice(0, 400)} The product in use in a natural, tidy setting that suits it, soft daylight, shallow depth of field, realistic photo, no text, no logos, no watermarks.`, "square", "fast");
    if (!out.ok) return out.reason === "refused" ? `Pablo didn't paint this one: ${out.message ?? "it didn't pass the image check"}` : out.message ?? "Pablo couldn't paint it this time.";
    const cur = useStore.getState().results.find((x) => x.id === resultId);
    if (cur?.extra?.kind === "commerce") actions.updateExtra(resultId, { ...cur.extra, lifestyle: out.image });
    this.scene.setStatus("pablo", "Shot done!", "work", 3000);
    actions.log(`Pablo painted a lifestyle shot of ${p.name} from Margot's listing.`, "margot");
    return null;
  }

  /** Change one part of a launch kit (a team task); the sections that depend on it follow. */
  async launchChange(resultId: string, role: LaunchRole, change: string) {
    const r = useStore.getState().results.find((x) => x.id === resultId);
    if (r?.extra?.kind !== "launch") return;
    const kit = r.extra;
    const sec0 = LAUNCH_SECTIONS.find((x) => x.role === role)!;
    const token = await this.begin(`change the ${sec0.title.toLowerCase()} of “${kit.product}”: ${change}`, "doc", `Launch kit: change ${sec0.title.toLowerCase()}`);
    if (!token) return;
    try {
      const sections = kit.sections.map((x) => ({ ...x }));
      const chain: { role: LaunchRole; change: string }[] = [{ role, change }];
      for (const f of LAUNCH_FOLLOW[role]) {
        if (sections.some((x) => x.role === f)) chain.push({ role: f, change: `${sec0.title} changed (${change.slice(0, 300)}). Update your section so it agrees with the new ${sec0.title.toLowerCase()} in the brief (tagline, dates, channels, voice). Change only what has to change and keep the rest as it is.` });
      }
      this.follow(JASON, 2);
      await this.brief(sec0.who, `change the ${sec0.title.toLowerCase()}`);
      let mode: Result["mode"] = r.mode;
      for (let i = 0; i < chain.length; i++) {
        const step = chain[i];
        const sec = LAUNCH_SECTIONS.find((x) => x.role === step.role)!;
        if (i > 0) await this.handOff(LAUNCH_SECTIONS.find((x) => x.role === chain[i - 1].role)!.who, sec.who, "Changed: your turn");
        this.work(sec.who, sec.status[0]);
        this.scene.setLaunch({ project: kit.product.slice(0, 60), step: LAUNCH_IDS.indexOf(sec.who) + 1, who: sec.who, label: sec.status[0] });
        const idx = sections.findIndex((x) => x.role === step.role);
        const brief = sections.filter((x) => x.role !== step.role).map((x) => x.markdown).join("\n\n").slice(-50_000);
        const res = await api.launchRedo({ token, role: step.role, task: r.task.slice(0, 4000).padEnd(3, "."), brief, current: sections[idx].markdown.slice(0, 14_000), change: step.change });
        actions.noteMode(res.mode);
        if (res.mode !== "normal") mode = res.mode;
        sections[idx] = { ...sections[idx], markdown: res.markdown };
        actions.log(`${name(sec.who)} changed: ${sec.title}.`, sec.who);
      }
      const base = r.title.replace(/\s*\(changed(?: \d+)?\)$/, "");
      const followers = chain.slice(1).map((c) => name(LAUNCH_SECTIONS.find((x) => x.role === c.role)!.who));
      const note = `Changed: ${change.slice(0, 200)}${followers.length ? ` (${followers.join(", ")} updated their parts to match)` : ""}`;
      const keepImages = role !== "social" && role !== "brand" && role !== "plan";
      const id = actions.addResult({
        title: `${base} (changed)`,
        markdown: launchKitMarkdown(kit.product, sections, note),
        task: `Change: ${change}`,
        mode,
        extra: { ...kit, sections, postImages: keepImages ? kit.postImages : undefined, moodboard: role === "brand" ? undefined : kit.moodboard },
      }).id;
      await this.report(sec0.who);
      this.complete(id, [JASON, ...new Set(chain.map((c) => LAUNCH_SECTIONS.find((x) => x.role === c.role)!.who))]);
      this.scene.setStatus(JASON, "Done! The new version of the kit is ready", "work", 4000);
    } catch (err) {
      this.fail(err);
    } finally {
      window.setTimeout(() => this.scene.setLaunch(null), 20_000);
      this.end();
    }
  }

  /** Level 2: Camille writes the Product Hunt and Show HN kit from the launch kit (a team task); it's kept on the kit. */
  async launchCommunity(resultId: string, tryable: boolean, url: string) {
    const r = useStore.getState().results.find((x) => x.id === resultId);
    if (r?.extra?.kind !== "launch") return;
    const kit = r.extra;
    const token = await this.begin(`write the Product Hunt and Show HN posts for “${kit.product}”`, "doc", `Product Hunt + Show HN: ${kit.product}`);
    if (!token) return;
    try {
      this.follow(JASON, 2);
      await this.brief("camille", "write the Product Hunt and Show HN posts");
      this.work("camille", "Writing the Product Hunt kit…");
      this.scene.setLaunch({ project: kit.product.slice(0, 60), step: LAUNCH_IDS.indexOf("camille") + 1, who: "camille", label: "Product Hunt + Show HN" });
      const brief = kit.sections.filter((x) => ["plan", "brand", "pr"].includes(x.role)).map((x) => x.markdown).join("\n\n").slice(0, 19_000);
      const res = await api.launchCommunity({ token, product: kit.product.slice(0, 200), brief: brief.padEnd(20, "."), tryable, url: url.slice(0, 300) });
      actions.noteMode(res.mode);
      this.scene.setStatus("camille", "Checking every limit…", "work", 3000);
      const cur = useStore.getState().results.find((x) => x.id === resultId);
      if (cur?.extra?.kind === "launch") actions.updateExtra(resultId, { ...cur.extra, community: { kit: res.kit, tryable, url } });
      await this.report("camille");
      this.complete(resultId, [JASON, "camille"]);
      this.scene.setStatus(JASON, "Done! The Product Hunt kit is under the launch kit", "work", 4000);
      actions.log(`Camille wrote the Product Hunt and Show HN posts for ${kit.product}.`, "camille");
    } catch (err) {
      this.fail(err);
    } finally {
      window.setTimeout(() => this.scene.setLaunch(null), 12_000);
      this.end();
    }
  }

  /** Jonas reads the week's numbers against the kit's targets (a team task); a new result. */
  async launchReview(resultId: string, numbers: string, source: string, week?: { rows: WeekRow[]; days: number; table: string; waitlist?: number }) {
    const r = useStore.getState().results.find((x) => x.id === resultId);
    if (r?.extra?.kind !== "launch") return;
    const kit = r.extra;
    const token = await this.begin(`read this week's numbers for “${kit.product}”`, "data", `Launch numbers: ${kit.product}`);
    if (!token) return;
    try {
      this.follow(JASON, 2);
      await this.brief("jonas", "read this week's launch numbers");
      this.work("jonas", "Reading the numbers…");
      const brief = kit.sections.filter((x) => x.role === "plan" || x.role === "metrics").map((x) => x.markdown).join("\n\n").slice(0, 20_000);
      const given = week ? `${week.table}\n\n(The report shows this table above your read: don't repeat it or make another table of the same numbers. Write what they mean and what to do.)\n\nAs given:\n${numbers}` : numbers;
      const res = await api.launchReview({ token, product: kit.product.slice(0, 200), numbers: given.slice(0, 12_000), brief });
      actions.noteMode(res.mode);
      await this.report("jonas");
      const name = (brandOf(kit.sections.find((x) => x.role === "brand")?.markdown ?? "", kit.product).name || kit.product).slice(0, 80);
      const head = week ? `# One week in: ${name}` : `# This week's numbers: ${name}`;
      this.finish(
        {
          title: week ? `One week in: ${name}` : `This week's numbers: ${name}`,
          markdown: `${head}\n\n*Jonas (Launch Studio) read ${source} against the targets in the launch kit${week ? "; the table's pace and status are worked out by code" : ""}. AI-generated: check before you act on it.*\n\n${week ? `${week.table}\n\n` : ""}${res.markdown}`,
          task: `Numbers from ${source}`,
          mode: res.mode,
          ...(week ? { extra: { kind: "launchweek" as const, product: name, days: week.days, rows: week.rows, waitlist: week.waitlist } } : {}),
        },
        ["jonas"],
      );
    } catch (err) {
      this.fail(err);
    } finally {
      this.end();
    }
  }

  /** Pablo paints for Launch Studio (one of today's images): a post's picture, or Sienna's moodboard. */
  async launchPaint(resultId: string, what: { day: number } | "moodboard"): Promise<string | null> {
    const r = useStore.getState().results.find((x) => x.id === resultId);
    if (r?.extra?.kind !== "launch") return "This isn't a launch kit.";
    const kit = r.extra;
    if (imagesLeft() === 0) return "Today's images are used. Pablo can paint more tomorrow.";
    const brandMd = kit.sections.find((x) => x.role === "brand")?.markdown ?? "";
    const b = brandOf(brandMd, kit.product);
    const look = `Brand colours ${b.colours.map((c) => c.hex).join(", ") || "of your choice"}; ${b.voice.length ? `the mood is ${b.voice.join(", ")}` : "clean and modern"}.`;
    let prompt: string;
    let size: ImageSize = "square";
    if (what === "moodboard") {
      prompt = `A brand moodboard for ${kit.product}: a tidy collage of six to eight photos, textures and colour swatches that capture the brand. ${b.positioning.slice(0, 300)} ${look} No text, no logos, no words.`;
      size = "landscape";
      this.scene.setStatus("sienna", "Briefing Pablo on the moodboard…", "work", 6000);
    } else {
      const post = postsOf(kit.sections.find((x) => x.role === "social")?.markdown ?? "").find((p) => p.day === what.day);
      if (!post) return "That post isn't in Freya's calendar.";
      prompt = `A social media image for ${kit.product}, for this ${post.platform || "social"} post: "${(post.hook || post.copy).slice(0, 240)}". ${look} Eye-catching, uncluttered, room for a caption. No text, no logos, no words.`;
      size = /story|reel|tiktok|short/i.test(`${post.format} ${post.platform}`) ? "portrait" : "square";
      this.scene.setStatus("freya", "Briefing Pablo on a post…", "work", 6000);
    }
    this.scene.setStatus("pablo", what === "moodboard" ? "Painting a moodboard…" : "Painting a post…", "work", 30000);
    const out = await paint(prompt, size, "fast");
    if (!out.ok) return out.reason === "refused" ? `Pablo didn't paint this one: ${out.message ?? "it didn't pass the image check"}` : out.message ?? "Pablo couldn't paint it this time.";
    const cur = useStore.getState().results.find((x) => x.id === resultId);
    if (cur?.extra?.kind === "launch") {
      if (what === "moodboard") actions.updateExtra(resultId, { ...cur.extra, moodboard: out.image });
      else {
        // keep the newest four post images (they are stored with the result)
        const all = { ...(cur.extra.postImages ?? {}), [String(what.day)]: out.image };
        const keys = Object.keys(all).slice(-4);
        actions.updateExtra(resultId, { ...cur.extra, postImages: Object.fromEntries(keys.map((k) => [k, all[k]])) });
      }
    }
    this.scene.setStatus("pablo", "Done!", "work", 3000);
    actions.log(what === "moodboard" ? "Pablo painted Sienna's moodboard." : `Pablo painted the image for Freya's day ${what.day} post.`, what === "moodboard" ? "sienna" : "freya");
    return null;
  }

  /** Mei rewrites a chain kit for someone new to crypto (a team task); a new result. */
  async onchainBeginner(resultId: string) {
    const r = useStore.getState().results.find((x) => x.id === resultId);
    if (r?.extra?.kind !== "onchain") return;
    const token = await this.begin(`explain “${r.title}” for a beginner`, "doc", `Chain kit for beginners`);
    if (!token) return;
    try {
      this.follow(JASON, 2);
      await this.brief("mei", "explain the chain kit for a beginner");
      this.work("mei", "Writing it in plain words…");
      const change =
        "Rewrite this whole chain kit for someone who has never used crypto. Keep every fact and figure exactly as it is, and keep the same sections, but explain each term the first time it appears (wallet, token, contract, owner, liquidity, approval, burn) in one short sentence, use short sentences and everyday examples, and end with a short list: what this means for you, and three questions to ask before trusting it. No advice to buy, sell or hold, no price talk. Start with a level-1 heading: the original title followed by \"(for beginners)\". End with one short italic line: written in plain words by Mei, Onchain Desk.";
      const res = await api.reviseText({ token, markdown: r.markdown.slice(0, 30000), change });
      const base = r.title.replace(/\s*\((?:revised|for beginners)(?: \d+)?\)$/, "");
      const id = actions.addResult({ title: `${base} (for beginners)`, markdown: res.markdown, task: "Explain for a beginner", mode: res.mode }).id;
      await this.report("mei");
      this.complete(id, [JASON, "mei"]);
      this.scene.setStatus(JASON, "Done! The beginner version is ready", "work", 4000);
    } catch (err) {
      this.fail(err);
    } finally {
      this.end();
    }
  }

  /** A delivered app's files with the prototype as frontend/index.html (for change notes). */
  private appFiles(ex: AppBuild): AppFile[] {
    return [...ex.files, { path: "frontend/index.html", content: ex.html }];
  }

  /** The app after one more change: the version note, the one-step undo, and the change counter. */
  private appVersion(ex: AppBuild, next: Pick<AppBuild, "html" | "files">, who: string, what: string, counts: boolean): AppBuild {
    const history = ex.history ?? [];
    const v: AppVersion = { v: history.length + 2, who, what: what.slice(0, 200), at: Date.now(), changes: changeSummary(this.appFiles(ex), this.appFiles({ ...ex, ...next })) };
    return { ...ex, ...next, revisions: ex.revisions + (counts ? 1 : 0), history: [...history, v].slice(-12), prev: { html: ex.html, files: ex.files } };
  }

  /** Ask Mateo (the prototype) or Felix (the backend) to change one part of an app (same session, max APP_LIMITS.revisions). */
  async reviseApp(resultId: string, change: string, area: "frontend" | "backend" = "frontend") {
    const r = useStore.getState().results.find((x) => x.id === resultId);
    if (!r || r.extra?.kind !== "app") return;
    const ex = r.extra;
    if (ex.revisions >= APP_LIMITS.revisions && !useStore.getState().quota?.owner) return actions.toast(`That's all ${APP_LIMITS.revisions} changes for this app. Download the project to keep building.`);
    const s = useStore.getState();
    if (s.running || s.meeting) return actions.toast("The team is busy. Try again in a moment.");
    const who: EmployeeId = area === "backend" ? "felix" : "mateo";
    useStore.setState({ running: true });
    this.claim(who);
    if (!this.scene.isAtHome(who)) await this.scene.goHome(who);
    this.work(who, area === "backend" ? "Changing the backend…" : "Updating the prototype…");
    actions.log(`You asked ${name(who)}: “${change.length > 80 ? `${change.slice(0, 79)}…` : change}”`, who);
    try {
      let next: Pick<AppBuild, "html" | "files">;
      if (area === "backend") {
        const res = await api.appStep<{ files: AppFile[]; notes: string }>("revise", { token: ex.token, task: r.task, brief: briefs.reviseBackend(ex), change, area: "backend" });
        if (!res.files?.length) throw new ApiFailure("upstream", "Felix didn't change any files. Try describing the change differently.");
        next = { html: ex.html, files: mergeFiles(ex.files, res.files) };
        if (res.notes) actions.log(`Felix: ${res.notes.split("\n")[0].slice(0, 200)}`, "felix");
      } else {
        const res = await api.appStep<{ html: string }>("revise", { token: ex.token, task: r.task, brief: briefs.revise(ex.html), change });
        if (!keepsDemoStore(res.html) && keepsDemoStore(ex.html)) throw new ApiFailure("upstream", "Mateo's change broke the demo data, so the prototype was kept as it was. Try describing the change differently.");
        next = { html: cleanSiteHtml(res.html).html, files: ex.files };
      }
      actions.updateExtra(resultId, this.appVersion(ex, next, name(who), change, true));
      this.scene.setWorking(who, false);
      this.scene.setStatus(who, area === "backend" ? "Backend updated" : "Updated! Take a look", "work", 4000);
      this.scene.cheer([who]);
      actions.log(area === "backend" ? "Felix updated the backend." : "Mateo updated the prototype.", who);
    } catch (err) {
      if (err instanceof ApiFailure && err.code === "token") actions.toast("This App Studio session has ended. Download the project to keep building.");
      else this.fail(err);
      this.scene.setStatus(who, "Couldn't update it", "wait", 4000);
    } finally {
      useStore.setState({ running: false });
      this.scene.setWorking(who, false);
      this.scene.setBusy(who, false);
      this.involved.delete(who);
    }
  }

  /** Back to the version before the last change (no AI, no limit used). */
  undoApp(resultId: string) {
    const r = useStore.getState().results.find((x) => x.id === resultId);
    if (!r || r.extra?.kind !== "app" || !r.extra.prev) return;
    const ex = r.extra;
    const history = ex.history ?? [];
    actions.updateExtra(resultId, { ...ex, html: ex.prev!.html, files: ex.prev!.files, prev: null, history: history.slice(0, -1) });
    actions.toast(`Back to v${history.length}.`);
  }

  /** Kofi's findings go to Mateo and Felix in one click (once per app, same session). */
  async fixSecurity(resultId: string) {
    const r = useStore.getState().results.find((x) => x.id === resultId);
    if (!r || r.extra?.kind !== "app") return;
    const ex = r.extra;
    if (ex.secFixed) return actions.toast("Kofi's list was already fixed for this app.");
    const areas = (["frontend", "backend"] as const).filter((a) => briefs.securityList(ex, a).trim());
    if (!areas.length) return actions.toast("Kofi has nothing to fix in this app.");
    const s = useStore.getState();
    if (s.running || s.meeting) return actions.toast("The team is busy. Try again in a moment.");
    const fixer = (a: "frontend" | "backend"): EmployeeId => (a === "frontend" ? "mateo" : "felix");
    useStore.setState({ running: true });
    for (const id of ["kofi", ...areas.map(fixer)] as EmployeeId[]) this.claim(id);
    try {
      this.scene.setStatus("kofi", "Handing over my list", "walk");
      for (const a of areas) {
        await this.scene.walkTo("kofi", { kind: "visit", id: fixer(a) });
        this.scene.setStatus("kofi", "Please fix these", "work");
        actions.log(`Kofi gave ${name(fixer(a))} his security list.`, "kofi");
        await sleep(900);
      }
      void this.scene.goHome("kofi");
      const fixes = await Promise.all(
        areas.map(async (a) => {
          const who = fixer(a);
          this.work(who, a === "frontend" ? "Fixing the prototype…" : "Fixing the backend…");
          try {
            const res = await api.appStep<{ html?: string; files?: AppFile[] }>("fix", { token: ex.token, task: r.task, brief: briefs.securityFix(ex, a), area: a });
            this.scene.setStatus(who, "Fixed!", "work", 3000);
            return { a, res };
          } finally {
            this.scene.setWorking(who, false);
          }
        }),
      );
      let html = ex.html;
      let files = ex.files;
      for (const { a, res } of fixes) {
        if (a === "frontend" && res.html) {
          if (keepsDemoStore(res.html) || !keepsDemoStore(html)) html = cleanSiteHtml(res.html).html;
          else actions.log("Mateo's fix dropped the demo data, so the studio kept the working prototype.", "mateo");
        }
        if (a === "backend" && res.files?.length) files = mergeFiles(files, res.files);
      }
      actions.updateExtra(resultId, { ...this.appVersion(ex, { html, files }, "Kofi's list", "Security fixes from Kofi's review", false), secFixed: true });
      this.scene.cheer(["kofi", ...areas.map(fixer)]);
      actions.log(`${areas.map((a) => name(fixer(a))).join(" and ")} fixed Kofi's list.`, "kofi");
    } catch (err) {
      if (err instanceof ApiFailure && err.code === "token") actions.toast("This App Studio session has ended. Download the project to keep building.");
      else this.fail(err);
    } finally {
      useStore.setState({ running: false });
      for (const id of ["kofi", "mateo", "felix"] as EmployeeId[]) {
        this.scene.setWorking(id, false);
        this.scene.setBusy(id, false);
        this.involved.delete(id);
      }
    }
  }

  /** Ada (with Bruno) reviews a project the visitor built elsewhere, uploaded as a .zip. One team task. */
  async bringCode(file: File, instruction: string) {
    if (file.size > BRING_LIMITS.zipBytes) return actions.toast(`That zip is over ${Math.round(BRING_LIMITS.zipBytes / 1024 / 1024)} MB. Leave out node_modules, build output and media, then try again.`);
    let picked: ReturnType<typeof pickCode>;
    try {
      const { default: PizZip } = await import("pizzip");
      const zip = new PizZip(await file.arrayBuffer());
      const entries: { path: string; text: string }[] = [];
      for (const f of Object.values(zip.files)) {
        if (f.dir || entries.length > 3000) continue;
        // read only what could be text, and never more than ~1 MB of one file
        const raw = f.asUint8Array();
        entries.push({ path: f.name, text: raw.length > 1_000_000 ? "\u0000" : new TextDecoder("utf-8", { fatal: false }).decode(raw) });
      }
      picked = pickCode(entries);
    } catch {
      return actions.toast("That doesn't look like a .zip the team can open.");
    }
    if (!picked.files.length) return actions.toast("No code the team can read in that zip (text and source files).");
    const project = file.name.replace(/\.zip$/i, "").slice(0, 80) || "project";
    const label = `Code review: ${project}`;
    const token = await this.begin(`${label}${instruction ? ` (${instruction})` : ""}`, "doc", label);
    if (!token) return;
    try {
      await this.brief("ada", `review ${picked.files.length} file${picked.files.length === 1 ? "" : "s"} from ${project}`);
      this.claim("bruno");
      let n = 0;
      this.work("ada", `Reading ${picked.files[0].path}`);
      const timer = window.setInterval(() => {
        n = Math.min(picked.files.length - 1, n + 1);
        this.work("ada", n < picked.files.length - 1 ? `Reading ${picked.files[n].path}` : "Writing the fix plan…");
      }, 1500);
      this.work("bruno", "Checking the build and deploy setup…");
      let res;
      try {
        res = await api.appBring({ token, project, instruction, files: picked.files, skipped: picked.skipped });
      } finally {
        window.clearInterval(timer);
      }
      actions.noteMode(res.mode);
      this.scene.setWorking("bruno", false);
      await this.report("ada");
      const md = bringMarkdown(project, res.review, res.files, picked.files.length, picked.skipped.length, picked.secrets);
      const plan = new Blob([md], { type: "text/markdown;charset=utf-8" });
      this.finish(
        {
          title: label,
          markdown: md,
          task: instruction || label,
          mode: res.mode,
          extra: {
            kind: "files",
            files: [
              { blob: plan, filename: "FIX-PLAN.md", label: "Ada's review and fix plan" },
              ...res.files.map((f) => ({ blob: new Blob([f.content], { type: "text/plain;charset=utf-8" }), filename: f.path.split("/").pop() ?? f.path, label: `${f.path} (Bruno)` })),
            ],
          },
        },
        ["ada", "bruno"],
      );
    } catch (err) {
      this.fail(err);
    } finally {
      this.end();
    }
  }

  /**
   * The team checks a folder (or one file) from Files: Omar (with Ravi) reviews or fixes code,
   * Hana summarizes documents, Sofia describes spreadsheets. The report is saved next to the files.
   */
  async folderCheck(path: string, isFile: boolean, mode: FolderMode, instruction: string) {
    const lead = FOLDER_LEAD[mode];
    const code = mode === "review" || mode === "fix";
    const label = `${mode === "fix" ? "Review & fix" : mode === "review" ? "Code review" : mode === "summarize" ? "Summarize" : "Spreadsheet overview"}: ${displayPath(path)}`;
    const picked = await collect(path, isFile);
    if (!picked.files.length) {
      actions.toast("Nothing the team can read in there (text, code, PDF, Word or spreadsheets).");
      return;
    }
    const token = await this.begin(`${label}${instruction ? ` (${instruction})` : ""}`, code ? "doc" : mode === "data" ? "data" : "doc", label);
    if (!token) return;
    try {
      await this.brief(lead, `check ${picked.files.length} file${picked.files.length > 1 ? "s" : ""}`);
      const web = code && picked.files.some((f) => /\.(html?|css|jsx|tsx|vue|svelte)$/i.test(f.path));
      if (web) {
        this.claim("ravi");
        this.scene.setStatus("ravi", `Joining ${name(lead)}`, "walk");
        void this.scene.walkTo("ravi", { kind: "visit", id: lead }).then((ok) => ok && this.scene.setStatus("ravi", "Checking the HTML & CSS", "work"));
      }
      let n = 0;
      const verb = code ? "Reading" : mode === "data" ? "Opening" : "Reading";
      this.work(lead, `${verb} ${picked.files[0].path}`);
      const timer = window.setInterval(() => {
        n = Math.min(picked.files.length - 1, n + 1);
        this.work(lead, n < picked.files.length - 1 ? `${verb} ${picked.files[n].path}` : mode === "fix" ? "Fixing the issues…" : "Writing it up…");
      }, 1600);
      let res;
      try {
        res = await api.folderCheck({ token, mode, folder: displayPath(path), instruction, files: picked.files, skipped: picked.skipped });
      } finally {
        window.clearInterval(timer);
      }
      if (web) {
        this.scene.setStatus("ravi", "Back to desk", "walk");
        void this.scene.goHome("ravi");
      }

      // save the report (and fixed copies) next to the files
      const date = new Date().toISOString().slice(0, 10);
      const reportName = `AgentFloor ${mode === "fix" ? "review & fixes" : mode === "review" ? "code review" : mode === "summarize" ? "summary" : "spreadsheet overview"} ${date}.md`;
      let savedPath: string | undefined;
      const fixedFiles: { blob: Blob; filename: string; label: string }[] = [];
      try {
        savedPath = await write(picked.root, reportName, res.markdown);
        if (res.fixes.length) {
          const fixDir = join(picked.root, "_agentfloor-fixes");
          for (const f of res.fixes) {
            const sub = f.path.includes("/") ? join(fixDir, f.path.slice(0, f.path.lastIndexOf("/"))) : fixDir;
            await write(sub, baseName(f.path), f.content, { overwrite: true });
            fixedFiles.push({ blob: new Blob([f.content], { type: "text/plain;charset=utf-8" }), filename: baseName(f.path), label: f.path });
          }
        }
      } catch (err) {
        actions.log(`Couldn't save into ${displayPath(picked.root)}: ${(err as Error).message}`);
      }
      await this.report(lead);
      const where = savedPath ? `\n\n---\n*Saved in Files: ${displayPath(savedPath)}${res.fixes.length ? ` · fixed copies in ${displayPath(join(picked.root, "_agentfloor-fixes"))}${isLocal(path) ? " (your original files are unchanged)" : ""}` : ""}.*` : "";
      this.finish(
        {
          title: label,
          markdown: `${res.markdown}${where}`,
          task: instruction || label,
          mode: res.mode,
          savedPath,
          extra: fixedFiles.length ? { kind: "files", files: fixedFiles } : undefined,
        },
        web ? [lead, "ravi"] : [lead],
      );
    } catch (err) {
      this.fail(err);
    } finally {
      this.end();
    }
  }

  /** Ask Ravi to change a website he built (same session, max SITE_LIMITS.revisions). */
  async reviseSite(resultId: string, change: string) {
    const r = useStore.getState().results.find((x) => x.id === resultId);
    if (!r || r.extra?.kind !== "site") return;
    const ex = r.extra;
    if (ex.revisions >= SITE_LIMITS.revisions && !useStore.getState().quota?.owner) return actions.toast(`That's all ${SITE_LIMITS.revisions} changes for this website. Download it to keep editing.`);
    const s = useStore.getState();
    if (s.running || s.meeting) return actions.toast("The team is busy. Try again in a moment.");
    useStore.setState({ running: true });
    this.claim("ravi");
    if (!this.scene.isAtHome("ravi")) await this.scene.goHome("ravi");
    this.work("ravi", "Updating the site…");
    actions.log(`You asked Ravi: “${change.length > 80 ? `${change.slice(0, 79)}…` : change}”`, "ravi");
    try {
      const res = await api.siteRevise({ token: ex.token, html: ex.html, change, hasImage: !!ex.hero });
      const checked = cleanSiteHtml(res.html);
      actions.updateExtra(resultId, { ...ex, html: checked.html, revisions: ex.revisions + 1, fixes: checked.fixes });
      this.scene.setWorking("ravi", false);
      this.scene.setStatus("ravi", "Updated! Take a look", "work", 4000);
      this.scene.cheer(["ravi"]);
      actions.log("Ravi updated the website.", "ravi");
    } catch (err) {
      if (err instanceof ApiFailure && err.code === "token") actions.toast("This website session has ended. Download the files to keep editing, or build a new site tomorrow.");
      else this.fail(err);
      this.scene.setStatus("ravi", "Couldn't update it", "wait", 4000);
    } finally {
      useStore.setState({ running: false });
      this.scene.setWorking("ravi", false);
      this.scene.setBusy("ravi", false);
      this.involved.delete("ravi");
    }
  }

  // ------------------------------------------------------------------------------------------
  // Pablo: images (no team task needed, uses the visitor's image credits)

  private lock(): boolean {
    const s = useStore.getState();
    if (s.running || s.meeting) {
      actions.toast("The team is busy. Try again in a moment.");
      return false;
    }
    if (imagesLeft() === 0) {
      actions.toast("Pablo has painted today's free images. Come back tomorrow!");
      this.scene.setStatus("rosa", "That's today's free images!", "wait", 6000);
      return false;
    }
    useStore.setState({ running: true, tab: "activity" });
    costMeter.reset();
    return true;
  }

  async image(prompt: string, size: ImageSize, quality: ImageQuality, style: ImageStyle = "auto") {
    if (!this.lock()) return;
    actions.log(`You asked Pablo for an image: “${prompt.length > 80 ? `${prompt.slice(0, 79)}…` : prompt}”`, "pablo");
    this.job = { card: board.add(`Image: ${prompt}`, "doc", { who: "pablo", col: "doing" }), xp: "image", done: false };
    try {
      this.claim("pablo");
      if (!this.scene.isAtHome("pablo")) await this.scene.goHome("pablo");
      this.work("pablo", "Sketching…");
      await sleep(900);
      this.work("pablo", quality === "high" ? "Painting carefully…" : "Drawing…");
      const out = await paint(withStyle(prompt, style), size, quality);
      this.scene.setWorking("pablo", false);
      if (!out.ok) {
        this.scene.setStatus("pablo", out.reason === "refused" ? "Can't draw that one" : "Couldn't finish", "wait", 5000);
        actions.log(`Pablo: ${out.message}`, "pablo");
        actions.toast(out.message);
        if (out.reason === "quota") this.scene.setStatus("rosa", "That's today's free images!", "wait", 6000);
        return;
      }
      this.scene.setStatus("pablo", "Done! Take a look", "work", 4000);
      this.scene.cheer(["pablo"]);
      const res = actions.addResult({
        title: `Image: ${prompt.length > 60 ? `${prompt.slice(0, 59)}…` : prompt}`,
        markdown: `# Pablo's image\n\n**Your request:** ${prompt}${style !== "auto" ? `\n\n**Style:** ${IMAGE_STYLES[style].label}` : ""}\n\n*AI-generated image by Pablo (${out.image.width}×${out.image.height}).*`,
        task: prompt,
        mode: "normal",
        extra: { kind: "images", images: [out.image], request: { prompt, size, quality, style } },
      });
      this.complete(res.id, ["pablo"]);
      actions.log("Pablo finished your image.", "pablo");
    } finally {
      this.end();
    }
  }

  /** Pablo paints the deck's image slides (max 3, limited by today's image credits). */
  async illustrateDeck(resultId: string) {
    const r = useStore.getState().results.find((x) => x.id === resultId);
    if (!r || r.extra?.kind !== "deck") return;
    const ex = r.extra;
    const slots = ex.spec.slides
      .map((sl, i) => ({ sl, i }))
      .filter(({ sl, i }) => sl.layout === "image-placeholder" && !ex.images?.[i])
      .slice(0, 3);
    if (!slots.length) return actions.toast("No image slides left to illustrate.");
    if (!this.lock()) return;
    const images: Record<number, GeneratedImage> = { ...(ex.images ?? {}) };
    this.job = { card: board.add(`Illustrate slides: ${ex.spec.title}`, "doc", { who: "pablo", col: "doing" }), xp: "image", done: false };
    try {
      this.claim("kenji");
      this.claim("pablo");
      this.scene.setStatus("kenji", "Briefing Pablo", "walk");
      await this.scene.walkTo("kenji", { kind: "visit", id: "pablo" });
      this.scene.setStatus("kenji", "Briefing Pablo", "work");
      actions.log(`Kenji asked Pablo to illustrate ${slots.length} slide${slots.length > 1 ? "s" : ""}.`, "kenji");
      await sleep(1300);
      this.scene.setStatus("kenji", "Back to desk", "walk");
      void this.scene.goHome("kenji");
      let done = 0;
      for (const { sl, i } of slots) {
        if (imagesLeft() === 0) {
          actions.toast("Out of images today. The other slides keep their placeholder.");
          break;
        }
        this.work("pablo", `Drawing slide ${i + 1}…`);
        const brief = `Presentation slide illustration for "${ex.spec.title}", slide "${sl.title}": ${sl.imageBrief ?? sl.title}. Clean, professional, no text in the image.`;
        const out = await paint(brief, "landscape", "fast");
        if (!out.ok) {
          actions.log(`Pablo: ${out.message}`, "pablo");
          if (out.reason === "quota") break;
          continue;
        }
        images[i] = out.image;
        done++;
        if (done > 1) award("image");
        actions.updateExtra(resultId, { ...ex, images: { ...images } });
      }
      this.scene.setWorking("pablo", false);
      if (done) {
        this.complete(resultId, ["kenji", "pablo"]);
        this.scene.setStatus("pablo", "Slides illustrated!", "work", 4000);
        this.scene.cheer(["pablo", "kenji"]);
        actions.log(`Pablo illustrated ${done} slide${done > 1 ? "s" : ""}. Download the .pptx again to get them.`, "pablo");
        actions.toast(`Pablo illustrated ${done} slide${done > 1 ? "s" : ""}.`);
      }
    } finally {
      this.end();
    }
  }

  // ------------------------------------------------------------------------------------------
  // Hana: read a PDF / Word document

  async read(att: Extract<Attachment, { kind: "doc" }>, task: string) {
    const token = await this.begin(`${task} (${att.name})`, "doc", `Read ${att.name}: ${task}`);
    if (!token) return;
    const text = documentText(att);
    let timer = 0;
    try {
      await this.brief("hana", `read ${att.name}`);
      let p = 1;
      this.work("hana", `Reading page 1 of ${att.pages.length}…`);
      timer = window.setInterval(() => {
        p = Math.min(att.pages.length, p + 1);
        this.scene.setStatus("hana", p < att.pages.length ? `Reading page ${p} of ${att.pages.length}…` : "Writing it up…", "work");
      }, 1500);
      const res = await api.readDoc({ token, task, name: att.name, document: text });
      window.clearInterval(timer);
      await this.report("hana");
      useStore.setState((s) => ({ hanaDoc: { name: att.name, text }, lastWork: { ...s.lastWork, hana: res.markdown } }));
      this.finish({ title: titleOf(res.markdown, att.name), markdown: res.markdown, task, mode: res.mode, extra: { kind: "doc", name: att.name, text } }, ["hana"]);
    } catch (err) {
      this.fail(err);
    } finally {
      window.clearInterval(timer);
      this.end();
    }
  }

  // ------------------------------------------------------------------------------------------
  // Elena: translation

  async translateFile(att: Exclude<Attachment, { kind: "image" }>, langs: string[]) {
    const kind = fileKind(att.name);
    const token = await this.begin(`translate ${att.name} into ${langs.join(" and ")}`, "translation", `Translate ${att.name} → ${langs.join(", ")}`, langs);
    if (!token) return;
    try {
      await this.brief("elena", `translate ${att.name}`);
      const files: { blob: Blob; filename: string; label: string }[] = [];
      let mode: Result["mode"] = "normal";
      for (const lang of langs) {
        if (kind) {
          const { zip, units } = extractUnits(att.buf, kind);
          if (!units.length) throw new ApiFailure("invalid", "That file has no text to translate.");
          const chunks = batches(units);
          const translated: string[][] = [];
          for (let i = 0; i < chunks.length; i++) {
            this.work("elena", `Translating into ${lang}… ${Math.round((i / chunks.length) * 100)}%`);
            const res = await api.translate({ token, target: lang, items: chunks[i].map((u) => u.runs) });
            if (res.mode !== "normal") mode = res.mode;
            translated.push(...res.items);
          }
          this.work("elena", `Translating into ${lang}… 100%`);
          files.push({ blob: applyTranslations(zip, units, translated, kind), filename: translatedName(att.name, langCode(lang)), label: lang });
        } else if (att.kind === "doc") {
          // PDF: translate the text and deliver it as a Word document
          const text = att.pages.map((p) => `<!-- page ${p.page} -->\n${p.text}`).join("\n\n");
          const parts = text.match(/[\s\S]{1,20000}(?=\n|$)/g) ?? [text];
          const out: string[] = [];
          for (let i = 0; i < parts.length; i++) {
            this.work("elena", `Translating into ${lang}… ${Math.round((i / parts.length) * 100)}%`);
            const res = await api.translateText({ token, target: lang, markdown: parts[i] });
            if (res.mode !== "normal") mode = res.mode;
            out.push(res.markdown);
          }
          const md = `# ${att.name} (${lang})\n\n${out.join("\n\n").replace(/<!--\s*page (\d+)\s*-->/g, "\n**— Page $1 —**\n")}`;
          files.push({ blob: markdownToDocx(md), filename: translatedName(att.name.replace(/\.pdf$/i, ".docx"), langCode(lang)), label: lang });
        } else {
          throw new ApiFailure("invalid", "This file type can't be translated.");
        }
      }
      await this.report("elena");
      this.finish(
        {
          title: `${att.name} → ${langs.join(", ")}`,
          markdown: `# ${att.name}, translated\n\nElena translated your file into **${langs.join(" and ")}**. ${
            kind ? "Formatting, tables and layout are kept as they were." : "The PDF text is delivered as a Word document."
          }\n\nNames, numbers and links were left unchanged. Please have a native speaker review anything important before you send it.`,
          task: `Translate ${att.name}`,
          mode,
          extra: { kind: "files", files },
        },
        ["elena"],
      );
    } catch (err) {
      this.fail(err);
    } finally {
      this.end();
    }
  }

  /** Translate an existing result (Markdown) into one or more languages. */
  /** Deep research: Hana searches in two rounds and writes a long, cited report with a source table. */
  async research(task: string, context?: string) {
    const token = await this.begin(task, "doc", `Deep research: ${task}`);
    if (!token) return;
    try {
      await this.brief("hana", "dig deep on this one");
      this.work("hana", "Searching the web…");
      const t1 = window.setTimeout(() => this.work("hana", "Reading the sources…"), 9000);
      const t2 = window.setTimeout(() => this.work("hana", "Searching for what's missing…"), 20000);
      const t3 = window.setTimeout(() => this.work("hana", "Writing the report…"), 34000);
      let res;
      try {
        res = await api.deepResearch({ token, task, context: withProfile(context, 12000) });
      } finally {
        window.clearTimeout(t1);
        window.clearTimeout(t2);
        window.clearTimeout(t3);
      }
      const id = actions.addResult({ title: titleOf(res.markdown, task), markdown: res.markdown, task, mode: res.mode }).id;
      await this.report("hana");
      this.complete(id, [JASON, "hana"]);
      this.scene.setStatus(JASON, "Done! Hana's report is ready", "work", 4000);
      this.scene.cheer([JASON, "hana"]);
    } catch (err) {
      this.fail(err);
    } finally {
      this.end();
    }
  }

  /** "Revise this": Leo applies a change in plain words to a finished result; the new version is a new result. */
  async reviseResult(resultId: string, change: string) {
    const r = useStore.getState().results.find((x) => x.id === resultId);
    if (!r) return;
    const token = await this.begin(`revise “${r.title}”: ${change}`, "doc", `Revise “${r.title}”`);
    if (!token) return;
    try {
      await this.brief("leo", `revise “${r.title}”`);
      this.work("leo", "Revising…");
      const res = await api.reviseText({ token, markdown: r.markdown.slice(0, 30000), change: change.slice(0, 800) });
      const base = r.title.replace(/\s*\(revised(?: \d+)?\)$/, "");
      const n = useStore.getState().results.filter((x) => x.title.startsWith(base) && /\(revised(?: \d+)?\)$/.test(x.title)).length;
      const id = actions.addResult({
        title: `${base} (revised${n ? ` ${n + 1}` : ""})`,
        markdown: res.markdown,
        task: `Revise: ${change}`,
        mode: res.mode,
        ...(r.meeting ? { meeting: r.meeting } : {}),
      }).id;
      await this.report("leo");
      this.complete(id, [JASON, "leo"]);
      this.scene.setStatus(JASON, "Done! The new version is ready", "work", 4000);
    } catch (err) {
      this.fail(err);
    } finally {
      this.end();
    }
  }

  async translateResult(resultId: string, langs: string[]) {
    const r = useStore.getState().results.find((x) => x.id === resultId);
    if (!r) return;
    const token = await this.begin(`translate “${r.title}” into ${langs.join(" and ")}`, "translation", `Translate “${r.title}” → ${langs.join(", ")}`, langs);
    if (!token) return;
    try {
      await this.brief("elena", `translate “${r.title}”`);
      let lastId = "";
      for (const lang of langs) {
        this.work("elena", `Translating into ${lang}…`);
        const res = await api.translateText({ token, target: lang, markdown: r.markdown.slice(0, 30000) });
        lastId = actions.addResult({ title: `${titleOf(res.markdown, r.title)} (${lang})`, markdown: res.markdown, task: `Translate into ${lang}`, mode: res.mode }).id;
      }
      await this.report("elena");
      if (lastId) this.complete(lastId, [JASON, "elena"]);
      this.scene.setStatus(JASON, "Done! Translations are ready", "work", 4000);
      this.scene.cheer([JASON, "elena"]);
    } catch (err) {
      this.fail(err);
    } finally {
      this.end();
    }
  }
}

export function deckMarkdown(deck: DeckSpec): string {
  const lines = deck.slides.map((s, i) => {
    const body = [
      s.subtitle && `*${s.subtitle}*`,
      ...(s.bullets ?? []).map((b) => `- ${b}`),
      ...(s.left ?? []).map((b) => `- ${s.leftTitle ? `${s.leftTitle}: ` : ""}${b}`),
      ...(s.right ?? []).map((b) => `- ${s.rightTitle ? `${s.rightTitle}: ` : ""}${b}`),
      s.quote && `> ${s.quote}${s.author ? ` — ${s.author}` : ""}`,
      ...(s.stats ?? []).map((st) => `- **${st.value}** ${st.label}`),
      s.imageBrief && `*Image: ${s.imageBrief}*`,
    ].filter(Boolean);
    return `## ${i + 1}. ${s.title}\n\n${body.join("\n")}`;
  });
  return `# ${deck.title}\n\n${lines.join("\n\n")}\n\n*Content by Leo, design by Kenji.*`;
}
