// Runs a team task in the browser so every step can be animated in the office.
import { planUi, usePlan } from "./plan";
import { hireDef, hireDefs } from "./hires/hires";
import { currentProfileBlock } from "./profile/profile";
import { LIMITS, type AiMode, type Delegation, type Round } from "../shared/api";
type AiModeLite = AiMode;
import { TEAM_BY_ID, type EmployeeId } from "../shared/team";
import { api, ApiFailure } from "./api";
import { hit } from "./hits";
import type { OfficeScene } from "./office/scene";
import { actions, titleOf, useStore } from "./store";
import type { GeneratedImage } from "../shared/images";
import { guessSize, paint } from "./images/pablo";
import { board, useBoard } from "./board/board";
import type { CardSource } from "./board/cards";
import { award } from "./progress/progress";
import { memory } from "./trust/memory";
import { costMeter } from "./trust/cost";
import { parseQa, qaScore, type QaReport } from "../shared/trust";

interface Deferred {
  promise: Promise<string>;
  resolve: (v: string) => void;
}
function deferred(): Deferred {
  let resolve!: (v: string) => void;
  const promise = new Promise<string>((r) => (resolve = r));
  return { promise, resolve };
}

const JASON: EmployeeId = "jason";
const name = (id: EmployeeId) => TEAM_BY_ID[id].name;

export class TaskRunner {
  private abort: AbortController | null = null;
  private jobs = new Map<EmployeeId, number>();
  private jobSeq = 0;
  private context: string | undefined;
  private profile = "";
  private images: GeneratedImage[] = [];
  /** Board cards of the running task (one per delegated subtask). */
  private cards: string[] = [];
  private cardSource: CardSource = "team";

  constructor(private scene: OfficeScene) {}

  get running() {
    return useStore.getState().running;
  }

  /** True while this runner (not a document job) is running a task, so it can be cancelled. */
  get active() {
    return this.abort !== null;
  }

  cancel() {
    if (!this.abort) return;
    this.abort.abort();
    actions.log("Task cancelled. Everyone is heading back to their desks.");
  }

  private claim(id: EmployeeId): number {
    const job = ++this.jobSeq;
    this.jobs.set(id, job);
    this.scene.setBusy(id, true);
    return job;
  }

  private releaseIfCurrent(id: EmployeeId, job: number) {
    if (this.jobs.get(id) !== job) return;
    this.jobs.delete(id);
    this.scene.setWorking(id, false);
    this.scene.clearStatus(id);
    this.scene.setBusy(id, false);
  }

