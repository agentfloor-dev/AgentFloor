import { isDeskKind, MCP_DESKS } from "../shared/mcpdesks";
import { ContestEnterDialog } from "./components/ContestEnter";
import { HandoffsPanel } from "./components/Handoffs";
import { WrappedPlayer } from "./wrapped/WrappedPlayer";
import { BusinessPanel } from "./business/BusinessPanel";
import { YearEndPanel } from "./yearend/YearEndPanel";
import { MonthlyPanel } from "./monthly/MonthlyPanel";
import { monthlyUi } from "./monthly/monthly";
import { wrappedUi } from "./wrapped/wrapped";
import { wrappedOpen } from "../shared/wrapped";
import { contestNudge, rosaReminder } from "./contestNudge";
import { bindQuests, useQuests } from "./firstday/quests";
import { bindBonds } from "./firstday/bond";
import { RewardsDialog, ShareCardDialog, StreakPill } from "./components/Rewards";
import { PingPongDialog } from "./breakroom/PingPong";
import { useEffect, useState } from "react";
import { ApprovalDialog } from "./components/ReviewBar";
import { listenForExtension } from "./extension";
import { HirePanel } from "./components/HirePanel";
import { api } from "./api";
import { GitHubIcon, LogoIcon, Wordmark, XIcon, TelegramIcon } from "./components/bits";
import { LINKS } from "./links";
import { OfficeView } from "./components/OfficeView";
import { ActivityLog, Composer, ResultPanel, Tabs, TeamPanel } from "./components/Sidebar";
import { Tour, TOURED_KEY } from "./components/Tour";
import type { OfficeScene } from "./office/scene";
import { TaskRunner } from "./orchestrator";
import { MeetingRunner } from "./meeting/flow";
import { DocRunner } from "./docs/runner";
import { hit } from "./hits";
import { MeetingModal } from "./components/MeetingModal";
import { GuestBooth } from "./components/GuestBooth";
import { Notices } from "./components/Notices";
import { services } from "./services";
import { actions, useStore } from "./store";
import { BoardPanel } from "./components/BoardPanel";
import { Confetti, LevelPill, TrophyModal } from "./components/Progress";
import { AvatarEditor } from "./components/AvatarEditor";
import { avatarUi } from "./avatar/avatar";
import { HolderHub } from "./components/HolderHub";
import { ProjectsPanel } from "./components/ProjectsPanel";
import { GalleryPanel } from "./components/GalleryPanel";
import { AccountButton, AccountPanel } from "./components/AccountPanel";
import { accountUi, startAccount } from "./account/account";
import { installApp, startInstall, useInstall } from "./pwa/install";
import { pagesUi, usePages } from "./pages/pages";
import { OfficeSettings } from "./components/OfficeSettings";
import { ProfilePanel } from "./components/ProfilePanel";
import { profileUi } from "./profile/profile";
import { officeUi } from "./office/theme";
import { projectsUi } from "./projects/projects";
import { holderUi, startHolder } from "./holder/holder";
import { ShareDialog } from "./components/ShareDialog";
import { useBoard } from "./board/board";
import { award, onProgress, useProgress } from "./progress/progress";
import { levelFor, UNLOCKS } from "./progress/xp";
import { useShares } from "./share/share";
import { FilesPanel } from "./components/FilesPanel";
import { AdventCalendar, HolidayHeader, holidayUi } from "./components/HolidayBits";
import { radio, useRadio } from "./holiday/radio";
import { useOfficeLook } from "./office/theme";
import { isHolidaySeason } from "../shared/holiday";
import { filesUi } from "./files/ui";
import { startAutosave } from "./files/save";
import { startMyWork, myWork } from "./mywork/mywork";
import { desks, startDesks, useDesks } from "./desks/desks";
import { DESK_SLOTS } from "../shared/desks";
import { DeskCardPop, DeskPanel } from "./desks/DeskPanel";
import { MyWorkPanel } from "./mywork/MyWorkPanel";
import { CallPanel } from "./call/CallPanel";
import { PocketSheet, usePhone } from "./pocket/PocketSheet";

