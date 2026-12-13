import type {
  ApiError,
  ChatReq,
  ChatRes,
  ManagerStepReq,
  ManagerStepRes,
  TriageRes,
  QuotaInfo,
  StaffStepReq,
  StaffStepRes,
  TaskStartReq,
  TaskStartRes,
} from "../shared/api";
import { costMeter, useCost } from "./trust/cost";
import { fmtUsd } from "../shared/trust";
/** Set by the app: whether a task is running now (the cap applies to running tasks only). */
let costGuard: () => boolean = () => false;
export const setCostGuard = (f: () => boolean) => (costGuard = f);
import type { MeetingInfo, MeetingStartRes, MinutesRes, MinutesTemplate, TranscribeRes } from "../shared/meeting";
import type { AnalysisPlan, DeckSpec, TextRes, WorkbookSpec } from "../shared/docs";
import type { ImageBrief, ImageQuality, ImageRes, ImageSize } from "../shared/images";
import type { ShareCreateReq, ShareCreateRes } from "../shared/share";
import type { HolderStatus, Poll } from "../shared/holder";
import type { PlanRes, VisionRes } from "../shared/extras";
import type { SitePlan, SiteStartRes } from "../shared/site";
import type { AppRole, AppStartRes } from "../shared/app";
import type { BringReq, BringRes } from "../shared/appkit";
import type { GalleryItem, PagePublishReq, PagePublishRes } from "../shared/pages";
import type { DebatePlan } from "../shared/debate";
import type { LaunchRole, LaunchStartRes } from "../shared/launch";
import type { CommerceLanguage, CommerceReplyRes, CommerceReviewsRes, CommerceRole, CommerceStartRes, ReviewItem } from "../shared/commerce";
import type { CreativeRole, CreativeStartRes, CreativeVoiceRes, VoiceoverVoice } from "../shared/creative";
import type { RecipePublishRes, SharedRecipe } from "../shared/recipes";
import type { JobsRes, JobWithResult, LeaderboardRes } from "../shared/community";
import type { EotwRes, PetRes, WeeklyIssue, WeeklyRes } from "../shared/weekly";
import type { SantaRes } from "../shared/holiday";
import type { ContestClaim, ContestRes } from "../shared/contest";
import type { StandupRes } from "../shared/standup";
import type { BattleRes, Side } from "../shared/battle";
import type { PingPongRes } from "../shared/pingpong";
import type { CardRes, RefClaimRes, RewardsMe } from "../shared/rewards";
import type { ChartRes, ContractRead, LinkedRes, SignCheck, SnapshotRes } from "../shared/onchainplus";
import type { FlowsRes, MacroRes, PortfolioRes, PulseRes, TxRes } from "../shared/octio";
import type { HitsRes } from "../shared/hits";
import type { AskListRes, AskReq, AskRes, BanterRes, TodayRes } from "../shared/frontdesk";
import { contestTestAt } from "./contestClock";

/** Local testing only: pretend it's another moment of the contest (the server honours it only locally). */
const contestAt = (sep: "?" | "&") => {
  const at = contestTestAt();
  return at ? `${sep}at=${at}` : "";
};
import type { Account, Schedule, SyncItem } from "../shared/account";
import type { EmployeeId } from "../shared/team";
import type { FolderCheckReq, FolderCheckRes } from "../shared/folder";
import { humanToken } from "./turnstile";

export class ApiFailure extends Error {
  constructor(
    public code: ApiError["code"] | "network",
    message: string,
    public quota?: QuotaInfo,
  ) {
    super(message);
  }
}

// Owner mode: opening the app once with ?owner=<OWNER_TOKEN> remembers it in this browser.
const OWNER_KEY = "agentfloor.owner";
try {
  const u = new URL(location.href);
  const t = u.searchParams.get("owner");
  if (t && /^[A-Za-z0-9_-]{24,128}$/.test(t)) {
    localStorage.setItem(OWNER_KEY, t);
    u.searchParams.delete("owner");
    history.replaceState(null, "", u.toString());
  }
} catch {
  /* not in a browser */
}
export const ownerToken = () => {
  try {
    return localStorage.getItem(OWNER_KEY);
  } catch {
    return null;
  }
};
const ACCOUNT_KEY = "agentfloor.account";
/** The signed-in account's session (sent as X-Account). */
export const accountToken = () => {
  try {
    return localStorage.getItem(ACCOUNT_KEY);
  } catch {
    return null;
  }
};
export const setAccountToken = (t: string | null) => {
  try {
    if (t) localStorage.setItem(ACCOUNT_KEY, t);
    else localStorage.removeItem(ACCOUNT_KEY);
  } catch {
    /* storage blocked */
  }
};

export function leaveOwnerMode() {
  localStorage.removeItem(OWNER_KEY);
  location.reload();
}

/** The browser's signed holder pass (set by the holder panel): holders keep the main models in light mode. */
let holderPass: string | null = null;
export const setHolderPass = (p: string | null) => (holderPass = p);

async function call<T>(path: string, init: RequestInit): Promise<T> {
  // your cost cap: a running task stops before it spends more (the meter counts what came back so far)
  if (costMeter.overCap() && costGuard()) {
    throw new ApiFailure("cap", `This task reached your cost cap of ${fmtUsd(useCost.getState().cap ?? 0)}. Raise it in Office → Cost cap to let it go on.`);
  }
  let res: Response;
  try {
    const jsonBody = typeof init.body === "string";
    const owner = ownerToken();
    const account = accountToken();
    res = await fetch(path, {
      ...init,
      headers: { ...(jsonBody ? { "Content-Type": "application/json" } : {}), ...(owner ? { "X-Owner-Token": owner } : {}), ...(account ? { "X-Account": account } : {}), ...(holderPass ? { "X-Holder-Pass": holderPass } : {}), ...init.headers },
    });
  } catch (err) {
    if ((err as Error).name === "AbortError") throw err;
    throw new ApiFailure("network", "Can't reach the office right now. Check your connection and try again.");
  }
  const usd = Number(res.headers.get("X-AI-Cost"));
  if (usd > 0) {
    let who: string | undefined;
    try {
      who = typeof init.body === "string" ? (JSON.parse(init.body) as { employeeId?: string }).employeeId : undefined;
    } catch {
      who = undefined;
    }
    costMeter.add(path, usd, who);
  }
  const data = (await res.json().catch(() => null)) as (T & Partial<ApiError>) | null;
  if (!res.ok || !data) {
    throw new ApiFailure(data?.code ?? "internal", data?.error ?? `Request failed (${res.status}).`, data?.quota);
  }
  return data;
}

const post = <T>(path: string, body: unknown, signal?: AbortSignal, headers?: Record<string, string>) =>
  call<T>(path, { method: "POST", body: JSON.stringify(body), signal, headers });

/** POST that needs a fresh human check (anything that uses quota). */
async function postHuman<T>(path: string, body: unknown, action: string, signal?: AbortSignal, extra: Record<string, string> = {}): Promise<T> {
  let token: string | null;
  try {
    token = await humanToken(action);
  } catch (err) {
    throw new ApiFailure("human", (err as Error).message);
  }
  return post<T>(path, body, signal, { ...extra, ...(token ? { "X-Turnstile": token } : {}) });
}