  /** Run a team task. `context` (e.g. meeting minutes) is shared with Jason and the staff as reference material. */
  async run(task: string, context?: string, opts: { source?: CardSource; image?: string; imageName?: string } = {}) {
    if (this.running) return;
    if (useStore.getState().meeting) {
      actions.toast("Finish or close the meeting first.");
      return;
    }
    // the visitor's business profile rides along with every task, ahead of any other material
    this.profile = currentProfileBlock();
    this.context = [this.profile, context].filter(Boolean).join("\n\n").slice(0, 12000) || undefined;
    const ownContext = !!context;
    this.images = [];
    this.cards = [];
    this.cardSource = opts.source ?? "team";
    const { visitorId } = useStore.getState();
    useStore.setState({ running: true, tab: "activity" });
    costMeter.reset();
    actions.log(`You assigned a task to Jason: “${task.length > 90 ? `${task.slice(0, 89)}…` : task}”`);

    let token: string;
    try {
      const start = await api.startTask({ visitorId, task });
      hit("task");
      token = start.token;
      actions.setQuota(start.quota);
    } catch (err) {
      useStore.setState({ running: false });
      if (err instanceof ApiFailure) {
        actions.setQuota(err.quota);
        actions.toast(err.message);
        if (err.code === "quota") this.rosaQuotaNotice();
      }
      return;
    }

    const abort = new AbortController();
    this.abort = abort;
    const signal = abort.signal;
    const involved = new Set<EmployeeId>([JASON]);
    const alexJob = this.claim(JASON);

    try {
      // a picture from the visitor: Kenji looks at it first and writes down everything he sees
      if (opts.image) {
        involved.add("kenji");
        const kJob = this.claim("kenji");
        this.scene.setStatus("kenji", "Looking at your image…", "work");
        this.scene.setWorking("kenji", true);
        actions.log("Kenji is looking at the image you sent.", "kenji");
        try {
          const v = await api.vision({ token, task, image: opts.image }, signal);
          this.context = `${this.profile ? `${this.profile}\n\n` : ""}<image_from_visitor name="${(opts.imageName ?? "image").replace(/"/g, "'")}">\nWhat the image shows (described by Kenji, who looked at it):\n${v.description}\n</image_from_visitor>`;
        } finally {
          this.releaseIfCurrent("kenji", kJob);
        }
        if (signal.aborted) return;
      }
      // Lucia sees every new task first and handles the quick ones herself
      if (!ownContext && !opts.image && task.length <= 800) {
        const quick = await this.luciaTriage(token, task, signal, involved);
        if (signal.aborted) return;
        if (quick) {
          const result = actions.addResult({ title: titleOf(quick.markdown, task), markdown: quick.markdown, task, mode: quick.mode });
          board.linkResult(this.cards, result.id);
          this.cards = [];
          award("task", { employees: ["lucia"] });
          actions.log("Lucia handled this one herself.", "lucia");
          return;
        }
      }
      this.scene.setStatus(JASON, "Reading the task…", "work");
      this.scene.setWorking(JASON, true);
      void this.scene.goHome(JASON); // he may have been on a coffee break

      const rounds: Round[] = [];
      let final: string | null = null;
      let finalMode = useStore.getState().lastMode;

      for (let i = 0; i <= LIMITS.maxRounds && !signal.aborted; i++) {
        const hires = hireDefs();
        const res = await api.managerStep({ token, task, rounds, context: this.context, ...(hires.length ? { hires } : {}) }, signal);
        actions.noteMode(res.mode);
        finalMode = res.mode;
        if (res.type === "finish") {
          final = res.markdown;
          break;
        }
        // the worker only knows your hires' slots by number ("Hire 1"): show their names
        const note = res.note.replace(/\bHire ([123])\b/g, (m, n) => hireDefs().find((h) => h.id === `hire${n}`)?.name ?? m);
        actions.log(`Jason: ${note}`, JASON);
        let delegations = res.delegations;
        // "Check Jason's plan first": the first plan waits for the visitor's OK (and their edits)
        if (rounds.length === 0 && usePlan.getState().on) {
          this.scene.setStatus(JASON, "Waiting for your OK on the plan", "wait");
          const ok = await planUi.review(note, delegations, signal);
          if (!ok) {
            abort.abort();
            actions.log("You cancelled the task at the plan.", JASON);
            this.scene.setStatus(JASON, "No problem, maybe next time", "wait", 4000);
            return;
          }
          if (JSON.stringify(ok) !== JSON.stringify(delegations)) actions.log("You changed Jason's plan.", JASON);
          delegations = ok;
          this.scene.setStatus(JASON, "Plan approved, briefing the team", "work");
        }
        const reports = await this.delegateRound(delegations, token, task, signal, rounds.length === 0, involved);
        if (signal.aborted) break;
        rounds.push({ delegations: delegations.map((d, j) => ({ ...d, report: reports[j] })) });
        this.scene.setStatus(JASON, "Reviewing reports…", "work");
        this.scene.setWorking(JASON, true);
      }

      if (signal.aborted) return;
      if (!final) throw new ApiFailure("internal", "Jason couldn't finish this one. Please try again.");

      // Vera checks it before it's marked done; one fix with her notes, then a second look
      let qa: QaReport | undefined;
      try {
        qa = await this.veraCheck(token, task, final, signal, involved);
        if (qa && qa.items.some((x) => !x.pass) && !signal.aborted) {
          const notes = qa.items.filter((x) => !x.pass).map((x) => `- ${x.check}: ${x.note}`).join("\n");
          actions.log(`Vera sent ${qa.items.filter((x) => !x.pass).length} note${qa.items.filter((x) => !x.pass).length > 1 ? "s" : ""} back to Jason.`, "vera");
          this.scene.setStatus(JASON, "Fixing Vera's notes…", "work");
          this.scene.setWorking(JASON, true);
          costMeter.for(JASON);
          const fixed = await api.qaFix({ token, task, markdown: final.slice(0, 40_000), notes: notes.slice(0, 4000) }, signal);
          actions.noteMode(fixed.mode);
          if (fixed.markdown.trim().length > 40) final = fixed.markdown;
          qa = (await this.veraCheck(token, task, final, signal, involved, true)) ?? qa;
        }
      } catch (err) {
        if (signal.aborted) return;
        // a QA problem never loses the work: it's delivered without her stamp
        actions.log(`Vera couldn't finish her check (${(err as Error).message}). The result is delivered without it.`, "vera");
      }
      if (signal.aborted) return;

      this.scene.setWorking(JASON, false);
      this.scene.setStatus(JASON, "Done! Result is ready", "work", 4000);
      this.scene.cheer([...involved]);
      const result = actions.addResult({
        title: titleOf(final, task),
        markdown: final,
        task,
        mode: finalMode,
        extra: this.images.length ? { kind: "images", images: this.images } : undefined,
        ...(qa ? { qa } : {}),
      });
      board.linkResult(this.cards, result.id);
      this.cards = [];
      award("task", { employees: [...involved] });
      // everyone who worked on it remembers it in one line
      for (const id of involved) memory.add(id, `Worked on “${result.title}”`, "task");
      actions.log("Jason delivered the final result.", JASON);
    } catch (err) {
      if ((err as Error).name === "AbortError" || signal.aborted) return;
      const msg = err instanceof ApiFailure ? err.message : "Something went wrong. Please try again.";
      actions.toast(msg);
      actions.log(`Problem: ${msg}`);
    } finally {
      this.abort = null;
      // a cancelled or failed task leaves no half-finished cards behind
      const left = new Set(this.cards);
      for (const c of useBoard.getState().cards) if (left.has(c.id) && c.col !== "done") board.remove(c.id);
      this.cards = [];
      for (const id of involved) {
        if (id === JASON) continue;
        const job = this.jobs.get(id);
        if (job !== undefined && signal.aborted) {
          void this.scene.goHome(id).then(() => this.releaseIfCurrent(id, job));
        }
      }
      if (signal.aborted) {
        this.scene.setStatus(JASON, "Task cancelled", "wait", 2500);
        void this.scene.goHome(JASON);
      }
      window.setTimeout(() => this.releaseIfCurrent(JASON, alexJob), signal.aborted ? 2500 : 4200);
      useStore.setState({ running: false });
      api.quota(visitorId).then(actions.setQuota).catch(() => {});
    }
  }