let unbindScene: (() => void) | null = null;

/** Keep the office in sync with progress and the board, and celebrate level-ups. */
function bindScene(s: OfficeScene) {
  unbindScene?.(); // dev StrictMode (or a remount) creates a new scene: drop the old listeners
  const syncProgress = () => {
    const { p, wallArt } = useProgress.getState();
    s.setLevel(levelFor(p.xp));
    s.setTrophies(Object.keys(p.badges).length);
    s.setWallArt(wallArt);
  };
  syncProgress();
  const offProgress = useProgress.subscribe((st, prev) => {
    if (st.p !== prev.p || st.wallArt !== prev.wallArt) syncProgress();
  });
  s.setBoard(useBoard.getState().cards);
  const offBoard = useBoard.subscribe((st, prev) => {
    if (st.cards !== prev.cards) s.setBoard(st.cards);
  });
  s.onHotspot((h) => (h.startsWith("desk:") ? desks.open(Number(h.slice(5))) : h === "board" ? useBoard.setState({ open: true }) : h === "files" ? filesUi.open() : useProgress.setState({ open: true })));
  // visitors' own desks in App Studio
  const syncDesks = () => s.setVisitorDesks(useDesks.getState().placed.flatMap((d, slot) => (d ? [{ slot, at: DESK_SLOTS[slot], desk: d }] : [])));
  syncDesks();
  const offDesks = useDesks.subscribe((st, prev) => st.placed !== prev.placed && syncDesks());
  startDesks();
  startAutosave(() => s.fileSaved());
  void startMyWork();
  const offEvents = onProgress((e) => {
    if (e.levelUp) {
      const u = UNLOCKS.find((x) => x.level === e.levelUp);
      s.setStatus("rosa", `Level ${e.levelUp}! ${u ? `New: ${u.emoji} ${u.name}` : ""}`, "work", 8000);
      s.cheerAll();
      actions.log(`The office reached level ${e.levelUp}${u ? `: ${u.name} unlocked` : ""}.`, "rosa");
      actions.toast(`🎉 Level ${e.levelUp}!${u ? ` Unlocked: ${u.emoji} ${u.name}` : ""}`);
    }
    for (const b of e.badges) {
      actions.log(`Badge earned: ${b.emoji} ${b.name}`);
      if (!e.levelUp) actions.toast(`🏅 Badge earned: ${b.emoji} ${b.name}`);
    }
  });
  unbindScene = () => {
    offDesks();
    offProgress();
    offBoard();
    offEvents();
  };
}

