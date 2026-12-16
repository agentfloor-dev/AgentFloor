import { create } from "zustand";
import type { AiMode, QuotaInfo } from "../shared/api";
import type { MeetingInfo, Minutes, MinutesTemplate, Transcript } from "../shared/meeting";
import type { EmployeeId } from "../shared/team";
import { getVisitorId, setCostGuard } from "./api";
import { costMeter } from "./trust/cost";
import type { Tone } from "./office/scene";
import { notify, type Notice } from "./notices";
import type { AnalysisPlan, DeckSpec, QueryResult, SheetProfile, WorkbookSpec } from "../shared/docs";
import type { Attachment } from "./docs/attach";
import type { Table } from "./docs/sheet";
import type { WorkbookIssue } from "./docs/workbook";
import type { GeneratedImage, ImageQuality, ImageSize, ImageStyle } from "../shared/images";
import type { SitePlan } from "../shared/site";
import type { AppArch, AppDesign, AppFile, AppQa, AppReview, AppSecurity, AppSpec } from "../shared/app";
import type { AppVersion } from "../shared/appkit";

export type ResultExtra =
  | { kind: "analysis"; file: string; table: Table; profile: SheetProfile; plan: AnalysisPlan; results: QueryResult[]; token: string }
  | { kind: "workbook"; spec: WorkbookSpec; blob: Blob; issues: WorkbookIssue[] }
  | { kind: "deck"; spec: DeckSpec; images?: Record<number, GeneratedImage> }
  | { kind: "files"; files: { blob: Blob; filename: string; label: string }[] }
  | { kind: "doc"; name: string; text: string }
  | { kind: "images"; images: GeneratedImage[]; request?: { prompt: string; size: ImageSize; quality: ImageQuality; style: ImageStyle } }
  | { kind: "site"; html: string; hero?: GeneratedImage; plan: SitePlan; token: string; revisions: number; fixes: string[]; published?: PublishedPage; remixOf?: string }
  | {
      kind: "app";
      spec: AppSpec;
      arch: AppArch;
      design: AppDesign;
      /** the clickable prototype (frontend/index.html) */
      html: string;
      /** everything else in the project: backend, database, tests, DevOps files */
      files: AppFile[];
      qa: AppQa;
      security: AppSecurity;
      review: AppReview;
      /** Ada's first verdict (before the fix round, if there was one) */
      firstVerdict: AppReview["verdict"];
      token: string;
      revisions: number;
      published?: PublishedPage;
      /** built as a remix of this gallery page */
      remixOf?: string;
      /** v1 → v2 …: each change after delivery, newest last */
      history?: AppVersion[];
      /** the version before the last change, for one step back */
      prev?: { html: string; files: AppFile[] } | null;
      /** Kofi's findings were sent to Mateo and Felix */
      secFixed?: boolean;
      /** level 2: Clara's store listing (edited in place) */
      listing?: import("../shared/appstore").StoreListing;
      /** level 2: the icon, 512 px (Pablo's painting or drawn from the app's colours) */
      icon?: { dataUrl: string; by: "pablo" | "code" };
      /** level 2: the published prototype's install link, once made installable */
      installable?: string;
      /** from Support Desk: what customers keep asking, as a fix list */
      fixes?: import("../shared/handoff").FixItem[];
    }
  | {
      kind: "launch";
      product: string;
      sections: LaunchSection[];
      /** Pablo's images for Freya's posts, by post day */
      postImages?: Record<string, import("../shared/images").GeneratedImage>;
      /** Pablo's moodboard from Sienna's brand */
      moodboard?: import("../shared/images").GeneratedImage;
      /** level 2: Camille's Product Hunt and Show HN kit */
      community?: { kit: import("../shared/launchday").CommunityKit; tryable: boolean; url: string };
      /** level 2: the launch-day board (date, time, time zone, what's on it, what's ticked) */
      day?: { date: string; time: string; tz: string; ph: boolean; hn: boolean; done: string[] };
      /** level 2: the published landing page whose waitlist the kit uses */
      waitlistSlug?: string;
    }
  | {
      kind: "launchweek";
      product: string;
      days: number;
      /** the numbers against the targets, worked out by code */
      rows: import("../shared/launchday").WeekRow[];
      /** the waitlist's real count when the report was made */
      waitlist?: number;
    }
  | {
      kind: "commerce";
      shop: string;
      sections: CommerceSection[];
      facts?: string;
      /** the product rows from the visitor's sheet (restock plan, week-on-week) */
      items?: import("../shared/commerce").ProductRow[];
      /** the reviews from the visitor's sheet, or pasted in later (Beatriz's dashboard) */
      reviews?: import("../shared/commerce").ReviewItem[];
      /** Beatriz's read of the reviews: themes, and per review its themes and a reply */
      reviewRead?: { themes: { name: string; tone: "good" | "bad" | "mixed" }[]; items: { stars: number | null; text: string; themes: number[]; reply: string }[] };
      /** Margot's listings in other languages */
      translations?: { language: import("../shared/commerce").CommerceLanguage; markdown: string }[];
      /** a lifestyle shot Pablo painted from Margot's listing */
      lifestyle?: import("../shared/images").GeneratedImage;
      /** level 2: the published page taking pre-orders */
      preorderSlug?: string;
      /** level 2: the feed's shop details and per-product links, photos and identifiers */
      feed?: { shopUrl: string; brand: string; currency: string; rows: Record<string, { link: string; image: string; gtin: string; mpn: string; availability: import("../shared/storefront").Availability; date: string }> };
      /** level 2: Elif's email flow and its waits (hours) */
      flow?: { emails: import("../shared/storefront").FlowEmail[]; waits: Partial<Record<import("../shared/storefront").FlowKey, number>>; offer: string; url: string };
      /** level 2: the forecast's settings and Owen's read of it */
      forecast?: { settings: import("../shared/storefront").ForecastSettings; read?: string; at?: number; figures?: string };
    }
  | ({ kind: "replay" } & import("../shared/account").MeetingReplay)
  | { kind: "onchain"; subject: string; sections: OnchainSection[]; facts?: string; chains: string[] }
  | { kind: "agent"; task: string; kit: import("../shared/agentstudio").AgentKit; token?: string; tokenExp?: number }
  | { kind: "support"; kit: import("../shared/supportdesk").SupportKit; token?: string; tokenExp?: number }
  | { kind: "monthly"; business: string; month: string; financeId: string | null; dataId: string | null; notes: string[] }
  | { kind: "yearend"; runId: string; business: string; year: number; money: import("../shared/yearend").YearMoney | null; numbers: import("../shared/yearend").YearNumbers | null; renew: import("../shared/yearend").Renewal[]; report: string; steps: { id: import("./yearend/yearend").YearStepId; resultId?: string; note?: string }[] }
  | { kind: "business"; runId: string; idea: string; brief: import("../shared/business").BusinessBrief; parts: { id: import("../shared/business").BusinessPartId; resultId?: string; note?: string }[] }
  | { kind: "finance"; kit: import("../shared/finance").FinanceKit; token?: string; tokenExp?: number }
  | { kind: "people"; kit: import("../shared/people").PeopleKit; token?: string; tokenExp?: number }
  | { kind: "legal"; kit: import("../shared/legal").LegalKit; token?: string; tokenExp?: number }
  | { kind: "podcast"; kit: import("../shared/podcast").PodcastKit }
  | { kind: "events"; kit: import("../shared/events").EventKit }
  | { kind: "datadesk"; kit: import("../shared/datadesk").DataKit; token?: string; tokenExp?: number; dash?: { id: string; url: string } }
  | { kind: "prospects"; list: import("../shared/trust").Prospect[]; brief: string }
  | { kind: "board"; views: import("../shared/trust").AdvisorView[]; verdict: import("../shared/trust").BoardVerdict }
  | { kind: "game"; task: string; kit: import("../shared/gamestudio").GameKit; token?: string; tokenExp?: number; published?: PublishedPage; remixOf?: string }
  | {
      kind: "creative";
      idea: string;
      sections: CreativeSection[];
      thumbnail?: import("../shared/images").GeneratedImage;
      thumbnailNote?: string;
      /** Pablo's sheet of six key frames from Soren's brief (3 × 2 grid) */
      frames?: import("../shared/images").GeneratedImage;
      /** Valentina's concepts 2 and 3, painted by Pablo, so all three thumbnails can be tested */
      concepts?: import("../shared/images").GeneratedImage[];
      /** the take the visitor picked to lead the thumbnail test (0 to 2) */
      thumbPick?: number;
      /** why Pablo didn't paint the frames during the run */
      framesNote?: string;
    };