  /** Vera's checklist: she reads the result at her desk, then walks it over to Jason. */
  private async veraCheck(token: string, task: string, markdown: string, signal: AbortSignal, involved: Set<EmployeeId>, again = false): Promise<QaReport | undefined> {
    const id: EmployeeId = "vera";
    const job = this.claim(id);
    involved.add(id);
    const card = board.add(again ? "QA: second look" : "QA check", this.cardSource, { who: id, col: "doing" });
    this.cards.push(card);
    try {
      if (!this.scene.isAtHome(id)) await this.scene.goHome(id);
      this.scene.setStatus(id, again ? "Taking a second look…" : "Checking the result…", "work");
      this.scene.setWorking(id, true);
      this.scene.setStatus(JASON, "Vera is checking it…", "wait");
      costMeter.for(id);
      const res = await api.qaCheck({ token, task, markdown: markdown.slice(0, 40_000) }, signal);
      actions.noteMode(res.mode);
      const qa: QaReport = { ...parseQa(res.text), at: Date.now() };
      const sc = qaScore(qa);
      this.scene.setWorking(id, false);
      this.scene.setStatus(id, sc.pass === sc.total ? `All ${sc.total} checks pass` : `${sc.pass} of ${sc.total} pass`, "work", 3000);
      actions.log(`Vera's QA${again ? " (second look)" : ""}: ${sc.pass} of ${sc.total} checks pass.`, id);
      board.move(card, "done");
      return qa;
    } finally {
      this.scene.setWorking(id, false);
      window.setTimeout(() => this.releaseIfCurrent(id, job), 3200);
    }
  }

  /** Quick tasks: Lucia answers. Otherwise she passes the task to Jason (returns null). */
  private async luciaTriage(token: string, task: string, signal: AbortSignal, involved: Set<EmployeeId>) {
    const id: EmployeeId = "lucia";
    const job = this.claim(id);
    involved.add(id);
    if (!this.scene.isAtHome(id)) void this.scene.goHome(id);
    this.scene.setStatus(id, "Reading the request…", "work");
    this.scene.setWorking(id, true);
    this.scene.setStatus(JASON, "Lucia is checking it…", "wait");
    let res: { route: "quick" | "team"; markdown?: string; mode: AiModeLite } | null = null;
    try {
      res = await api.triage({ token, task, ...(this.profile ? { profile: this.profile } : {}) }, signal);
    } catch (err) {
      if (signal.aborted) throw err;
    }
    if (res?.route === "quick" && res.markdown) {
      const card = board.add(task, this.cardSource, { who: id, col: "doing" });
      this.cards.push(card);
      this.scene.setStatus(id, "Writing the reply…", "work");
      await this.scene.wait(1200);
      this.scene.setWorking(id, false);
      this.scene.setStatus(id, "Done! Here you go", "work", 4000);
      this.scene.cheer([id]);
      this.scene.setStatus(JASON, "Lucia's got it", "idle", 3000);
      window.setTimeout(() => this.releaseIfCurrent(id, job), 4200);
      actions.noteMode(res.mode);
      return { markdown: res.markdown, mode: res.mode };
    }
    // a bigger job: she walks it over to Jason while he starts reading
    this.scene.setWorking(id, false);
    this.scene.setStatus(id, "Passing it to Jason", "walk");
    actions.log("Lucia passed the task to Jason.", id);
    void this.scene.walkTo(id, { kind: "visit", id: JASON }).then(async (ok) => {
      if (ok) await this.scene.wait(900);
      if (this.jobs.get(id) !== job) return;
      this.scene.setStatus(id, "Back to desk", "walk");
      void this.scene.goHome(id).then(() => this.releaseIfCurrent(id, job));
    });
    return null;
  }