export function App() {
  const [scene, setScene] = useState<OfficeScene | null>(null);
  const [runner, setRunner] = useState<TaskRunner | null>(null);
  const [meetingRunner, setMeetingRunner] = useState<MeetingRunner | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const radioOn = useRadio((s) => s.on);
  const tab = useStore((s) => s.tab);
  const quota = useStore((s) => s.quota);
  const lastMode = useStore((s) => s.lastMode);
  const toast = useStore((s) => s.toast);
  const sheetOpen = useStore((s) => s.sheetOpen);
  const sheetMin = useStore((s) => s.sheetMin);
  const visitorId = useStore((s) => s.visitorId);
  const seasonal = useOfficeLook().seasonal;
  const phone = usePhone();

  // $AGFL holder tier for this browser (perks, kept fresh)
  useEffect(() => startHolder(), []);
  // private visitor counts: the office opened (once per tab)
  useEffect(() => hit("office", true), []);

  // a saved session, or a sign-in link from an email
  useEffect(() => startAccount(), []);
  useEffect(() => startInstall(), []);
  const install = useInstall();

  // a gallery link (?gallery=<slug>) opens that page in the gallery
  useEffect(() => listenForExtension(), []);
  // a task handed over from the chat page (/?task=…): fill in the task box
  useEffect(() => {
    const u = new URL(location.href);
    const task = u.searchParams.get("task");
    if (task === null) return;
    const from = u.searchParams.get("from");
    // a desk can be picked from a link: the front page sends a podcast topic, and the MCP server's desk tools
    // send the request an AI made in its chat (?out=<desk>&from=mcp)
    const out = u.searchParams.get("out");
    const desk = isDeskKind(out) ? MCP_DESKS.find((d) => d.kind === out) : undefined;
    const podcast = out === "podcast" && from !== "mcp";
    u.searchParams.delete("task");
    u.searchParams.delete("from");
    u.searchParams.delete("out");
    history.replaceState(null, "", u.toString());
    if (task.trim()) {
      useStore.setState({ draft: task.slice(0, 4000), outputKind: desk ? desk.kind : "auto" });
      if (desk && from === "mcp") actions.toast(`${desk.name}, floor ${desk.floor}: the request from your AI chat is filled in and the desk is picked. Press the button when you're ready, for the whole kit.`);
      else if (podcast) actions.toast("Podcast Studio: the topic is filled in. Press Give to Podcast Studio for the whole episode, with two voices, a cover and a feed.");
      else actions.toast(`${from === "jobs" ? "From the jobs board" : "From your chat"}: the task is filled in. Press Give to Jason when you're ready.`);
    }
  }, []);
  // /?wrapped=1 (from a Wrapped card or /wrapped): play your year
  useEffect(() => {
    const u = new URL(location.href);
    if (!u.searchParams.has("wrapped")) return;
    u.searchParams.delete("wrapped");
    history.replaceState(null, "", u.toString());
    // no cleanup: in development the effect runs twice and the second run no longer sees the parameter
    window.setTimeout(() => void wrappedUi.open(), 700);
  }, []);
  // /office?show=<id> (from a task given on the front page): open that result, kept in My work
  useEffect(() => {
    const u = new URL(location.href);
    const id = u.searchParams.get("show");
    if (id === null) return;
    u.searchParams.delete("show");
    history.replaceState(null, "", u.toString());
    if (/^[0-9a-f-]{36}$/.test(id)) window.setTimeout(() => void myWork.show(id), 900);
  }, []);
  // Your month: /office?month (from the calendar reminder) opens it; otherwise a note when a month is waiting
  useEffect(() => {
    const u = new URL(location.href);
    if (u.searchParams.has("month")) {
      u.searchParams.delete("month");
      history.replaceState(null, "", u.toString());
      window.setTimeout(() => monthlyUi.open(), 900);
      return;
    }
    const t = window.setTimeout(() => monthlyUi.checkOnOpen(), 2500);
    return () => window.clearTimeout(t);
  }, []);
  useEffect(() => {
    const slug = new URLSearchParams(location.search).get("gallery");
    if (slug !== null) pagesUi.open(slug || undefined);
  }, []);

  useEffect(() => {
    api.quota(visitorId).then(actions.setQuota).catch(() => actions.toast("Can't reach the office right now."));
    const skipTour = new URLSearchParams(location.search).has("notour");
    if (!skipTour && !localStorage.getItem(TOURED_KEY)) {
      const t = window.setTimeout(() => useStore.setState({ tourStep: 0 }), 900);
      return () => window.clearTimeout(t);
    }
  }, [visitorId]);

  const onScene = (s: OfficeScene) => {
    const tasks = new TaskRunner(s);
    const meeting = new MeetingRunner(s);
    Object.assign(services, { scene: s, tasks, meeting, docs: new DocRunner(s) });
    bindScene(s);
    if (import.meta.env.DEV) Object.assign(window, { __scene: s, __store: useStore, __actions: actions, __pages: { usePages, pagesUi }, __services: services }); // for local visual tests and films
    window.setTimeout(() => award("visit"), 1500);
    // first-day quests (floors seen, and Rosa's word as each is done) and how well each employee knows you
    bindQuests(s);
    bindBonds();
    // someone brand new: Rosa points at the quests
    window.setTimeout(() => {
      if (useProgress.getState().p.xp === 0 && !useQuests.getState().hidden) s.setStatus("rosa", "Welcome! Try the first-day quests under the task box.", "work", 9000);
    }, 4000);
    // the contest: your entries, then Rosa's reminder once a day
    void contestNudge.refresh().then(() => window.setTimeout(() => rosaReminder((text) => s.setStatus("rosa", text, "work", 9000)), 22000));
    // Rosa mentions Wrapped once, to someone who has a year to play back
    window.setTimeout(() => {
      if (wrappedOpen() && !wrappedUi.seen() && useProgress.getState().p.xp > 0) s.setStatus("rosa", "Your 2026 Wrapped is ready! It's up in the toolbar.", "work", 9000);
    }, 7000);
    setScene(s);
    setRunner(tasks);
    setMeetingRunner(meeting);
  };

  const tasksLeft = quota ? Math.max(0, quota.limits.task - quota.used.task) : null;
  const chatsLeft = quota ? Math.max(0, quota.limits.chat - quota.used.chat) : null;
  const imagesLeft = quota ? Math.max(0, quota.limits.image - quota.used.image) : null;
  const sitesLeft = quota ? Math.max(0, (quota.limits.site ?? 0) - (quota.used.site ?? 0)) : null;

  return (
    <div className="app">
      <header className="topbar">
        <a className="brand" href="/" aria-label="AgentFloor home">
          <LogoIcon size={34} />
          <Wordmark />
        </a>
        <div className="topbar-right">
          <LevelPill />
          <StreakPill />
          <button
            type="button"
            className="quota-pill"
            data-tour="quota"
            onClick={() => {
              scene?.select("rosa");
              useStore.setState({ selected: "rosa" });
            }}
            title="Your free quota for today"
          >
            {tasksLeft === null ? (
              "Loading…"
            ) : quota?.owner ? (
              <>
                <span className="q-long">👑 Owner mode · unlimited</span>
                <span className="q-short">👑 Owner</span>
              </>
            ) : (
              <>
                <span className="q-long">{`${tasksLeft} tasks · ${chatsLeft} chats · ${imagesLeft} images · ${sitesLeft} sites left`}</span>
                <span className="q-short">{`${tasksLeft} tasks left`}</span>
              </>
            )}
          </button>
          {!install.installed && install.canInstall && (
            <button type="button" className="btn ghost small hide-sm hide-h2" onClick={() => void installApp()} title="Put AgentFloor on your desktop or home screen, like an app">
              Install app
            </button>
          )}
          <AccountButton className="hide-sm" />
          <a className="btn ghost small hide-sm" href="/chat" title="Chat with anyone on the team, like a chat app">
            💬 Chat
          </a>
          <button type="button" className="btn ghost small hide-sm" onClick={() => filesUi.open()}>
            📁 Files
          </button>
          <button type="button" className="btn ghost small hide-sm hide-h2" onClick={() => useShares.setState({ dialog: { resultId: null } })}>
            My links
          </button>
          <a className="btn ghost small hide-sm hide-h2" href="/jobs" target="_blank" rel="noopener" title="Post a job, vote, and see what the team did for everyone">
            Jobs board
          </a>
          <a className="btn ghost small hide-sm hide-h3" href={LINKS.docs} target="_blank" rel="noopener">
            Docs
          </a>
          <button type="button" className="btn ghost small hide-sm hide-h3" onClick={() => useStore.setState({ tourStep: 0 })}>
            Tour
          </button>
          <HolidayHeader seasonal={seasonal} />
          <a className="icon-link hide-sm hide-h3" href={LINKS.github} target="_blank" rel="noopener" aria-label="AgentFloor on GitHub" title="Source code on GitHub">
            <GitHubIcon />
          </a>
          <a className="icon-link hide-sm hide-h3" href={LINKS.x} target="_blank" rel="noopener" aria-label="AgentFloor on X" title={`Follow ${LINKS.xHandle} on X`}>
            <XIcon />
          </a>
          <a className="icon-link hide-sm hide-h3" href={LINKS.telegram} target="_blank" rel="noopener" aria-label="AgentFloor on Telegram" title="Join the AgentFloor Telegram">
            <TelegramIcon />
          </a>
          <button type="button" className="menu-btn show-sm" aria-label="Menu" aria-expanded={menuOpen} aria-controls="mobile-menu" onClick={() => setMenuOpen((v) => !v)}>
            <span />
            <span />
            <span />
          </button>
        </div>
      </header>
      {menuOpen && (
        <>
          <div className="menu-scrim" onClick={() => setMenuOpen(false)} />
          <nav id="mobile-menu" className="mobile-menu" aria-label="Menu" onClick={() => setMenuOpen(false)}>
            <a href="/chat">Chat with the team</a>
            <a href="/jobs">Jobs board</a>
            <a href="/leaderboard">Leaderboard</a>
            <a href="/weekly">The Office Weekly</a>
            <a href="/work">Case studies</a>
            <a href="/standup">The daily standup</a>
            <a href="/battle">Team Battle</a>
            <a href="/contest">The contest</a>
            <a href="/meet">Meet the leaders</a>
            {wrappedOpen() && <a href="/wrapped">2026 Wrapped</a>}
            {seasonal && isHolidaySeason() && (
              <>
                <button type="button" onClick={holidayUi.openAdvent}>Advent calendar</button>
                <a href="/santa">Secret Santa</a>
              </>
            )}
            <button type="button" onClick={() => radio.toggle(seasonal && isHolidaySeason())}>{radioOn ? "Turn Floor FM off" : "📻 Floor FM radio"}</button>
            <button type="button" onClick={() => accountUi.open()}>Account and schedules</button>
            {!install.installed && (install.canInstall || install.ios) && (
              <button
                type="button"
                onClick={() => {
                  void installApp().then((ok) => !ok && actions.toast("On iPhone or iPad: tap the Share button, then “Add to Home Screen”."));
                }}
              >
                Install the app
              </button>
            )}
            <button type="button" onClick={() => filesUi.open()}>Files</button>
            <button type="button" onClick={() => useShares.setState({ dialog: { resultId: null } })}>My links</button>
            <button type="button" onClick={() => avatarUi.open()}>Your avatar</button>
            <button type="button" onClick={() => myWork.open()}>My work</button>
            <button type="button" onClick={() => desks.edit()}>Your desk</button>
            <button type="button" onClick={() => projectsUi.open()}>Projects</button>
            <button type="button" onClick={() => pagesUi.open()}>Gallery</button>
            <button type="button" onClick={() => officeUi.open()}>Your office</button>
            <button type="button" onClick={() => profileUi.open()}>Your business</button>
            <button type="button" onClick={() => holderUi.open()}>$AGFL holder perks</button>
            <button type="button" onClick={() => useStore.setState({ tourStep: 0 })}>Take the tour</button>
            <hr />
            <a href={LINKS.docs} target="_blank" rel="noopener">Docs</a>
            <a href="/ledger" target="_blank" rel="noopener">The ledger</a>
            <a href="/agents" target="_blank" rel="noopener">Agents</a>
            <a href="/token" target="_blank" rel="noopener">$AGFL token</a>
            <a href={LINKS.github} target="_blank" rel="noopener">GitHub</a>
            <a href={LINKS.x} target="_blank" rel="noopener">X {LINKS.xHandle}</a>
            <a href={LINKS.telegram} target="_blank" rel="noopener">Telegram</a>
            <hr />
            <a href="/privacy" target="_blank" rel="noopener">Privacy</a>
            <a href="/terms" target="_blank" rel="noopener">Terms</a>
            <a href="/ai" target="_blank" rel="noopener">AI disclosure</a>
          </nav>
        </>
      )}

      {lastMode !== "normal" && (
        <div className="banner" role="status">
          {lastMode === "fallback"
            ? "Light mode: today's AI budget is used up, so the team is running on a free model. Answers may be simpler."
            : "Demo mode: the team is giving sample answers right now."}
        </div>
      )}

      <main className={`main ${sheetMin && !sheetOpen ? "sheet-min" : ""}`}>
        <OfficeView onScene={onScene} />
        <aside className={`side ${sheetOpen ? "open" : sheetMin ? "min" : ""}`} aria-label="Tasks and results">
          <div className="sheet-row">
            <button
              type="button"
              className="sheet-handle"
              aria-label={sheetOpen ? "Collapse panel" : "Expand panel"}
              onClick={() => useStore.setState(sheetOpen ? { sheetOpen: false } : sheetMin ? { sheetMin: false } : { sheetOpen: true })}
            >
              <span />
            </button>
            <button
              type="button"
              className="sheet-size"
              onClick={() => useStore.setState(sheetMin && !sheetOpen ? { sheetMin: false } : { sheetMin: true, sheetOpen: false })}
            >
              {sheetMin && !sheetOpen ? "Show panel" : "Bigger office"}
            </button>
          </div>
          {phone ? (
            <PocketSheet
              scene={scene}
              task={<Composer runner={runner} />}
              results={
                <>
                  <Tabs />
                  <div className="tab-body">
                    {tab === "result" && <ResultPanel />}
                    {tab === "activity" && <ActivityLog />}
                    {tab === "team" && <TeamPanel scene={scene} />}
                  </div>
                </>
              }
            />
          ) : (
            <>
          <Composer runner={runner} />
          <Tabs />
            </>
          )}
          <div className="tab-body">
            {!phone && tab === "result" && <ResultPanel />}
            {!phone && tab === "activity" && <ActivityLog />}
            {!phone && tab === "team" && <TeamPanel scene={scene} />}
            <nav className="legal-links" aria-label="Legal">
              <a href="/privacy" target="_blank" rel="noopener">Privacy</a>
              <a href="/terms" target="_blank" rel="noopener">Terms</a>
              <a href="/ai" target="_blank" rel="noopener">AI disclosure</a>
              <a href="/extension" target="_blank" rel="noopener">Extension</a>
              <a href="/jobs" target="_blank" rel="noopener">Jobs</a>
              <a href="/leaderboard" target="_blank" rel="noopener">Leaderboard</a>
              <a href="/weekly" target="_blank" rel="noopener">Weekly</a>
              <a href="/work" target="_blank" rel="noopener">Case studies</a>
              <a href="/standup" target="_blank" rel="noopener">Standup</a>
              <a href="/battle" target="_blank" rel="noopener">Team Battle</a>
              <a href="/contest" target="_blank" rel="noopener">Contest</a>
              <a href="/meet" target="_blank" rel="noopener">Meet the leaders</a>
              {wrappedOpen() && <a href="/wrapped" target="_blank" rel="noopener">2026 Wrapped</a>}
              <a href="/ledger" target="_blank" rel="noopener">Ledger</a>
              <a href="/agents" target="_blank" rel="noopener">Agents</a>
              <a href="/token" target="_blank" rel="noopener">Token</a>
              <a href={LINKS.docs} target="_blank" rel="noopener">Docs</a>
              <a href={LINKS.github} target="_blank" rel="noopener">GitHub</a>
              <a href={LINKS.x} target="_blank" rel="noopener">{LINKS.xHandle}</a>
              <a href={LINKS.telegram} target="_blank" rel="noopener">Telegram</a>
            </nav>
          </div>
        </aside>
      </main>

      {meetingRunner && <MeetingModal runner={meetingRunner} />}
      <GuestBooth />
      <Notices />
      <BoardPanel />
      <FilesPanel />
      <HandoffsPanel />
      <WrappedPlayer />
      <BusinessPanel />
      <YearEndPanel />
      <MonthlyPanel />
      <TrophyModal />
      <AdventCalendar />
      <ContestEnterDialog />
      <ShareCardDialog />
      <RewardsDialog />
      <PingPongDialog />
      <AvatarEditor />
      <HolderHub />
      <ProjectsPanel />
      <MyWorkPanel />
      <CallPanel />
      <DeskPanel />
      <DeskCardPop />
      <GalleryPanel />
      <AccountPanel />
      <OfficeSettings />
      <HirePanel />
      <ProfilePanel />
      <ShareDialog />
      <ApprovalDialog />
      <Confetti />
      <Tour scene={scene} />
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