/** A launch kit from Launch Studio: one section per specialist. */
export interface LaunchSection {
  role: import("../shared/launch").LaunchRole;
  who: EmployeeId;
  title: string;
  markdown: string;
}

/** A store kit from Commerce Desk: one section per specialist. */
export interface CommerceSection {
  role: import("../shared/commerce").CommerceRole;
  who: EmployeeId;
  title: string;
  markdown: string;
}

/** A video kit from Creative Studio: one section per specialist. */
/** A chain kit from Onchain Desk: one section per person, written from chain data read by code. */
export interface OnchainSection {
  role: import("../shared/onchain").OnchainRole;
  who: EmployeeId;
  title: string;
  markdown: string;
}
export interface CreativeSection {
  role: import("../shared/creative").CreativeRole;
  who: EmployeeId;
  title: string;
  markdown: string;
}

/** A result that is online at pages.agentfloor.works. */
export interface PublishedPage {
  slug: string;
  url: string;
  token: string;
  gallery: boolean;
  expiresAt: number;
  /** length of the HTML that is online (to offer "update" after changes) */
  htmlLength: number;
}

export type DocAction = "auto" | "analyze" | "read" | "translate";
export type OutputKind = "auto" | "text" | "research" | "sheet" | "slides" | "image" | "site" | "app" | "launch" | "commerce" | "creative" | "onchain" | "agent" | "game" | "support" | "finance" | "people" | "legal" | "podcast" | "events" | "datadesk" | "sales" | "board" | "debate" | "project" | "business";