  private async delegateRound(
    delegations: Delegation[],
    token: string,
    task: string,
    signal: AbortSignal,
    firstRound: boolean,
    involved: Set<EmployeeId>,
  ): Promise<string[]> {
    const ids = delegations.map((d) => d.employeeId);
    const jobs = new Map<EmployeeId, number>();
    for (const id of ids) {
      involved.add(id);
      jobs.set(id, this.claim(id));
    }

    // Big tasks start with a quick briefing in the meeting room.
    const briefing = firstRound && ids.length >= 3;
    if (briefing) {
      this.scene.setStatus(JASON, "Calling a quick briefing", "walk");
      for (const id of ids) this.scene.setStatus(id, "Heading to the meeting room", "walk");
      actions.log(`Jason called ${ids.map(name).join(", ")} to a quick briefing.`, JASON);
      await this.scene.gatherInMeetingRoom([JASON, ...ids]);
      if (signal.aborted) return [];
      this.scene.setStatus(JASON, "Briefing the team", "work");
      for (const id of ids) this.scene.setStatus(id, "Listening", "wait");
      await this.scene.wait(2200);
    }

    // Kenji's design brief goes to Pablo before Pablo paints.
    const kenjiBrief = ids.includes("kenji") && ids.includes("pablo") ? deferred() : null;

    const cardFor = new Map<EmployeeId, string>();
    for (const d of delegations) {
      const card = board.add(d.instruction, this.cardSource, { who: d.employeeId });
      cardFor.set(d.employeeId, card);
      this.cards.push(card);
    }

    const reports: Promise<string>[] = [];
    for (const d of delegations) {
      if (signal.aborted) break;
      const id = d.employeeId;
      if (!briefing) {
        this.scene.setStatus(JASON, `Heading to ${name(id)}'s desk`, "walk");
        if (!this.scene.isAtHome(id)) {
          // e.g. on a coffee break or sent to the meeting room by the visitor
          this.scene.setStatus(id, "Heading back to desk", "walk");
          void this.scene.goHome(id);
        } else {
          this.scene.setStatus(id, "Waiting for Jason", "wait");
        }
        await this.scene.walkTo(JASON, { kind: "visit", id });
        if (signal.aborted) break;
        this.scene.setStatus(JASON, "Giving instructions", "work");
        await this.scene.wait(1300);
      }
      actions.log(`Jason briefed ${name(id)} (${TEAM_BY_ID[id].role}).`, id);
      const hand = id === "kenji" ? kenjiBrief ?? undefined : undefined;
      const wait = id === "pablo" ? kenjiBrief?.promise : undefined;
      reports.push(this.staffWork(d, token, task, signal, briefing, jobs.get(id)!, cardFor.get(id)!, hand, wait));
    }

    if (!signal.aborted) {
      this.scene.setStatus(JASON, "Waiting for reports", "wait");
      this.scene.setWorking(JASON, false);
      await this.scene.goHome(JASON);
    }
    return Promise.all(reports);
  }