let chatPassValue: string | null = null;

export const api = {
  quota: (visitorId: string) => call<QuotaInfo>(`/api/quota?visitorId=${encodeURIComponent(visitorId)}`, { method: "GET" }),
  startTask: (b: TaskStartReq) => postHuman<TaskStartRes>("/api/task/start", b, "task"),
  managerStep: (b: ManagerStepReq, signal?: AbortSignal) => post<ManagerStepRes>("/api/agent/manager", b, signal),
  staffStep: (b: StaffStepReq, signal?: AbortSignal) => post<StaffStepRes>("/api/agent/staff", b, signal),
  triage: (b: { token: string; task: string }, signal?: AbortSignal) => post<TriageRes>("/api/agent/triage", b, signal),
  chat: async (b: ChatReq) => {
    const res = chatPassValue ? await post<ChatRes>("/api/agent/chat", b, undefined, { "X-Chat-Pass": chatPassValue }).catch((err) => {
      if (err instanceof ApiFailure && err.code === "human") {
        chatPassValue = null;
        return null;
      }
      throw err;
    }) : null;
    const out = res ?? (await postHuman<ChatRes>("/api/agent/chat", b, "chat"));
    if (out.chatPass) chatPassValue = out.chatPass;
    return out;
  },

  vision: (b: { token: string; task: string; image: string }, signal?: AbortSignal) => post<VisionRes>("/api/vision", b, signal),
  plan: (b: { visitorId: string; goal: string }) => postHuman<PlanRes>("/api/plan", b, "plan"),
  desks: (visitorId: string) => call<import("../shared/desks").DesksRes>(`/api/desks?visitorId=${encodeURIComponent(visitorId)}`, { method: "GET" }),
  deskSave: (b: import("../shared/desks").DeskSave) => postHuman<{ desk: import("../shared/desks").DeskCard }>("/api/desks", b, "desk"),
  deskRelease: (b: { visitorId: string }) => post<{ ok: true }>("/api/desks/release", b),
  deskReport: (b: { visitorId: string; id: string }) => post<{ ok: true }>("/api/desks/report", b),
  businessBrief: (b: { visitorId: string; idea: string }) => postHuman<{ brief: import("../shared/business").BusinessBrief }>("/api/business/brief", b, "plan"),
  /** a short clip of an employee reading out loud (MP3) */
  speak: async (b: { visitorId: string; text: string; voice: string }): Promise<Blob> => {
    let res: Response;
    try {
      const owner = ownerToken();
      res = await fetch("/api/speak", { method: "POST", headers: { "Content-Type": "application/json", ...(owner ? { "X-Owner-Token": owner } : {}) }, body: JSON.stringify(b) });
    } catch {
      throw new ApiFailure("network", "Can't reach the office right now. Check your connection and try again.");
    }
    if (!res.ok) {
      const d = (await res.json().catch(() => null)) as Partial<ApiError> | null;
      throw new ApiFailure(d?.code ?? "internal", d?.error ?? `Request failed (${res.status}).`);
    }
    return res.blob();
  },
  holderStatus: (v: string) => call<HolderStatus>(`/api/holder/status?v=${encodeURIComponent(v)}`, { method: "GET" }),
  holderPoll: (v: string) => call<{ poll: Poll | null }>(`/api/holder/poll?v=${encodeURIComponent(v)}`, { method: "GET" }),
  holderNonce: (visitorId: string) => post<{ message: string }>("/api/holder/nonce", { visitorId }),
  holderVerify: (b: { visitorId: string; message: string; signature: string }) => post<HolderStatus>("/api/holder/verify", b),
  holderUnlink: (visitorId: string) => post<HolderStatus>("/api/holder/unlink", { visitorId }),
  holderVote: (b: { visitorId: string; pollId: number; option: number }) => post<{ poll: Poll | null }>("/api/holder/vote", b),
  /** Burn for more: claim extra tasks for a burn the visitor made from their verified wallet. */
  holderBurn: (b: { visitorId: string; tx: string }) => post<import("../shared/holder").BurnClaimRes>("/api/holder/burn", b),
  /** A short spoken request, as text (the audio is not kept). */
  voice: async (visitorId: string, audio: Blob) => {
    let token: string | null;
    try {
      token = await humanToken("voice");
    } catch (err) {
      throw new ApiFailure("human", (err as Error).message);
    }
    return call<{ text: string }>(`/api/voice/transcribe?v=${encodeURIComponent(visitorId)}`, {
      method: "POST",
      body: audio,
      headers: { "Content-Type": audio.type.split(";")[0] || "audio/webm", ...(token ? { "X-Turnstile": token } : {}) },
    });
  },
  meetingStart: (visitorId: string) => postHuman<MeetingStartRes>("/api/meeting/start", { visitorId }, "meeting"),
  transcribe: (token: string, audio: Blob) =>
    call<TranscribeRes>("/api/meeting/transcribe", {
      method: "POST",
      body: audio,
      // in a header, not the address: addresses end up in logs
      headers: { "Content-Type": audio.type || "audio/webm", "X-Meeting-Token": token },
    }),
  suggestNames: (token: string, transcript: string, attendees: string) =>
    post<{ names: Record<number, string> }>("/api/meeting/suggest-names", { token, transcript, attendees }),
  minutes: (b: { token: string; transcript: string; info: MeetingInfo; template: MinutesTemplate; language: string }) =>
    post<MinutesRes>("/api/meeting/minutes", {
      ...b,
      template: { id: b.template.id, name: b.template.name, description: b.template.description, sections: b.template.sections },
    }),
  sheetPlan: (b: { token: string; question: string; profile: string }) => post<{ plan: AnalysisPlan | null; mode: string }>("/api/docs/sheet-plan", b),
  sheetReport: (b: { token: string; question: string; profile: string; results: string }) => post<TextRes>("/api/docs/sheet-report", b),
  workbook: (b: { token: string; task: string; context?: string }) => post<{ spec: WorkbookSpec; mode: TextRes["mode"] }>("/api/docs/workbook", b),
  deckOutline: (b: { token: string; task: string; context?: string }) => post<TextRes>("/api/docs/deck-outline", b),
  deckDesign: (b: { token: string; task: string; outline: string }) => post<{ deck: DeckSpec; mode: TextRes["mode"] }>("/api/docs/deck-design", b),
  readDoc: (b: { token: string; task: string; name: string; document: string }) => post<TextRes>("/api/docs/read", b),
  translate: (b: { token: string; target: string; items: string[][] }) => post<{ items: string[][]; mode: TextRes["mode"] }>("/api/docs/translate", b),
  translateText: (b: { token: string; target: string; markdown: string }) => post<TextRes>("/api/docs/translate-text", b),
  reviseText: (b: { token: string; markdown: string; change: string }) => post<TextRes>("/api/docs/revise-text", b),
  deepResearch: (b: { token: string; task: string; context?: string }) => post<TextRes>("/api/research", b),

  generateImage: (b: { visitorId: string; prompt: string; size: ImageSize; quality: ImageQuality }, signal?: AbortSignal) =>
    postHuman<ImageRes>("/api/image/generate", b, "image", signal),
  imageBrief: (b: { token: string; task: string; context?: string }, signal?: AbortSignal) => post<ImageBrief>("/api/image/brief", b, signal),

  siteStart: (b: { visitorId: string; task: string }) => postHuman<SiteStartRes>("/api/site/start", b, "site"),
  sitePlan: (b: { token: string; task: string; context?: string }) => post<{ plan: SitePlan; mode: TextRes["mode"] }>("/api/site/plan", b),
  siteBuild: (b: { token: string; task: string; plan: string; hasImage: boolean }) => post<{ html: string; mode: TextRes["mode"] }>("/api/site/build", b),
  siteRevise: (b: { token: string; html: string; change: string; hasImage: boolean }) => post<{ html: string; mode: TextRes["mode"] }>("/api/site/revise", b),

  folderCheck: (b: FolderCheckReq, signal?: AbortSignal) => post<FolderCheckRes>("/api/folder/check", b, signal),

  appStart: (b: { visitorId: string; task: string }) => postHuman<AppStartRes>("/api/app/start", b, "app"),

  debatePlan: (b: { token: string; topic: string; context?: string }) => post<{ plan: DebatePlan; mode: TextRes["mode"] }>("/api/debate/plan", b),
  debateTurn: (b: { token: string; topic: string; speaker: EmployeeId; stance: string; transcript: string; phase: "open" | "reply" | "answer" | "close"; lang: string }) =>
    post<{ line: string; mode: TextRes["mode"] }>("/api/debate/turn", b),
  debateMinutes: (b: { token: string; topic: string; transcript: string; lang: string }) => post<{ markdown: string; mode: TextRes["mode"] }>("/api/debate/minutes", b),

  accountWalletNonce: (b: { visitorId: string; address: string; chainId: number; purpose?: "signin" | "link" }) => postHuman<{ message: string }>("/api/account/wallet/nonce", b, "signin"),
  accountWalletLink: (b: { visitorId: string; message: string; signature: string }) => post<{ account: Account }>("/api/account/wallet/link", b),
  accountWalletUnlink: () => post<{ account: Account }>("/api/account/wallet/unlink", {}),
  accountWalletLinkCode: () => post<{ url: string; expiresAt: number }>("/api/account/wallet/link-code", {}),
  accountWalletLinkPeek: (code: string) => post<{ email: string | null; hasWallet: boolean }>("/api/account/wallet/link-code/peek", { code }),
  accountWalletLinkWithCode: (b: { code: string; visitorId: string; message: string; signature: string }) => post<{ email: string | null; address: string }>("/api/account/wallet/link-code/verify", b),
  accountEmailAdd: (b: { visitorId: string; email: string }) => postHuman<{ ok: true }>("/api/account/email/add", b, "signin"),
  accountEmailAddVerify: (token: string) => post<{ email: string }>("/api/account/email/add/verify", { token }),
  accountWalletVerify: (b: { visitorId: string; message: string; signature: string }) => post<{ token: string; account: Account }>("/api/account/wallet/verify", b),
  accountEmailAvailable: () => call<{ available: boolean }>("/api/account/email/available", { method: "GET" }),
  accountEmail: (b: { visitorId: string; email: string }) => postHuman<{ ok: true }>("/api/account/email", b, "signin"),
  accountEmailPeek: (token: string, visitorId: string) => post<{ email: string; sameBrowser: boolean }>("/api/account/email/peek", { token, visitorId }),
  accountEmailVerify: (token: string, visitorId: string) => post<{ token: string; account: Account; sameBrowser: boolean }>("/api/account/email/verify", { token, visitorId }),
  accountMe: () => call<{ account: Account }>("/api/account/me", { method: "GET" }),
  accountSignOut: () => post<{ ok: true }>("/api/account/signout", {}),
  accountDelete: () => post<{ ok: true }>("/api/account/delete", {}),
  syncPull: (since: number) => call<{ items: SyncItem[]; more: boolean }>(`/api/account/items?since=${since}`, { method: "GET" }),
  syncPush: (items: SyncItem[]) => post<{ ok: true; skipped: string[] }>("/api/account/items", { items }),
  schedules: () => call<{ schedules: Schedule[] }>("/api/account/schedules", { method: "GET" }),
  scheduleSave: (b: Record<string, unknown>) => post<{ schedules: Schedule[] }>("/api/account/schedules", b),
  scheduleDelete: (id: string) => post<{ ok: true }>(`/api/account/schedules/${encodeURIComponent(id)}/delete`, {}),
  scheduleRun: (id: string) => post<{ ok: true }>(`/api/account/schedules/${encodeURIComponent(id)}/run`, {}),

  notionPage: (b: { visitorId: string; token: string; parent: string; title: string; markdown: string }) => post<{ url: string }>("/api/notion/page", b),

  launchStart: (b: { visitorId: string; task: string }) => postHuman<LaunchStartRes>("/api/launch/start", b, "launch"),
  launchStep: (role: LaunchRole, b: { token: string; task: string; context?: string; brief: string }) => post<{ markdown: string; mode: TextRes["mode"] }>(`/api/launch/${role}`, b),
  launchRedo: (b: { token: string; role: LaunchRole; task: string; brief: string; current: string; change: string }) => post<{ markdown: string; mode: TextRes["mode"] }>("/api/launch/redo", b),
  launchReview: (b: { token: string; product: string; numbers: string; brief: string }) => post<{ markdown: string; mode: TextRes["mode"] }>("/api/launch/review", b),
  launchCommunity: (b: { token: string; product: string; brief: string; tryable: boolean; url: string }) => post<{ kit: import("../shared/launchday").CommunityKit; mode: TextRes["mode"] }>("/api/launch/community", b),
  waitlistSet: (slug: string, b: { token: string; on: boolean; name: string; preorder?: import("../shared/storefront").PreorderConfig }) => post<import("../shared/launchday").WaitlistRes>(`/api/pages/${encodeURIComponent(slug)}/waitlist`, b),
  waitlistList: (slug: string, token: string) => post<import("../shared/launchday").WaitlistRes>(`/api/pages/${encodeURIComponent(slug)}/waitlist/list`, { token }),
  waitlistRemove: (slug: string, token: string, email: string) => post<import("../shared/launchday").WaitlistRes>(`/api/pages/${encodeURIComponent(slug)}/waitlist/remove`, { token, email }),
  waitlistClear: (slug: string, token: string) => post<import("../shared/launchday").WaitlistRes>(`/api/pages/${encodeURIComponent(slug)}/waitlist/clear`, { token }),
  onchainStart: (b: { visitorId: string; task: string; context?: string }) => postHuman<import("../shared/onchain").OnchainStartRes>("/api/onchain/start", b, "onchain"),
  onchainCompare: (b: { visitorId: string; a: string; b: string }) => post<import("../shared/onchain").CompareRes>("/api/onchain/compare", b),
  /** Verified news from our partner Paparazzi (read by the server; no limits used). */
  newsLobby: () => call<import("../shared/news").LobbyNews & { off?: boolean }>("/api/news/lobby", { method: "GET" }),
  newsToken: (q: { address?: string | null; symbol?: string | null; name?: string | null }) =>
    call<import("../shared/news").TokenNews & { off?: boolean }>(
      `/api/news/token?${new URLSearchParams(Object.entries(q).filter(([, v]) => !!v) as [string, string][]).toString()}`,
      { method: "GET" },
    ),
  onchainBurns: (chain: string, token: string) => call<import("../shared/onchain").BurnReport>(`/api/onchain/burns?chain=${encodeURIComponent(chain)}&token=${encodeURIComponent(token)}`, { method: "GET" }),
  financeStart: (b: { visitorId: string; task: string; context?: string }) => postHuman<import("../shared/finance").FinanceStartRes>("/api/finance/start", b, "finance"),
  financeStep: (role: import("../shared/finance").FinanceRole, b: { token: string; task: string; context?: string; facts: string; brief: string; merchants?: { name: string; dir: "in" | "out"; n: number }[] }) =>
    post<{ text: string; mode: TextRes["mode"] }>(`/api/finance/${role}`, b),
  peopleStart: (b: { visitorId: string; task: string; context?: string }) => postHuman<import("../shared/people").PeopleStartRes>("/api/people/start", b, "people"),
  peopleStep: (role: import("../shared/people").PeopleRole, b: { token: string; task: string; context?: string; brief: string }) => post<{ text: string; mode: TextRes["mode"] }>(`/api/people/${role}`, b),
  peopleScreen: (b: { token: string; role: string; criteria: { name: string; weight: number }[]; candidates: { id: string; text: string }[] }) => post<{ text: string; mode: TextRes["mode"] }>("/api/people/screen", b),
  peopleAsk: (b: { visitorId: string; question: string; handbook: string }) => post<{ text: string; quota: QuotaInfo }>("/api/people/ask", b),
  legalStart: (b: { visitorId: string; task: string; context?: string }) => postHuman<import("../shared/legal").LegalStartRes>("/api/legal/start", b, "legal"),
  legalStep: (role: import("../shared/legal").LegalRole, b: { token: string; task: string; context?: string; brief: string }) => post<{ text: string; mode: TextRes["mode"] }>(`/api/legal/${role}`, b),
  legalReview: (b: { token: string; side: string; text: string }) => post<{ text: string; mode: TextRes["mode"] }>("/api/legal/review", b),
  legalAsk: (b: { visitorId: string; question: string; contract: string }) => post<{ text: string; quota: QuotaInfo }>("/api/legal/ask", b),
  // Legal Desk level 2: Declan's redline, the live privacy scan, and contracts signed online
  legalRedline: (b: { token: string; side: string; text: string; clauses: { ref: string; topic: string; level: "red" | "amber"; quote: string; means: string; ask: string }[] }) => post<{ text: string; mode: TextRes["mode"] }>("/api/legal/redline", b),
  legalScan: (b: { token: string; url: string }) => post<{ scan: import("../shared/legalplus").ScanResult }>("/api/legal/scan", b),
  podcastStart: (b: { visitorId: string; task: string }) => postHuman<import("../shared/podcast").PodcastStartRes>("/api/podcast/start", b, "podcast"),
  podcastWrite: (b: import("zod").input<typeof import("../shared/podcast").podcastWriteSchema>) => post<{ text: string; mode: TextRes["mode"] }>("/api/podcast/write", b),
  podcastVoice: (b: import("zod").input<typeof import("../shared/podcast").podcastVoiceSchema>) => post<import("../shared/podcast").PodcastVoiceRes>("/api/podcast/voice", b),
  podcastSource: (b: { token: string; url: string }) => post<import("../shared/podcast").PodcastSourceRes>("/api/podcast/source", b),
  podcastGuest: (b: { token: string; k: number; q: string; mp3: string }) => post<import("../shared/podcast").PodcastGuestRes>("/api/podcast/guest", b),
  podcastStats: (b: { id: string; key: string }) => post<import("../shared/podcast").PodcastStats>("/api/podcast/stats", b),
  podcastPublish: (b: import("zod").input<typeof import("../shared/podcast").podcastPublishSchema>) => post<import("../shared/podcast").PodcastPublishRes>("/api/podcast/publish", b),
  podcastEdit: (b: import("zod").input<typeof import("../shared/podcast").podcastEditSchema>) => post<{ ok: true }>("/api/podcast/edit", b),
  podcastDelete: (b: { id: string; key: string; n?: number }) => post<{ ok: true }>("/api/podcast/delete", b),
  podcastCover: (b: { id: string; key: string; cover: { dataUrl: string; sig: string } }) => post<{ ok: true }>("/api/podcast/cover", b),
  eventsStart: (b: { visitorId: string; task: string }) => postHuman<import("../shared/events").EventsStartRes>("/api/events/start", b, "events"),
  eventsStep: (step: "plan" | "comms", b: { token: string; task: string; today: string; brief?: string; context?: string }) => post<{ text: string; mode: TextRes["mode"] }>(`/api/events/${step}`, b),
  eventPublish: (b: { visitorId: string; event: import("../shared/events").EventPage; series?: { fromId: string; fromKey: string } }) => postHuman<{ id: string; key: string; url: string; seriesId: string | null; quota: QuotaInfo }>("/api/events/publish", b, "publish"),
  eventScan: (b: { id: string; key: string; ticket: string }) => post<import("../shared/eventslive").ScanResult>("/api/events/scan", b),
  eventQuestion: (b: { id: string; key: string; q: number; state: import("../shared/eventslive").QuestionState }) => post<{ ok: true; qna: import("../shared/eventslive").Question[] }>("/api/events/question", b),
  eventSeries: (b: { id: string; key: string }) => post<import("../shared/eventslive").SeriesOwnerRes>("/api/events/series", b),
  eventUpdate: (b: { id: string; key: string; event: import("../shared/events").EventPage }) => post<{ ok: true }>("/api/events/update", b),
  eventOwner: (b: { id: string; key: string }) => post<import("../shared/events").EventOwnerRes>("/api/events/owner", b),
  eventCheckin: (b: { id: string; key: string; rsvp: number; in: boolean }) => post<{ ok: true }>("/api/events/checkin", b),
  eventDelete: (b: { id: string; key: string }) => post<{ ok: true }>("/api/events/delete", b),
  dataStart: (b: { visitorId: string; task: string }) => postHuman<import("../shared/datadesk").DataStartRes>("/api/datadesk/start", b, "datadesk"),
  dataStep: (step: "read" | "weekly" | "ask" | "monthly", b: { token: string; task: string; facts: string; question?: string }) => post<{ text: string; mode: TextRes["mode"] }>(`/api/datadesk/${step}`, b),
  dashPublish: (b: { visitorId: string; dash: import("../shared/datadesk").DashPage }) => postHuman<{ id: string; key: string; url: string; quota: QuotaInfo }>("/api/datadesk/publish", b, "publish"),
  dashUpdate: (b: { id: string; key: string; dash: import("../shared/datadesk").DashPage }) => post<{ ok: true }>("/api/datadesk/update", b),
  dashViews: (b: { id: string; key: string }) => post<{ views: number; updated: number; expires: number }>("/api/datadesk/views", b),
  dashDelete: (b: { id: string; key: string }) => post<{ ok: true }>("/api/datadesk/delete", b),
  esignPublish: (b: { visitorId: string; doc: import("../shared/legalplus").SignDoc }) =>
    postHuman<{ id: string; token: string; hash: string; links: { role: string; url: string }[]; track: import("../shared/legalplus").SignTrack; quota: QuotaInfo }>("/api/esign", b, "publish"),
  esignStatus: (id: string, token: string) => post<{ track: import("../shared/legalplus").SignTrack | null }>(`/api/esign/${encodeURIComponent(id)}/status`, { token }),
  esignCopy: (id: string, token: string) => post<{ copy: import("../shared/legalplus").SignedCopy }>(`/api/esign/${encodeURIComponent(id)}/copy`, { token }),
  esignVoid: (id: string, token: string) => post<{ track: import("../shared/legalplus").SignTrack }>(`/api/esign/${encodeURIComponent(id)}/void`, { token }),
  esignDelete: (id: string, token: string) => post<{ ok: true }>(`/api/esign/${encodeURIComponent(id)}/delete`, { token }),
  // People Desk level 2: the job page and its applications, panel scorecards, the welcome page
  hireJobPublish: (b: { visitorId: string; business: string; job: import("../shared/peopleplus").JobPage | Omit<import("../shared/peopleplus").JobPage, "business" | "questions">; questions: string[] }) =>
    postHuman<{ id: string; token: string; url: string; track: import("../shared/peopleplus").JobTrack; quota: QuotaInfo }>("/api/hire/jobs", b, "publish"),
  hireJobStatus: (id: string, token: string) => post<{ track: import("../shared/peopleplus").JobTrack | null }>(`/api/hire/jobs/${encodeURIComponent(id)}/status`, { token }),
  hireJobFile: (id: string, token: string, n: number) => post<{ name: string; kind: import("../shared/peopleplus").CvKind; data: string }>(`/api/hire/jobs/${encodeURIComponent(id)}/apps/${n}/file`, { token }),
  hireJobAppDelete: (id: string, token: string, n: number) => post<{ track: import("../shared/peopleplus").JobTrack }>(`/api/hire/jobs/${encodeURIComponent(id)}/apps/${n}/delete`, { token }),
  hireJobClose: (id: string, token: string, closed: boolean) => post<{ track: import("../shared/peopleplus").JobTrack }>(`/api/hire/jobs/${encodeURIComponent(id)}/close`, { token, closed }),
  hireJobDelete: (id: string, token: string) => post<{ ok: true }>(`/api/hire/jobs/${encodeURIComponent(id)}/delete`, { token }),
  hirePanelCreate: (b: { visitorId: string; doc: import("../shared/peopleplus").PanelDoc }) => postHuman<{ id: string; token: string; links: { name: string; url: string }[] }>("/api/hire/panels", b, "publish"),
  hirePanelStatus: (id: string, token: string) => post<{ doc: import("../shared/peopleplus").PanelDoc | null; subs: import("../shared/peopleplus").PanelSubmission[] | null }>(`/api/hire/panels/${encodeURIComponent(id)}/status`, { token }),
  hirePanelDelete: (id: string, token: string) => post<{ ok: true }>(`/api/hire/panels/${encodeURIComponent(id)}/delete`, { token }),
  hireWelcomeCreate: (b: { visitorId: string; doc: import("../shared/peopleplus").WelcomeDoc }) =>
    postHuman<{ id: string; token: string; url: string; track: import("../shared/peopleplus").WelcomeTrack; quota: QuotaInfo }>("/api/hire/welcome", b, "publish"),
  hireWelcomeStatus: (id: string, token: string) => post<{ track: import("../shared/peopleplus").WelcomeTrack | null }>(`/api/hire/welcome/${encodeURIComponent(id)}/status`, { token }),
  hireWelcomeDelete: (id: string, token: string) => post<{ ok: true }>(`/api/hire/welcome/${encodeURIComponent(id)}/delete`, { token }),
  financeAsk: (b: { visitorId: string; question: string; categories: string[]; merchants: string[]; months: string[] }) => post<{ text: string; quota: QuotaInfo }>("/api/finance/ask", b),
  // Finance Desk level 2: receipts read, Evelyn's month close, and invoices clients can pay
  financeReceipts: (b: { token: string; currency: string; images: string[] }) => post<{ receipts: Omit<import("../shared/financeplus").Receipt, "id" | "name">[] }>("/api/finance/receipts", b),
  financeClose: (b: { token: string; business: string; figures: string; brief: string }) => post<{ markdown: string; mode: TextRes["mode"] }>("/api/finance/close-read", b),
  invoicePublish: (b: { visitorId: string; invoice: import("../shared/financeplus").InvoiceData }) =>
    postHuman<{ id: string; url: string; token: string; track: import("../shared/financeplus").InvoiceTrack; quota: QuotaInfo }>("/api/invoice", b, "publish"),
  invoiceUpdate: (id: string, b: { token: string; invoice: import("../shared/financeplus").InvoiceData }) => post<{ id: string; url: string; track: import("../shared/financeplus").InvoiceTrack }>(`/api/invoice/${encodeURIComponent(id)}/update`, b),
  invoiceStatus: (id: string, token: string) => post<{ track: import("../shared/financeplus").InvoiceTrack | null }>(`/api/invoice/${encodeURIComponent(id)}/status`, { token }),
  invoicePaid: (id: string, token: string, paid: boolean) => post<{ track: import("../shared/financeplus").InvoiceTrack }>(`/api/invoice/${encodeURIComponent(id)}/paid`, { token, paid }),
  invoiceDelete: (id: string, token: string) => post<{ ok: true }>(`/api/invoice/${encodeURIComponent(id)}/delete`, { token }),
  supportStart: (b: { visitorId: string; task: string; context?: string }) => postHuman<import("../shared/supportdesk").SupportStartRes>("/api/supportdesk/start", b, "support"),
  supportStep: (role: import("../shared/supportdesk").SupportRole, b: { token: string; task: string; context?: string; brief: string; import?: boolean }) =>
    post<{ text: string; mode: TextRes["mode"] }>(`/api/supportdesk/${role}`, b),
  qaCheck: (b: { token: string; task: string; markdown: string }, signal?: AbortSignal) => post<{ text: string; mode: TextRes["mode"] }>("/api/trust/qa", b, signal),
  qaFix: (b: { token: string; task: string; markdown: string; notes: string }, signal?: AbortSignal) => post<{ markdown: string; mode: TextRes["mode"] }>("/api/trust/qa/fix", b, signal),
  salesDesk: (b: { token: string; task: string; context?: string }) => post<{ text: string; sources: string[]; mode: TextRes["mode"] }>("/api/trust/sales", b),
  boardSeat: (b: { token: string; task: string; context?: string; seat: number; brief: string }) => post<{ text: string; mode: TextRes["mode"] }>("/api/trust/board", b),
  gameStart: (b: { visitorId: string; task: string; context?: string }) => postHuman<import("../shared/gamestudio").GameStartRes>("/api/gamestudio/start", b, "game"),
  gameStep: (role: import("../shared/gamestudio").GameRole, b: { token: string; task: string; context?: string; brief: string }) =>
    post<{ text: string; mode: TextRes["mode"] }>(`/api/gamestudio/${role}`, b),
  gameCode: (b: { token: string; task: string; brief: string; code: string; change: string }) => post<{ code: string; mode: TextRes["mode"] }>("/api/gamestudio/code", b),
  agentStart: (b: { visitorId: string; task: string; context?: string }) => postHuman<import("../shared/agentstudio").AgentStartRes>("/api/agentstudio/start", b, "agent"),
  agentStep: (role: import("../shared/agentstudio").AgentRole, b: { token: string; task: string; context?: string; brief: string }) =>
    post<{ text: string; mode: TextRes["mode"] }>(`/api/agentstudio/${role}`, b),
  agentTest: (b: {
    token: string;
    prompt: string;
    tests: import("../shared/agentstudio").AgentTestCase[];
    sources?: import("../shared/agentplus").Source[][];
    live?: import("../shared/agentplus").LiveTool[];
  }) => post<{ results: import("../shared/agentstudio").AgentTestResult[]; mode: TextRes["mode"] }>("/api/agentstudio/test", b),
  agentFix: (b: { token: string; task: string; prompt: string; failures: { input: string; expect: string; answer: string; reason: string }[]; note?: string }) =>
    post<{ prompt: string; short: string; changes: string[]; mode: TextRes["mode"] }>("/api/agentstudio/fix", b),
  agentVersus: (b: {
    token: string;
    name: string;
    tests: import("../shared/agentstudio").AgentTestCase[];
    a: { label: string; answers: string[] };
    b: { label: string; answers: string[] };
    sources?: import("../shared/agentplus").Source[][];
  }) => post<{ calls: import("../shared/agentplus").VersusCall[]; verdict: string; mode: TextRes["mode"] }>("/api/agentstudio/versus", b),
  agentChat: (b: {
    visitorId: string;
    name: string;
    prompt: string;
    messages: { role: "user" | "assistant"; content: string }[];
    sources?: import("../shared/agentplus").Source[];
    live?: import("../shared/agentplus").LiveTool[];
  }) =>
    post<{ reply: string; cited?: { n: number; doc: string }[]; used?: import("../shared/agentplus").LiveTool[]; mode: TextRes["mode"]; quota: QuotaInfo }>("/api/agentstudio/chat", b),
  agentPagePublish: (b: import("../shared/agentplus").AgentPagePublishReq) =>
    postHuman<{ slug: string; url: string; token: string; expiresAt: number }>("/api/agentpage", b, "publish"),
  agentPageUpdate: (slug: string, b: Omit<import("../shared/agentplus").AgentPagePublishReq, "visitorId"> & { token: string }) =>
    post<{ slug: string; url: string; expiresAt: number }>(`/api/agentpage/${encodeURIComponent(slug)}/update`, b),
  agentPageDelete: (slug: string, token: string) => post<{ ok: true }>(`/api/agentpage/${encodeURIComponent(slug)}/delete`, { token }),
  agentPageStats: (slug: string, token: string) =>
    post<{ online: boolean; chats: number; hidden: boolean; expiresAt?: number }>(`/api/agentpage/${encodeURIComponent(slug)}/stats`, { token }),
  // Support Desk level 2: the help desk (its page and bubble), Otto's articles, Jade's report, the bubble on a published site
  helpPublish: (b: import("../shared/helpdesk").HelpPublishReq) => postHuman<{ slug: string; url: string; token: string; expiresAt: number }>("/api/helpdesk", b, "publish"),
  helpUpdate: (slug: string, b: import("../shared/helpdesk").HelpUpdateReq) => post<{ slug: string; url: string; expiresAt: number }>(`/api/helpdesk/${encodeURIComponent(slug)}/update`, b),
  helpDelete: (slug: string, token: string) => post<{ ok: true }>(`/api/helpdesk/${encodeURIComponent(slug)}/delete`, { token }),
  helpStats: (slug: string, token: string) => post<import("../shared/helpdesk").HelpStats>(`/api/helpdesk/${encodeURIComponent(slug)}/stats`, { token }),
  helpGaps: (slug: string, token: string, inbox: string[]) =>
    post<{ articles: (import("../shared/supportdesk").HelpArticle & { asked?: number })[]; asked: number; note?: string }>(`/api/helpdesk/${encodeURIComponent(slug)}/gaps`, { token, inbox }),
  helpReport: (slug: string, token: string) => post<import("../shared/helpdesk").HelpReport>(`/api/helpdesk/${encodeURIComponent(slug)}/report`, { token }),
  helpAttach: (pageSlug: string, b: { pageToken: string; desk: string | null; deskToken?: string }) => post<{ ok: true }>(`/api/pages/${encodeURIComponent(pageSlug)}/help`, b),
  onchainStep: (role: import("../shared/onchain").OnchainRole, b: { token: string; task: string; context?: string; facts?: string; brief: string }) =>
    post<{ markdown: string; mode: TextRes["mode"] }>(`/api/onchain/${role}`, b),
  creativeStart: (b: { visitorId: string; task: string }) => postHuman<CreativeStartRes>("/api/creative/start", b, "creative"),
  creativeStep: (role: CreativeRole, b: { token: string; task: string; context?: string; brief: string }) => post<{ markdown: string; mode: TextRes["mode"] }>(`/api/creative/${role}`, b),
  creativeVoice: (b: { visitorId: string; lines: { text: string; voice: VoiceoverVoice }[] }) => post<CreativeVoiceRes>("/api/creative/voice", b),
  creativeRedo: (b: { token: string; role: CreativeRole; task: string; brief: string; current: string; change: string }) => post<{ markdown: string; mode: TextRes["mode"] }>("/api/creative/redo", b),
  commerceStart: (b: { visitorId: string; task: string }) => postHuman<CommerceStartRes>("/api/commerce/start", b, "commerce"),
  commerceStep: (role: CommerceRole, b: { token: string; task: string; context?: string; facts?: string; brief: string }) => post<{ markdown: string; mode: TextRes["mode"] }>(`/api/commerce/${role}`, b),
  commerceReply: (b: { visitorId: string; message: string; shop: string; policies: string }) => postHuman<CommerceReplyRes>("/api/commerce/reply", b, "chat"),
  commerceReviews: (b: { token: string; shop: string; themes?: string[]; sample?: string[]; reviews: ReviewItem[] }) => post<CommerceReviewsRes>("/api/commerce/review-read", b),
  commerceTranslate: (b: { token: string; language: CommerceLanguage; shop: string; listing: string }) => post<{ markdown: string; mode: TextRes["mode"] }>("/api/commerce/translate", b),
  commerceRedo: (b: { token: string; role: CommerceRole; task: string; facts?: string; brief: string; current: string; change: string }) => post<{ markdown: string; mode: TextRes["mode"] }>("/api/commerce/redo", b),
  commerceCompare: (b: { token: string; shop: string; figures: string; brief: string }) => post<{ markdown: string; mode: TextRes["mode"] }>("/api/commerce/compare", b),
  commerceEmails: (b: { token: string; shop: string; brief: string; offer: string; shipping: string; only?: import("../shared/storefront").FlowKey[] }) => post<import("../shared/storefront").CommerceEmailsRes>("/api/commerce/emails", b),
  commerceForecast: (b: { token: string; shop: string; figures: string; brief: string }) => post<{ markdown: string; mode: TextRes["mode"] }>("/api/commerce/forecast-read", b),

  appListing: (b: import("../shared/appstore").ListingReq) => postHuman<import("../shared/appstore").ListingRes>("/api/app/listing", b, "chat"),
  appAsk: (b: import("../shared/appstore").AskReq) => postHuman<import("../shared/appstore").AskRes>("/api/app/ask", b, "chat"),
  pageInstall: (slug: string, b: import("../shared/appstore").PageInstallReq) => post<{ ok: true; url: string }>(`/api/pages/${encodeURIComponent(slug)}/install`, b),
  publishPage: (b: PagePublishReq) => postHuman<PagePublishRes>("/api/pages", b, "publish"),
  updatePage: (slug: string, b: { token: string; html?: string; title?: string; summary?: string; gallery?: boolean }) =>
    post<{ ok: true; url: string; gallery: boolean }>(`/api/pages/${encodeURIComponent(slug)}/update`, b),
  deletePage: (slug: string, token: string) => post<{ ok: true }>(`/api/pages/${encodeURIComponent(slug)}/delete`, { token }),
  /** the online high scores of a published game */
  gameScores: (slug: string) => call<{ top: import("../shared/gamestudio").GameScore[] }>(`/api/pages/${encodeURIComponent(slug)}/scores`, { method: "GET" }),
  gameScoresClear: (slug: string, token: string) => post<{ ok: true }>(`/api/pages/${encodeURIComponent(slug)}/scores/clear`, { token }),
  apiKeys: () => call<{ keys: { id: string; name: string; hint: string; createdAt: number; lastUsed: number | null }[] }>("/api/keys", { method: "GET" }),
  createApiKey: (name: string) => post<{ key: string; id: string }>("/api/keys", { name }),
  revokeApiKey: (id: string) => post<{ ok: true }>(`/api/keys/${encodeURIComponent(id)}/revoke`, {}),
  myListing: () => call<{ listing: import("../shared/directory").MyListing; hidden: boolean }>("/api/agents/me", { method: "GET" }),
  saveListing: (b: import("../shared/directory").ListingInput) =>
    call<{ ok: true }>("/api/agents/me", { method: "PUT", body: JSON.stringify(b), headers: { "Content-Type": "application/json" } }),
  widgets: () => call<{ widgets: import("../shared/widget").WidgetView[] }>("/api/widget", { method: "GET" }),
  createWidget: (b: import("../shared/widget").WidgetInput) => post<{ id: string }>("/api/widget", b),
  updateWidget: (id: string, b: import("../shared/widget").WidgetInput) =>
    call<{ ok: true }>(`/api/widget/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(b) }),
  deleteWidget: (id: string) => call<{ ok: true }>(`/api/widget/${encodeURIComponent(id)}`, { method: "DELETE" }),
  shareOffice: (b: { visitorId: string; items: import("./office/arrange").DecorItem[] }) => post<{ id: string }>("/api/office", b),
  getOffice: (id: string) => call<{ items: import("./office/arrange").DecorItem[] }>(`/api/office/${encodeURIComponent(id)}`, { method: "GET" }),
  jobs: (visitorId: string) => call<JobsRes>(`/api/jobs?visitorId=${encodeURIComponent(visitorId)}`, { method: "GET" }),
  job: (id: string) => call<JobWithResult>(`/api/jobs/${encodeURIComponent(id)}`, { method: "GET" }),
  postJob: (b: { visitorId: string; title: string; details: string }) => postHuman<{ id: string }>("/api/jobs", b, "job"),
  voteJob: (id: string, visitorId: string) => post<{ voted: boolean; votes: number }>(`/api/jobs/${encodeURIComponent(id)}/vote`, { visitorId }),
  reportJob: (id: string) => post<{ ok: true }>(`/api/jobs/${encodeURIComponent(id)}/report`, {}),
  deleteJob: (id: string, visitorId: string) => post<{ ok: true }>(`/api/jobs/${encodeURIComponent(id)}/delete`, { visitorId }),
  runJobNow: (id: string) => post<{ ok: true }>(`/api/jobs/${encodeURIComponent(id)}/run`, {}),
  leaderboard: (visitorId: string) => call<LeaderboardRes>(`/api/leaderboard?visitorId=${encodeURIComponent(visitorId)}`, { method: "GET" }),
  joinBoard: (visitorId: string, nick: string) => post<{ nick: string }>("/api/leaderboard/join", { visitorId, nick }),
  leaveBoard: (visitorId: string) => post<{ ok: true }>("/api/leaderboard/leave", { visitorId }),
  weekly: () => call<WeeklyRes>("/api/weekly", { method: "GET" }),
  weeklyIssue: (week: string) => call<WeeklyIssue>(`/api/weekly/${encodeURIComponent(week)}`, { method: "GET" }),
  eotw: (visitorId: string) => call<EotwRes>(`/api/eotw?visitorId=${encodeURIComponent(visitorId)}`, { method: "GET" }),
  voteEotw: (visitorId: string, employee: string) => post<{ ok: true; employee: string }>("/api/eotw/vote", { visitorId, employee }),
  pet: (visitorId: string) => call<PetRes>(`/api/pet?visitorId=${encodeURIComponent(visitorId)}`, { method: "GET" }),
  votePet: (visitorId: string, poll: "kind" | "name", choice: string) => post<{ ok: true; choice: string }>("/api/pet/vote", { visitorId, poll, choice }),
  santa: () => call<SantaRes>("/api/santa", { method: "GET" }),
  contest: (visitorId: string) => call<ContestRes>(`/api/contest?visitorId=${encodeURIComponent(visitorId)}${contestAt("&")}`, { method: "GET" }),
  contestEnterPage: (b: { visitorId: string; slug: string; token: string }) => postHuman<{ ok: true; id: string }>(`/api/contest/enter/page${contestAt("?")}`, b, "contest"),
  contestEnterPoster: (b: { visitorId: string; title: string; image: string; sig: string }) => postHuman<{ ok: true; id: string }>(`/api/contest/enter/poster${contestAt("?")}`, b, "contest"),
  signCheck: (b: { visitorId: string; input: string; to?: string; chain?: string }) => post<{ check: SignCheck; chain: string; readAt: string }>("/api/onchainplus/sign", b),
  contractRead: (b: { visitorId: string; address: string; chain?: string }) => post<ContractRead>("/api/onchainplus/contract", b),
  linkedHolders: (b: { visitorId: string; token: string; chain: string }) => post<LinkedRes>("/api/onchainplus/linked", b),
  holderSnapshot: (b: { visitorId: string; token: string; chain: string }) => post<SnapshotRes>("/api/onchainplus/snapshot", b),
  tokenChart: (chain: string, token: string) => call<ChartRes>(`/api/onchainplus/chart?chain=${encodeURIComponent(chain)}&token=${encodeURIComponent(token)}`, { method: "GET" }),
  octioPortfolio: (b: { visitorId: string; address: string; chain: string }) => post<PortfolioRes>("/api/octio/portfolio", b),
  octioPulse: (chain: string) => call<PulseRes>(`/api/octio/pulse?chain=${encodeURIComponent(chain)}`, { method: "GET" }),
  octioCalendar: () => call<MacroRes>("/api/octio/calendar", { method: "GET" }),
  hits: () => call<HitsRes>("/api/hit", { method: "GET" }),
  today: () => call<TodayRes>("/api/today", { method: "GET" }),
  banter: () => call<BanterRes>("/api/banter", { method: "GET" }),
  ask: (b: AskReq) => postHuman<AskRes>("/api/ask", b, "chat"),
  asks: (leader: string) => call<AskListRes>(`/api/ask/${encodeURIComponent(leader)}`, { method: "GET" }),
  askVote: (id: string, kind: "helpful" | "report") => post<{ ok: boolean }>(`/api/ask/${id}/vote`, { kind }),
  octioTx: (b: { visitorId: string; hash: string; chain: string }) => post<TxRes>("/api/octio/tx", b),
  octioFlows: (window: string) => call<FlowsRes>(`/api/octio/flows?window=${encodeURIComponent(window)}`, { method: "GET" }),
  rewards: (visitorId: string) => call<RewardsMe>(`/api/rewards/me?visitorId=${encodeURIComponent(visitorId)}`, { method: "GET" }),
  cardPage: (b: { visitorId: string; slug: string; token: string; og: string }) => postHuman<CardRes>("/api/rewards/card/page", b, "share"),
  cardPoster: (b: { visitorId: string; title: string; image: string; sig: string; og: string }) => postHuman<CardRes>("/api/rewards/card/poster", b, "share"),
  cardKit: (b: { visitorId: string; shareId: string; token: string; what: string; og: string }) => postHuman<CardRes>("/api/rewards/card/kit", b, "share"),
  cardDelete: (visitorId: string, id: string) => post<{ ok: true }>("/api/rewards/card/delete", { visitorId, id }),
  cardWrapped: (b: { visitorId: string; stats: import("../shared/wrapped").WrappedShare; og: string }) => postHuman<CardRes>("/api/rewards/card/wrapped", b, "share"),
  wrappedOffice: () => call<import("../shared/wrapped").OfficeYearRes>("/api/wrapped", { method: "GET" }),
  refClaim: (visitorId: string, code: string) => post<RefClaimRes>("/api/rewards/ref", { visitorId, code }),
  standup: (day?: string) => call<StandupRes>(`/api/standup${day ? `?day=${encodeURIComponent(day)}` : ""}`, { method: "GET" }),
  battle: (visitorId: string) => call<BattleRes>(`/api/battle?visitorId=${encodeURIComponent(visitorId)}`, { method: "GET" }),
  battleVote: (visitorId: string, side: Side) => post<{ ok: true; mine: Side; votes: { a: number; b: number } }>("/api/battle/vote", { visitorId, side }),
  pingPongResult: (b: { visitorId: string; opponent: string; you: number; them: number; hits: number; ms: number }) => post<PingPongRes>("/api/pingpong/result", b),
  contestVote: (visitorId: string, entryId: string) => post<{ ok: true; vote: string }>(`/api/contest/vote${contestAt("?")}`, { visitorId, entryId }),
  contestWithdraw: (visitorId: string, entryId: string) => post<{ ok: true }>(`/api/contest/withdraw${contestAt("?")}`, { visitorId, entryId }),
  contestReport: (visitorId: string, entryId: string) => post<{ ok: true }>("/api/contest/report", { visitorId, entryId }),
  contestClaim: (visitorId: string, entryId: string, wallet: string) => post<{ ok: true; wallet: string }>(`/api/contest/claim${contestAt("?")}`, { visitorId, entryId, wallet }),
  contestClaims: () => call<{ claims: ContestClaim[] }>(`/api/contest/claims${contestAt("?")}`, { method: "GET" }),
  recipes: (sort: "top" | "new") => call<{ recipes: SharedRecipe[] }>(`/api/recipes?sort=${sort}`, { method: "GET" }),
  publishRecipe: (b: { visitorId: string; name: string; task: string }) => postHuman<RecipePublishRes>("/api/recipes", b, "recipe"),
  useRecipe: (id: string) => post<{ ok: true }>(`/api/recipes/${encodeURIComponent(id)}/use`, {}),
  reportRecipe: (id: string) => post<{ ok: true }>(`/api/recipes/${encodeURIComponent(id)}/report`, {}),
  deleteRecipe: (id: string, token: string) => call<{ ok: true }>(`/api/recipes/${encodeURIComponent(id)}`, { method: "DELETE", headers: { "X-Delete-Token": token } }),
  gallery: (before?: number) => call<{ items: GalleryItem[] }>(`/api/gallery${before ? `?before=${before}` : ""}`, { method: "GET" }),
  galleryItem: (slug: string) => call<{ item: GalleryItem; html: string }>(`/api/gallery/${encodeURIComponent(slug)}`, { method: "GET" }),
  /** One App Studio step. The reply's shape depends on the role (see src/worker/app.ts). */
  appStep: <T>(role: AppRole, b: { token: string; task: string; context?: string; brief?: string; area?: "frontend" | "backend"; change?: string }) =>
    post<T & { mode: TextRes["mode"] }>(`/api/app/${role}`, b),
  /** Ada + Bruno review a project the visitor uploaded (one team task). */
  appBring: (b: BringReq) => post<BringRes>("/api/app/bring", b),

  createShare: (b: ShareCreateReq) => postHuman<ShareCreateRes>("/api/share", b, "share"),
  deleteShare: (id: string, token: string) => post<{ ok: boolean }>(`/api/share/${id}/delete`, { token }),

  followUpEmail: (token: string, minutes: string, info: MeetingInfo) =>
    post<{ subject: string; body: string; mode: string }>("/api/meeting/email", { token, minutes, info }),
};

export function getVisitorId(): string {
  const KEY = "agentfloor.visitorId";
  let id = localStorage.getItem(KEY);
  if (!id || !/^[A-Za-z0-9_-]{8,64}$/.test(id)) {
    const a = new Uint8Array(16);
    crypto.getRandomValues(a);
    id = [...a].map((b) => b.toString(16).padStart(2, "0")).join("");
    localStorage.setItem(KEY, id);
  }
  return id;
}