export interface MeetingResult {
  minutes: Minutes;
  template: MinutesTemplate;
  info: MeetingInfo;
  transcript: Transcript;
  names: Record<number, string>;
  token: string;
  reviewed: boolean;
}

export interface Result {
  id: string;
  title: string;
  markdown: string;
  task: string;
  createdAt: number;
  mode: AiMode;
  meeting?: MeetingResult;
  extra?: ResultExtra;
  /** Where it was saved in Files (set by autosave, or up front by jobs that save themselves). */
  savedPath?: string;
  /** shared with you by someone in your private room */
  sharedBy?: string;
  /** what the AI models cost for this result, in all and per employee */
  cost?: import("../shared/trust").TaskCost;
  /** your review: approved, edited or rejected (no review yet: waiting for your OK) */
  review?: { state: "approved" | "rejected"; at: number; edited?: boolean; note?: string };
  /** Vera's QA check */
  qa?: import("../shared/trust").QaReport;
}

export type MeetingStep = "setup" | "recording" | "stopped" | "transcribing" | "speakers" | "writing";

export interface MeetingState {
  step: MeetingStep;
  info: MeetingInfo;
  templateId: string;
  source: "mic" | "mic+tab";
  language: string;
  elapsed: number;
  /** Longest recording allowed, fixed when recording starts (more for verified holders). */
  maxSeconds?: number;
  level: number;
  paused: boolean;
  audio?: Blob;
  audioName?: string;
  token?: string;
  transcript?: Transcript;
  names: Record<number, string>;
  error?: string;
  /** Collapsed to a small floating card so the office stays visible. */
  minimized: boolean;
}

export interface LogEntry {
  id: number;
  t: number;
  text: string;
  who?: EmployeeId;
}

export interface ChatMsg {
  role: "user" | "assistant";
  content: string;
  note?: boolean;
}

export type Tab = "result" | "activity" | "team";

interface State {
  visitorId: string;
  quota: QuotaInfo | null;
  lastMode: AiMode;
  statuses: Partial<Record<EmployeeId, { text: string; tone: Tone }>>;
  log: LogEntry[];
  running: boolean;
  results: Result[];
  currentResultId: string | null;
  lastWork: Partial<Record<EmployeeId, string>>;
  selected: EmployeeId | null;
  chatWith: EmployeeId | null;
  chats: Partial<Record<EmployeeId, ChatMsg[]>>;
  chatPending: EmployeeId | null;
  tab: Tab;
  tourStep: number | null;
  toast: string | null;
  sheetOpen: boolean;
  /** phone: the panel steps down to a slim bar so the office gets the screen */
  sheetMin: boolean;
  /** 2D or 3D office view (remembered in this browser). */
  view: "2d" | "3d";
  /** Employees the visitor sent somewhere (meeting room, sofa, coffee). */
  held: EmployeeId[];
  /** The meeting recorder dialog (null when closed). */
  meeting: MeetingState | null;
  notices: Notice[];
  attachment: Attachment | null;
  docAction: DocAction;
  docLangs: string[];
  docSheet: number;
  outputKind: OutputKind;
  /** text to put in the composer (e.g. a gallery remix); the composer takes it and clears it */
  draft: string | null;
  /** the gallery page the next website/app build remixes */
  remixOf: string | null;
  imageSize: ImageSize;
  imageQuality: ImageQuality;
  imageStyle: ImageStyle;
  /** A document Hana keeps on her desk for follow-up chat. */
  hanaDoc: { name: string; text: string } | null;
  /** a web page sent from the browser extension: goes with the next task as context */
  webPage: { title: string; url: string; text: string; selection: boolean } | null;
}