  private async staffWork(
    d: Delegation,
    token: string,
    task: string,
    signal: AbortSignal,
    fromMeeting: boolean,
    job: number,
    card: string,
    briefFor?: Deferred,
    waitBrief?: Promise<string>,
  ): Promise<string> {
    const id = d.employeeId;
    if (fromMeeting || !this.scene.isAtHome(id)) {
      this.scene.setStatus(id, "Heading back to desk", "walk");
      await this.scene.goHome(id);
    }
    if (signal.aborted) {
      briefFor?.resolve("");
      return "";
    }
    this.scene.setStatus(id, id === "hana" ? "🌐 Searching the web…" : id === "ingrid" ? "🔎 Checking sources…" : TEAM_BY_ID[id].workingStatus, "work");
    this.scene.setWorking(id, true);
    board.move(card, "doing");

    let report: string;
    let timer = 0;
    try {
      if (id === "pablo") {
        report = await this.pabloWork(d, token, task, signal, waitBrief);
      } else {
        if (id === "hana") timer = window.setTimeout(() => this.scene.setStatus("hana", "📖 Reading sources…", "work"), 7000);
        if (id === "ingrid") timer = window.setTimeout(() => this.scene.setStatus("ingrid", "✅ Verifying claims…", "work"), 7000);
        const res = await api.staffStep(
          { token, task, employeeId: id, instruction: d.instruction, expectedOutput: d.expectedOutput, context: this.context, ...(hireDef(id) ? { hire: hireDef(id) } : {}), ...(memory.block(id) ? { memory: memory.block(id) } : {}) },
          signal,
        );
        actions.noteMode(res.mode);
        report = res.markdown;
        if (res.sources?.length) actions.log(`${name(id)} checked ${res.sources.length} web sources.`, id);
      }
    } catch (err) {
      briefFor?.resolve("");
      if (signal.aborted) return "";
      report = "_(No report: something went wrong while working on this part.)_";
      actions.log(`${name(id)} ran into a problem: ${(err as Error).message}`, id);
    } finally {
      window.clearTimeout(timer);
    }
    this.scene.setWorking(id, false);
    if (signal.aborted) {
      briefFor?.resolve("");
      return report;
    }

    if (briefFor) {
      // Kenji walks over to Pablo with the brief, then reports to Jason.
      this.scene.setStatus(id, "Briefing Pablo", "walk");
      await this.scene.walkTo(id, { kind: "visit", id: "pablo" });
      if (!signal.aborted) {
        this.scene.setStatus(id, "Briefing Pablo", "work");
        actions.log("Kenji briefed Pablo on the image.", id);
        await this.scene.wait(1500);
      }
      briefFor.resolve(report);
    }

    useStore.setState((s) => ({ lastWork: { ...s.lastWork, [id]: report } }));
    this.scene.setStatus(id, "Reporting results", "walk");
    await this.scene.walkTo(id, { kind: "visit", id: JASON });
    if (!signal.aborted) {
      this.scene.setStatus(id, "Reporting results", "work");
      actions.log(`${name(id)} reported back to Jason.`, id);
      board.move(card, "done");
      await this.scene.wait(1400);
    }
    this.scene.setStatus(id, "Back to desk", "walk");
    void this.scene.goHome(id).then(() => this.releaseIfCurrent(id, job));
    return report;
  }

  /** Pablo paints one image: from Kenji's brief when there is one, otherwise straight from Jason's instruction. */
  private async pabloWork(d: Delegation, token: string, task: string, signal: AbortSignal, waitBrief?: Promise<string>): Promise<string> {
    let prompt = d.instruction;
    let size = guessSize(`${task} ${d.instruction}`);
    let caption = "";
    if (waitBrief) {
      this.scene.setWorking("pablo", false);
      this.scene.setStatus("pablo", "Waiting for Kenji's brief", "wait");
      const brief = await waitBrief;
      if (signal.aborted) return "";
      if (brief) {
        this.scene.setStatus("pablo", "Sketching…", "work");
        this.scene.setWorking("pablo", true);
        try {
          const b = await api.imageBrief({ token, task: `${d.instruction}\n\nKenji's design brief:\n${brief}`.slice(0, 4000), context: task.slice(0, 4000) }, signal);
          prompt = b.prompt;
          size = b.size;
          caption = b.caption;
        } catch (err) {
          if (signal.aborted) throw err;
        }
      }
    }
    this.scene.setStatus("pablo", "Drawing…", "work");
    this.scene.setWorking("pablo", true);
    const out = await paint(prompt, size, useStore.getState().imageQuality, signal);
    if (!out.ok) {
      actions.log(`Pablo: ${out.message}`, "pablo");
      if (out.reason === "quota") this.scene.setStatus("rosa", "That's today's free images!", "wait", 6000);
      return out.reason === "refused"
        ? `I didn't paint this image. ${out.message}`
        : `No image this time: ${out.message} Tell the visitor in one line; the rest of the work still stands.`;
    }
    const image = { ...out.image, caption: caption || undefined };
    this.images.push(image);
    award("image");
    actions.log("Pablo finished the image.", "pablo");
    return `I painted one ${size} image (${image.width}×${image.height}), attached to the result for the visitor.${caption ? ` Idea: ${caption}` : ""}\nWhat it shows: ${image.prompt.slice(0, 400)}`;
  }

  private rosaQuotaNotice() {
    this.scene.setStatus("rosa", "That's today's free tasks!", "wait", 6000);
  }
}