let logSeq = 0;

export const useStore = create<State>(() => ({
  visitorId: getVisitorId(),
  quota: null,
  lastMode: "normal",
  statuses: {},
  log: [],
  running: false,
  results: [],
  currentResultId: null,
  lastWork: {},
  selected: null,
  chatWith: null,
  chats: {},
  chatPending: null,
  tab: "result",
  tourStep: null,
  toast: null,
  sheetOpen: false,
  sheetMin: false,
  view: (() => { try { return localStorage.getItem("agentfloor.view") === "3d" ? "3d" : "2d"; } catch { return "2d"; } })(),
  held: [],
  meeting: null,
  notices: [],
  attachment: null,
  docAction: "auto",
  docLangs: [],
  docSheet: 0,
  outputKind: "auto",
  draft: null,
  remixOf: null,
  imageSize: "square",
  imageQuality: "fast",
  imageStyle: "auto",
  hanaDoc: null,
  webPage: null,
}));

export const actions = {
  log(text: string, who?: EmployeeId) {
    useStore.setState((s) => ({ log: [{ id: ++logSeq, t: Date.now(), text, who }, ...s.log].slice(0, 200) }));
  },
  setStatus(id: EmployeeId, text: string, tone: Tone) {
    useStore.setState((s) => ({ statuses: { ...s.statuses, [id]: { text, tone } } }));
  },
  setQuota(quota: QuotaInfo | undefined) {
    if (!quota) return;
    useStore.setState((s) => ({ quota, lastMode: quota.mode === "normal" ? s.lastMode : quota.mode }));
  },
  noteMode(mode: AiMode) {
    if (mode !== "normal") useStore.setState({ lastMode: mode });
  },
  setSavedPath(id: string, savedPath: string) {
    useStore.setState((s) => ({ results: s.results.map((r) => (r.id === id ? { ...r, savedPath } : r)) }));
  },
  addResult(r: Omit<Result, "id" | "createdAt">) {
    // the cost meter hands over what this task cost (a result without AI work costs nothing)
    const cost = r.cost ?? costMeter.take();
    const res: Result = { ...r, ...(cost.usd > 0 ? { cost } : {}), id: crypto.randomUUID(), createdAt: Date.now() };
    useStore.setState((s) => ({
      results: [res, ...s.results].slice(0, 20),
      currentResultId: res.id,
      tab: "result",
      sheetOpen: true,
    }));
    notify({ title: res.meeting ? "Minutes ready" : "Result ready", body: res.title, resultId: res.id });
    return res;
  },
  updateResult(id: string, markdown: string) {
    useStore.setState((s) => ({ results: s.results.map((r) => (r.id === id ? { ...r, markdown } : r)) }));
  },
  updateExtra(id: string, extra: ResultExtra) {
    useStore.setState((s) => ({ results: s.results.map((r) => (r.id === id ? { ...r, extra } : r)) }));
  },
  toast(msg: string) {
    useStore.setState({ toast: msg });
    window.setTimeout(() => {
      if (useStore.getState().toast === msg) useStore.setState({ toast: null });
    }, 4500);
  },
};

export function titleOf(markdown: string, fallback: string): string {
  const m = markdown.match(/^#\s+(.+)$/m);
  const t = (m?.[1] ?? fallback).replace(/[*_`]/g, "").trim();
  return t.length > 80 ? `${t.slice(0, 79)}…` : t;
}

// the cost cap applies while a task or a studio job runs
setCostGuard(() => useStore.getState().running);
