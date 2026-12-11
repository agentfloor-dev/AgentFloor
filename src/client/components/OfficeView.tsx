import { eventAt, OFFICE_EVENTS, type OfficeEventId } from "../office/events";
import { callUi } from "../call/call";
import { isWinterSeason } from "../office/ambience";
import { useEffect, useRef, useState } from "react";
import { EmployeeMemory } from "./TrustSettings";
import { FLOORS, type FloorId } from "../../shared/grid";
import { api, getVisitorId, setHolderPass } from "../api";
import { setDecorTier } from "../office/arrange";
import { ArrangeBar } from "./ArrangeBar";
import { arrangeUi } from "../office/arrange";
import { Presentation } from "./Presentation";
import { hiresUi, onHiresChanged } from "../hires/hires";
import type { HireId } from "../../shared/team";
import { VoiceMeeting } from "./VoiceMeeting";
import { isEmployeeId, TEAM_BY_ID, type EmployeeId } from "../../shared/team";
import { sendChat } from "../chat";
import { sendTo, type PlaceAction } from "../commands";
import { desktopNotificationsOn, desktopNotificationsSupported, setDesktopNotifications } from "../notices";
import { OfficeToolbar } from "./OfficeToolbar";
import { attachFile } from "./Attachment";
import { services } from "../services";
import { renderMarkdown, markdownToPlainText } from "../markdown";
import { OfficeScene } from "../office/scene";
import { short, titleFor, type HolderGuest } from "../office/guests";
import type { DayStats } from "../office/statsboard";
import { PARTY_DAYS, PARTY_KEY } from "../office/party";
import { confettiBurst } from "./Progress";
import { avatarUi, useAvatar } from "../avatar/avatar";
import { roomLink, roomUi, startPresence, usePresence, useRoom, useRoomQueue } from "../presence";
import { useBoard } from "../board/board";
import { holderUi, useHolder } from "../holder/holder";
import { speak, useSpeech } from "../speech";
import { useOfficeLook } from "../office/theme";
import type { CamMode, View3D } from "../office3d/view3d";
import { actions, useStore } from "../store";
import { Avatar, StatusDot } from "./bits";
import { leaveOwnerMode, ownerToken } from "../api";
import { CityCam } from "./CityCam";
import { PlanReview } from "./PlanReview";
import { cityCam, useCityCam } from "../office/citycam";
import { NewsPill } from "./NewsPanel";
import type { LobbyNews } from "../../shared/news";
import { ADVENT, doorTime, DOOR_SECONDS, partyNow, type AdventDoor } from "../../shared/holiday";
import type { LobbyContest } from "../office/statsboard";
import { useHolidayUi } from "./HolidayBits";
import { radio } from "../holiday/radio";

function setView(v: "2d" | "3d") {
  useStore.setState({ view: v });
  try {
    localStorage.setItem("agentfloor.view", v);
  } catch {
    // private mode: the choice lasts for this visit
  }
}

const EVENT_KEY = "agentfloor.lastEvent";

/** The Office Contest for the lobby screen and the party (the winner is fetched again as the party starts). */
let contestScene: { setContest: (c: LobbyContest | null) => void } | null = null;
function loadContest() {
  if (!contestScene) return;
  const sc = contestScene;
  api.contest(getVisitorId()).then(
    (r) => {
      const latest = r.phase === "open" && r.latest ? { title: r.latest.title, nick: r.latest.nick } : null;
      sc.setContest({ phase: r.phase, entries: r.entries.length, winner: r.winners[0] ? { title: r.winners[0].title, nick: r.winners[0].nick } : null, latest });
      radio.setLive(
        "contest",
        latest
          ? [`New in the Holiday Build Contest: "${latest.title}" by ${latest.nick}. Go vote at agentfloor dot works slash contest.`, `${r.entries.length} ${r.entries.length === 1 ? "entry" : "entries"} in the contest so far. Got a build? Enter it before December 18.`]
          : r.phase === "soon"
            ? ["The Holiday Build Contest opens December 7. Start your build now."]
            : [],
      );
    },
    () => undefined,
  );
}

export function OfficeView({ onScene }: { onScene: (s: OfficeScene) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const [scene, setScene] = useState<OfficeScene | null>(null);
  const presenceRef = useRef<ReturnType<typeof startPresence> | null>(null);
  const here = usePresence((st) => st.n);
  const selected = useStore((s) => s.selected);
  const chatWith = useStore((s) => s.chatWith);
  const [guest, setGuest] = useState<HolderGuest | null>(null);
  const [news, setNews] = useState<LobbyNews | null>(null);
  const view = useStore((s) => s.view);
  const camOn = useCityCam((s) => s.on);
  // City Cam is a 2D view; ?cam in the address starts in it (for a second screen or a stream)
  useEffect(() => {
    if (camOn && useStore.getState().view === "3d") setView("2d");
  }, [camOn]);
  useEffect(() => {
    if (new URLSearchParams(location.search).has("cam")) cityCam.start();
  }, []);
  const tourStep = useStore((s) => s.tourStep);
  const v3Ref = useRef<HTMLDivElement>(null);
  const [v3, setV3] = useState<View3D | null>(null);
  const [camMode, setCamMode] = useState<CamMode>("overview");
  const [loading3d, setLoading3d] = useState(false);

  // picking someone from the other floor (e.g. in the Team tab) takes the view to their floor
  useEffect(() => {
    if (scene && selected && selected !== "rosa" && scene.floorFor(selected) !== scene.getFloor()) scene.setFloor(scene.floorFor(selected));
  }, [scene, selected]);

  useEffect(() => {
    const s = new OfficeScene(canvasRef.current!, overlayRef.current!);
    s.onStatus((id, text, tone) => actions.setStatus(id, text, tone));
    s.onSelect((id) => useStore.setState({ selected: id }));
    s.onHeld((ids) => useStore.setState({ held: ids }));
    s.onGuest(setGuest);
    if (import.meta.env.DEV) (window as unknown as { __scene: OfficeScene }).__scene = s; // for local tests
    s.onVisitor((id) => (id === "me" ? avatarUi.open() : presenceRef.current?.wave()));
    setScene(s);
    onScene(s);
    return () => s.destroy();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the canvas highlight in sync with the store (team list, chat button, close buttons).
  useEffect(() => {
    scene?.select(selected);
  }, [scene, selected]);

  // the top 3 $AGFL wallets (contracts and pools excluded) visit the office; refreshed every 5 minutes
  useEffect(() => {
    if (!scene) return;
    let stop = false;
    const load = async () => {
      try {
        const r = await fetch("/api/token-info");
        if (!r.ok) return;
        const info = (await r.json()) as { ledger?: { topHolders?: { address: string; share: number; label?: string }[] }; milestone?: { n: number; at: number } | null };
        const wallets = (info.ledger?.topHolders ?? []).filter((h) => !h.label).slice(0, 3);
        if (stop) return;
        scene.setGuests(wallets.map((h, i) => ({ address: h.address, share: h.share, rank: i + 1 })));
        // a holder milestone in the last week: the banner stays up; each visitor gets the party once
        const m = info.milestone;
        const fresh = m && Date.now() - m.at < PARTY_DAYS * 86_400_000 ? m : null;
        scene.setMilestone(fresh?.n ?? null);
        if (fresh && fresh.n > Number(localStorage.getItem(PARTY_KEY) || 0)) {
          localStorage.setItem(PARTY_KEY, String(fresh.n));
          setTimeout(() => {
            if (stop) return;
            scene.party(fresh.n);
            confettiBurst();
            actions.toast(`AgentFloor just passed ${fresh.n.toLocaleString("en-US")} holders. Party on the floor!`);
            actions.log(`$AGFL passed ${fresh.n.toLocaleString("en-US")} holders. The team celebrated.`, "jason");
          }, 2500);
        }
      } catch {
        // no ledger, no guests
      }
    };
    void load();
    const id = setInterval(load, 5 * 60 * 1000);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, [scene]);

  // verified holder: formal wear, a gold tag and the lounge for your avatar; others see it via the pass
  const tier = useHolder((st) => st.status?.tier ?? 0);
  const streak = useHolder((st) => (st.status?.tier ? st.status.streakLevel ?? 0 : 0));
  const pass = useHolder((st) => st.status?.pass ?? null);
  useEffect(() => {
    scene?.visitors.setMyTier(tier, streak);
    setDecorTier(tier);
  }, [scene, tier, streak]);
  useEffect(() => {
    presenceRef.current?.setPass(pass);
    setHolderPass(pass);
  }, [pass]);
  useEffect(() => {
    if (!scene) return;
    scene.visitors.onLocked = () => actions.toast("The Holder Lounge is for verified $AGFL holders. Press Holders to learn more.");
  }, [scene]);

  // your office: name, logo and floor
  const look = useOfficeLook();

  // office events: once an hour, on the same minute for everyone watching (see office/events.ts);
  // ?event=pizza plays one right away (for a demo or a stream)
  useEffect(() => {
    if (!scene || !look.events) return;
    let last = Number(sessionStorage.getItem(EVENT_KEY) || 0);
    const play = (wanted: OfficeEventId, at: number) => {
      last = at;
      sessionStorage.setItem(EVENT_KEY, String(at));
      const id: OfficeEventId = wanted === "holiday" && !look.seasonal ? "pizza" : wanted;
      const r = scene.playEvent(id);
      const info = OFFICE_EVENTS[id];
      actions.toast(id === "birthday" && r.who ? `It's ${r.who}'s birthday! The team is gathering in the lounge.` : info.toast);
      actions.log(`Office event: ${info.title.toLowerCase()}${r.who ? ` (${r.who})` : ""}.`);
      if (id === "birthday" || id === "holiday") confettiBurst();
    };
    const tick = () => {
      if (document.hidden || scene.partyOn()) return;
      const e = eventAt(Date.now(), isWinterSeason());
      if (e && e.at !== last) play(e.id, e.at);
    };
    const asked = new URLSearchParams(location.search).get("event");
    const demo = asked && asked in OFFICE_EVENTS ? setTimeout(() => play(asked as OfficeEventId, Date.now()), 2500) : undefined;
    tick();
    const id = setInterval(tick, 5000);
    return () => {
      clearInterval(id);
      if (demo) clearTimeout(demo);
    };
  }, [scene, look.events, look.seasonal]);

  // the holidays (see shared/holiday.ts): today's advent door opens at 12:00 UTC for everyone, the year-end
  // party is on December 19 at 18:00 UTC (join late and you join it where it is); ?advent=3 and ?party play one now
  useEffect(() => {
    if (!scene || !look.seasonal) return;
    const DOOR_KEY = "agentfloor.adventDoor";
    let partyDone = false;
    const playDoor = (d: AdventDoor, live: boolean) => {
      const r = scene.playAdvent(d, DOOR_SECONDS);
      actions.toast(live ? d.toast : `Door ${d.day}, again: ${d.title.toLowerCase()}.`);
      if (live) actions.log(`Advent calendar: door ${d.day} opened (${d.title.toLowerCase()}).`);
      if (r.confetti || d.day === 24) confettiBurst();
    };
    useHolidayUi.setState({ watch: (d) => playDoor(d, false) });
    const playParty = (into: number) => {
      if (partyDone || !scene.playParty(into)) return;
      partyDone = true;
      // the contest winner is named during the party: get the result now
      setTimeout(loadContest, 3000);
      confettiBurst();
      actions.toast(into < 30 ? "The year-end party has started! Everyone's in the lounge." : "You made it: the year-end party is on in the lounge!");
      actions.log("The year-end party started in the lounge.", "jason");
    };
    const tick = () => {
      if (document.hidden) return;
      const now = Date.now();
      const t = doorTime(now);
      if (t && now >= t.at && now - t.at < DOOR_SECONDS * 1000 && sessionStorage.getItem(DOOR_KEY) !== String(t.at)) {
        sessionStorage.setItem(DOOR_KEY, String(t.at));
        const d = ADVENT[t.day - 1];
        if (d) playDoor(d, true);
      }
      const into = partyNow(now);
      if (into !== null) playParty(into);
    };
    const q = new URLSearchParams(location.search);
    const askDoor = Number(q.get("advent"));
    const demo = setTimeout(() => {
      if (askDoor >= 1 && askDoor <= 24) playDoor(ADVENT[askDoor - 1], true);
      else if (q.has("party")) playParty(0);
    }, 2500);
    tick();
    const id = setInterval(tick, 5000);
    return () => {
      clearInterval(id);
      clearTimeout(demo);
      useHolidayUi.setState({ watch: null });
    };
  }, [scene, look.seasonal]);

  // Employee of the Week (a trophy on last week's winner's desk) and the second pet, once it has moved in
  useEffect(() => {
    if (!scene) return;
    let stop = false;
    const vid = getVisitorId();
    contestScene = scene;
    const load = () => {
      api.eotw(vid).then((r) => !stop && scene.setEotw((r.winner?.id as never) ?? null), () => undefined);
      api.pet(vid).then((r) => !stop && scene.setPet(r.pet), () => undefined);
      loadContest();
      // what Kwame can mention on Floor FM: this week's Team Battle and today's standup
      api.battle(vid).then(
        (r) => r.battle && radio.setLive("battle", [`This week's Team Battle: ${r.battle.a.name} against ${r.battle.b.name}. The brief: ${r.battle.brief} Pick a winner at slash battle.`]),
        () => undefined,
      );
      api.standup().then(
        (r) => {
          const line = r.standup?.lines.find((l) => l.who !== "jason");
          if (line) radio.setLive("standup", [`From this morning's standup: ${line.text} Watch the whole thing at slash standup.`]);
        },
        () => undefined,
      );
    };
    load();
    const id = setInterval(load, 10 * 60 * 1000);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, [scene]);

  // Floor FM: DJ Kwame says his lines in the office too
  useEffect(() => {
    if (!scene) return;
    radio.onLine((line) => scene.say("kwame", line, 5));
    return () => radio.onLine(null);
  }, [scene]);

  useEffect(() => {
    scene?.setOfficeLook(look.name, look.logo, look.theme);
  }, [scene, look.name, look.logo, look.theme]);
  useEffect(() => {
    scene?.setAmbience(look.autoNight, look.seasonal);
  }, [scene, look.autoNight, look.seasonal]);
  // your own office: notes from the floor, and a shared office opened with ?office=
  useEffect(() => (scene ? scene.onArrangeNote((n) => actions.toast(n)) : undefined), [scene]);
  useEffect(() => {
    const id = new URLSearchParams(location.search).get("office");
    if (!id || !/^[0-9a-f]{12}$/.test(id)) return;
    api.getOffice(id).then((r) => arrangeUi.view(id, r.items)).catch(() => actions.toast("That office link has expired."));
  }, []);
  // your own hires at their desks
  useEffect(() => (scene ? onHiresChanged((ids) => scene.setHires(ids)) : undefined), [scene]);
  // the office cat: in 3D the hearts are a toast
  useEffect(() => scene?.onCatPetted(() => useStore.getState().view === "3d" && actions.toast("Biscuit purrs.")), [scene]);

  // your avatar on the floor, and everyone else's (presence)
  const avatar = useAvatar((st) => st.spec);
  useEffect(() => {
    scene?.setAvatar(avatar);
    presenceRef.current?.setSpec(avatar);
  }, [scene, avatar]);
  const roomId = useRoom((st) => st.id);
  useEffect(() => {
    if (!scene) return;
    const p = startPresence(scene, () => useAvatar.getState().spec, () => useHolder.getState().status?.pass ?? null, roomId);
    presenceRef.current = p;
    // in a private room: your new results go to everyone, and so does what your team is doing
    const offResults = roomId
      ? useStore.subscribe((st, prev) => {
          const fresh = st.results[0];
          if (!fresh || fresh === prev.results[0] || fresh.sharedBy || !useRoom.getState().share) return;
          if (prev.results.some((r) => r.id === fresh.id)) return;
          p.shareResult({ title: fresh.title, markdown: fresh.markdown });
        })
      : () => {};
    const sent = new Map<string, number>();
    let live = true; // scene listeners can't be removed; this one goes quiet when the room changes
    if (roomId)
      scene.onStatus((id, text, tone) => {
        if (!live || p.applying() || !useStore.getState().running) return;
        const now = Date.now();
        if (now - (sent.get(id) ?? 0) < 600) return; // a few per second at most
        sent.set(id, now);
        p.sendStatus({ who: id, text, tone });
      });
    // in a private room: what your team is working on goes into the shared queue (only if you share)
    const recent = () => useBoard.getState().cards.filter((c) => c.source !== "manual" && (c.col === "doing" || (c.col === "done" && Date.now() - c.updatedAt < 2 * 3600_000)));
    const queueOf = () =>
      !useRoom.getState().share
        ? []
        : recent()
            .sort((a, b) => b.updatedAt - a.updatedAt)
            .slice(0, 8)
            .map((c) => ({ id: c.id.slice(0, 36), title: c.title, state: c.col === "doing" ? ("doing" as const) : ("done" as const), who: c.who, at: c.updatedAt }));
    let qTimer = 0;
    const sendQueue = () => {
      window.clearTimeout(qTimer);
      qTimer = window.setTimeout(() => p.sendQueue(queueOf()), 800);
    };
    const offQueue = roomId ? useBoard.subscribe((st, prev) => st.cards !== prev.cards && sendQueue()) : () => {};
    const offShare = roomId ? useRoom.subscribe((st, prev) => st.share !== prev.share && sendQueue()) : () => {};
    const qPing = roomId ? window.setInterval(() => p.sendQueue(queueOf()), 20_000) : 0;
    if (roomId) window.setTimeout(() => p.sendQueue(queueOf()), 2500);
    return () => {
      live = false;
      offResults();
      offQueue();
      offShare();
      window.clearInterval(qPing);
      window.clearTimeout(qTimer);
      useRoomQueue.setState({ peers: {} });
      p.stop();
      presenceRef.current = null;
    };
  }, [scene, roomId]);

  // today's numbers for the lobby screen; the worker caches them for a minute
  useEffect(() => {
    if (!scene) return;
    let stop = false;
    const load = async () => {
      if (document.hidden) return;
      try {
        const r = await fetch("/api/stats/today");
        if (r.ok && !stop) scene.setStats((await r.json()) as DayStats);
      } catch {
        // keep the last numbers
      }
    };
    void load();
    const id = setInterval(load, 60 * 1000);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, [scene]);

  // verified Robinhood Chain news for the lobby screen and the News button (Paparazzi, cached by the worker)
  useEffect(() => {
    if (!scene) return;
    let stop = false;
    const load = async () => {
      if (document.hidden) return;
      try {
        const n = await api.newsLobby();
        if (stop) return;
        const shown = !n.off && (n.stories.length || n.breaking.length) ? n : null;
        scene.setNews(shown);
        setNews(shown);
      } catch {
        // keep the last headlines
      }
    };
    void load();
    const id = setInterval(load, 5 * 60 * 1000);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, [scene]);

  // the 3D view: loaded only when chosen; it draws the same simulation, so every feature keeps working
  useEffect(() => {
    if (!scene || view !== "3d") return;
    let dead = false;
    let inst: View3D | null = null;
    setLoading3d(true);
    import("../office3d/view3d")
      .then((m) => {
        if (dead || !v3Ref.current) return;
        if (!m.webglAvailable()) {
          setView("2d");
          actions.toast("3D isn't available in this browser, so the office stays in 2D.");
          return;
        }
        inst = new m.View3D(v3Ref.current, scene, { mobile: window.matchMedia("(max-width: 860px), (pointer: coarse)").matches });
        inst.onMode(setCamMode);
        if (import.meta.env.DEV) (window as unknown as { __view3d: View3D }).__view3d = inst; // for local tests
        scene.setDrawEnabled(false);
        setV3(inst);
      })
      .catch(() => {
        setView("2d");
        actions.toast("The 3D office couldn't load, so it's back in 2D.");
      })
      .finally(() => !dead && setLoading3d(false));
    return () => {
      dead = true;
      inst?.destroy();
      setV3(null);
      setCamMode("overview");
      scene.setDrawEnabled(true);
    };
  }, [scene, view]);

  // the guided tour points at the 2D office
  useEffect(() => {
    if (tourStep !== null && view === "3d") setView("2d");
  }, [tourStep, view]);

  const close = () => {
    scene?.select(null);
    useStore.setState({ selected: null });
  };

  const [dragOver, setDragOver] = useState(false);

  return (
    <div
      className={`office ${dragOver ? "drag-over" : ""} ${camOn && view === "2d" ? "cam-on" : ""}`}
      data-tour="office"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDragOver(true);
        }
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const file = e.dataTransfer.files[0];
        if (file) void attachFile(file, v3 ? v3.employeeAt(e.clientX, e.clientY) : scene?.employeeAt(e.clientX, e.clientY));
      }}
    >
      {dragOver && <div className="drop-hint">Drop the file on Sofia (spreadsheets), Hana (documents) or Elena (translation)</div>}
      <canvas ref={canvasRef} className="office-canvas" aria-label="Isometric office with the AgentFloor team" role="img" />
      <div ref={overlayRef} className="office-overlay" />
      {view === "3d" && <div ref={v3Ref} className="office3d" />}
      {view === "3d" && loading3d && <div className="office3d-loading">Building the 3D office…</div>}
      {view === "3d" ? (
        <div className="zoom-controls cam3d" role="group" aria-label="3D camera">
          <button type="button" className={camMode === "overview" ? "on" : ""} aria-pressed={camMode === "overview"} onClick={() => v3?.setMode("overview")}>Overview</button>
          <button type="button" className={camMode === "walk" ? "on" : ""} aria-pressed={camMode === "walk"} onClick={() => v3?.setMode("walk")}>Walk</button>
          <button type="button" aria-label="Reset the view" onClick={() => { v3?.setMode("overview"); v3?.resetView(); }}>⤢</button>
        </div>
      ) : (
        <div className="zoom-controls">
          <button type="button" aria-label="Zoom in" onClick={() => scene?.zoomBy(1.2)}>+</button>
          <button type="button" aria-label="Zoom out" onClick={() => scene?.zoomBy(1 / 1.2)}>−</button>
          <button type="button" aria-label="Fit office to screen" onClick={() => scene?.fit()}>⤢</button>
        </div>
      )}
      {roomId && <RoomBanner id={roomId} here={here} />}
      {here > 1 && !roomId && (
        <div className="presence-pill" role="status" title="People looking at the office right now">
          <span className="dot" aria-hidden="true" /> {here} here now
        </div>
      )}
      {scene && <FloorSwitch scene={scene} onChange={(f) => v3?.setFloor(f)} />}
      {scene && news && <NewsPill news={news} />}
      {scene && view === "2d" && <MiniFloor scene={scene} />}
      <div className="view-toggle" role="group" aria-label="Office view">
        <button type="button" aria-pressed={view === "2d"} onClick={() => setView("2d")}>2D</button>
        <button type="button" aria-pressed={view === "3d"} onClick={() => setView("3d")}>3D</button>
      </div>
      {scene && <OfficeToolbar scene={scene} />}
      {scene && camOn && view === "2d" && <CityCam scene={scene} />}
      <PlanReview />
      <VoiceMeeting />
      <Presentation />
      <ArrangeBar />
      {selected && selected !== "rosa" && scene && <ProfileCard id={selected} scene={scene} onClose={close} />}
      {selected === "rosa" && <RosaCard onClose={close} />}
      {chatWith && scene && <ChatPanel id={chatWith} scene={scene} />}
      {guest && <GuestCard guest={guest} onClose={() => setGuest(null)} />}
    </div>
  );
}

/** The other floor, live, in a corner of the 2D view. Click it to go there. */
function MiniFloor({ scene }: { scene: OfficeScene }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [other, setOther] = useState(scene.miniFloor());
  useEffect(() => {
    scene.setMini(ref.current);
    const off = scene.onFloor(() => setOther(scene.miniFloor()));
    return () => {
      off();
      scene.setMini(null);
    };
  }, [scene]);
  return (
    <button type="button" className="mini-floor" onClick={() => scene.setFloor(other)} title={`Go to floor ${other}`} aria-label={`Live view of floor ${other}. Go there.`}>
      <canvas ref={ref} aria-hidden="true" />
      <span className="mf-label">
        <span className="live-dot" aria-hidden="true" /> Floor {other}
        <span className="mf-rooms">{MINI_ROOMS[other]}</span>
      </span>
    </button>
  );
}

/** The rooms named on the live view of another floor. */
const MINI_ROOMS: Record<FloorId, string> = {
  1: " · the team, App Studio",
  2: " · Launch, Commerce, Creative, Onchain",
  3: " · Agent Studio, Support, Games",
  4: " · Finance, People, Legal",
  5: " · Podcast Studio, Events, Data",
};

const FLOOR_TITLES: Record<FloorId, string> = {
  1: "Floor 1: the team, App Studio and the Holder Lounge",
  2: "Floor 2: Launch Studio, Commerce Desk, Creative Studio, Onchain Desk and the roof terrace",
  3: "Floor 3: Agent Studio, Support Desk, Game Studio and the Loft",
  4: "Floor 4: Finance Desk, People Desk, Legal Desk, the sofa corner and the atrium",
  5: "Floor 5: Podcast Studio, Events Desk and Data Desk",
};

/** Floor 1 to 5. A dot shows when someone is working on another floor. */
function FloorSwitch({ scene, onChange }: { scene: OfficeScene; onChange: (f: FloorId) => void }) {
  const [floor, setFloor] = useState(scene.getFloor());
  const [busy, setBusy] = useState<Record<FloorId, number>>({ 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 });
  useEffect(() => {
    const off = scene.onFloor((f) => {
      setFloor(f);
      onChange(f);
    });
    const t = window.setInterval(() => setBusy(scene.floorActivity()), 700);
    return () => {
      off();
      window.clearInterval(t);
    };
  }, [scene, onChange]);
  return (
    <div className="floor-switch" role="group" aria-label="Floor">
      <span className="fs-label" aria-hidden="true">FLOOR</span>
      {FLOORS.map((f) => (
        <button key={f} type="button" aria-pressed={floor === f} title={FLOOR_TITLES[f]} onClick={() => scene.setFloor(f)}>
          {f}
          {floor !== f && busy[f] > 0 && <span className="fs-dot" aria-label={`${busy[f]} working on floor ${f}`} />}
        </button>
      ))}
    </div>
  );
}

function GuestCard({ guest, onClose }: { guest: HolderGuest; onClose: () => void }) {
  return (
    <div className="card profile-card guest-card" role="dialog" aria-label={`Top holder ${guest.rank}`}>
      <button type="button" className="icon-btn close" aria-label="Close" onClick={onClose}>×</button>
      <div className={`guest-tag rank-${guest.rank}`}>{titleFor(guest.rank)} · #{guest.rank} $AGFL holder</div>
      <h3 className="guest-addr" title={guest.address}>{short(guest.address)}</h3>
      <p className="guest-share">
        Holds <b>{guest.share.toFixed(2)}%</b> of the supply
      </p>
      <code className="guest-full">{guest.address}</code>
      <a className="btn ghost small" href={`https://robinhoodchain.blockscout.com/address/${guest.address}`} target="_blank" rel="noopener">
        View on the explorer
      </a>
      <p className="guest-note">A visitor, not staff. The top 3 wallets drop by, read live from Robinhood Chain. The title is just for fun: it gives no rights, rewards or ownership.</p>
    </div>
  );
}

function ProfileCard({ id, scene, onClose }: { id: EmployeeId; scene: OfficeScene; onClose: () => void }) {
  const holderTier = useHolder((st) => st.status?.tier ?? 0);
  const e = TEAM_BY_ID[id];
  const status = useStore((s) => s.statuses[id]);
  const last = useStore((s) => s.lastWork[id]);
  const held = useStore((s) => s.held.includes(id));
  const busy = scene.isBusy(id);
  const go = (a: PlaceAction) => sendTo(scene, [id], a);
  return (
    <div className="card profile-card" role="dialog" aria-label={`${e.name}, ${e.role}`}>
      <button type="button" className="icon-btn close" aria-label="Close" onClick={onClose}>×</button>
      <div className="profile-head">
        <Avatar id={id} size={56} />
        <div>
          <h3>{e.name}</h3>
          <p className="muted">{e.role}</p>
        </div>
      </div>
      <p className="bio">{e.bio}</p>
      {id !== "rosa" && <EmployeeMemory id={id} />}
      <p className="status-line">
        <StatusDot tone={status?.text ? status.tone : "idle"} /> {status?.text || "At their desk"}
      </p>
      {last && (
        <div className="last-work">
          <span className="label">Last work</span>
          <p>{markdownToPlainText(last).slice(0, 180)}…</p>
        </div>
      )}
      <div className="place-actions" role="group" aria-label={`Send ${e.name} somewhere`}>
        <button type="button" className="btn small" disabled={busy} onClick={() => go("meeting")}>Meeting room</button>
        <button type="button" className="btn small" disabled={busy} onClick={() => go("coffee")}>Coffee break</button>
        <button type="button" className="btn small" disabled={busy} onClick={() => go("lounge")}>Sofa</button>
        <button type="button" className="btn small" disabled={busy || (!held && scene.isAtHome(id))} onClick={() => go("home")}>
          Back to desk
        </button>
      </div>
      {busy && <p className="muted small">{e.name} is busy with a task right now.</p>}
      {id === "grace" && (
        <button type="button" className="btn block rec-btn" disabled={busy} onClick={() => services.meeting?.open()}>
          <span className="rec-icon" aria-hidden="true" /> Record a meeting
        </button>
      )}
      {id === "ravi" && (
        <button
          type="button"
          className="btn block"
          disabled={busy}
          onClick={() => {
            useStore.setState({ outputKind: "site", selected: null });
            document.getElementById("task")?.focus();
            actions.toast("Describe the website in the task box and the team will build it.");
          }}
        >
          🌐 Ask Ravi for a website
        </button>
      )}
      {TEAM_BY_ID[id].custom && (
        <div className="result-actions">
          <button type="button" className="btn small" onClick={() => hiresUi.open(id as HireId)}>Edit</button>
          <button
            type="button"
            className="btn small danger"
            disabled={busy}
            onClick={() => {
              const n = TEAM_BY_ID[id].name;
              hiresUi.remove(id as HireId);
              actions.toast(`${n} packed up their desk.`);
            }}
          >
            Let go
          </button>
        </div>
      )}
      {TEAM_BY_ID[id].launch && (
        <button
          type="button"
          className="btn block"
          disabled={busy}
          onClick={() => {
            useStore.setState({ outputKind: "launch", selected: null });
            document.getElementById("task")?.focus();
            actions.toast("Describe what you're launching and Launch Studio will write the kit.");
          }}
        >
          🚀 Get a launch kit from Launch Studio
        </button>
      )}
      {TEAM_BY_ID[id].creative && (
        <button
          type="button"
          className="btn block"
          disabled={busy}
          onClick={() => {
            useStore.setState({ outputKind: "creative", selected: null });
            document.getElementById("task")?.focus();
            actions.toast("Describe the video you want and Creative Studio will write the video kit.");
          }}
        >
          🎬 Get a video kit from Creative Studio
        </button>
      )}
      {TEAM_BY_ID[id].onchain && (
        <button
          type="button"
          className="btn block"
          disabled={busy}
          onClick={() => {
            useStore.setState({ outputKind: "onchain", selected: null });
            document.getElementById("task")?.focus();
            actions.toast("Paste a token, wallet or transaction (any chain) and Onchain Desk will write the chain kit. Read-only.");
          }}
        >
          ⛓️ Get a chain kit from Onchain Desk
        </button>
      )}
      {TEAM_BY_ID[id].agent && (
        <button
          type="button"
          className="btn block"
          disabled={busy}
          onClick={() => {
            useStore.setState({ outputKind: "agent", selected: null });
            document.getElementById("task")?.focus();
            actions.toast("Describe the agent you want and Agent Studio will design it, write its prompt, test it and get it ready to launch.");
          }}
        >
          🤖 Get an agent kit from Agent Studio
        </button>
      )}
      {TEAM_BY_ID[id].game && (
        <button
          type="button"
          className="btn block"
          disabled={busy}
          onClick={() => {
            useStore.setState({ outputKind: "game", selected: null });
            document.getElementById("task")?.focus();
            actions.toast("Describe your game and Game Studio will design it, draw it, score it, code it and playtest it for real.");
          }}
        >
          🎮 Make a game with Game Studio
        </button>
      )}
      {TEAM_BY_ID[id].support && (
        <button
          type="button"
          className="btn block"
          disabled={busy}
          onClick={() => {
            useStore.setState({ outputKind: "support", selected: null });
            document.getElementById("task")?.focus();
            actions.toast("Tell Support Desk about your business (and paste customer messages if you have some) for a full support kit.");
          }}
        >
          🎧 Get a support kit from Support Desk
        </button>
      )}
      {TEAM_BY_ID[id].finance && (
        <button
          type="button"
          className="btn block"
          disabled={busy}
          onClick={() => {
            useStore.setState({ outputKind: "finance", selected: null });
            document.getElementById("task")?.focus();
            actions.toast("Attach a bank or payment export (CSV or Excel) and tell Finance Desk about the business. The file is read in your browser.");
          }}
        >
          📊 Get a finance kit from Finance Desk
        </button>
      )}
      {TEAM_BY_ID[id].people && (
        <button
          type="button"
          className="btn block"
          disabled={busy}
          onClick={() => {
            useStore.setState({ outputKind: "people", selected: null });
            document.getElementById("task")?.focus();
            actions.toast("Tell People Desk about the role you're hiring for. You can screen CVs in the kit afterwards: names and contacts are taken out in your browser.");
          }}
        >
          🤝 Get a people kit from People Desk
        </button>
      )}
      {TEAM_BY_ID[id].legal && (
        <button
          type="button"
          className="btn block"
          disabled={busy}
          onClick={() => {
            useStore.setState({ outputKind: "legal", selected: null });
            document.getElementById("task")?.focus();
            actions.toast("Tell Legal Desk what you need, or attach a contract you were sent: names, contacts and numbers are taken out in your browser before Naomi reads it.");
          }}
        >
          ⚖️ Get a legal kit from Legal Desk
        </button>
      )}
      {TEAM_BY_ID[id].podcast && (
        <button
          type="button"
          className="btn block"
          disabled={busy}
          onClick={() => {
            useStore.setState({ outputKind: "podcast", selected: null });
            document.getElementById("task")?.focus();
            actions.toast("Give Podcast Studio a topic: Quinn and Jude write it, Nina and Max record it, Bea paints the cover and Wren puts it on your show's feed.");
          }}
        >
          🎙️ Get a podcast episode from Podcast Studio
        </button>
      )}
      {TEAM_BY_ID[id].events && (
        <button
          type="button"
          className="btn block"
          disabled={busy}
          onClick={() => {
            useStore.setState({ outputKind: "events", selected: null });
            document.getElementById("task")?.focus();
            actions.toast("Tell Events Desk about your event: what, for whom, when and where. You get the plan, a page with RSVPs, badges and the follow-up.");
          }}
        >
          🎉 Get an event kit from Events Desk
        </button>
      )}
      {TEAM_BY_ID[id].data && (
        <button
          type="button"
          className="btn block"
          disabled={busy}
          onClick={() => {
            useStore.setState({ outputKind: "datadesk", selected: null });
            document.getElementById("task")?.focus();
            actions.toast("Attach a CSV or Excel file: Dorian tidies it in your browser, Anya draws the charts, Oona compares the weeks, and Rhea's dashboard is one link to share.");
          }}
        >
          📊 Get a data kit from Data Desk
        </button>
      )}
      {TEAM_BY_ID[id].commerce && (
        <button
          type="button"
          className="btn block"
          disabled={busy}
          onClick={() => {
            useStore.setState({ outputKind: "commerce", selected: null });
            document.getElementById("task")?.focus();
            actions.toast("Describe what you sell (or attach a product or review spreadsheet) and Commerce Desk will write the store kit.");
          }}
        >
          🛒 Get a store kit from Commerce Desk
        </button>
      )}
      {TEAM_BY_ID[id].studio && (
        <button
          type="button"
          className="btn block"
          disabled={busy}
          onClick={() => {
            useStore.setState({ outputKind: "app", selected: null });
            document.getElementById("task")?.focus();
            actions.toast("Describe your app idea in the task box and App Studio will build it.");
          }}
        >
          🧩 Build an app with App Studio
        </button>
      )}
      {id === "pablo" && (
        <button
          type="button"
          className="btn block"
          disabled={busy}
          onClick={() => {
            useStore.setState({ outputKind: "image", selected: null });
            document.getElementById("task")?.focus();
            actions.toast("Describe the image in the task box and Pablo will paint it.");
          }}
        >
          🎨 Ask Pablo for an image
        </button>
      )}
      {e.holderOnly && !holderTier && (
        <p className="notice small holder-note">
          {e.name} works with verified $AGFL holders. Verify your wallet to chat with him or have Jason bring him onto your tasks.
        </p>
      )}
      {e.chattable && (e.holderOnly && !holderTier ? (
        <button type="button" className="btn block holder-btn" onClick={() => holderUi.open()}>
          🔒 Holder perks
        </button>
      ) : (
        <div className="emp-talk">
          <button type="button" className="btn primary block" onClick={() => useStore.setState({ chatWith: id, selected: null })}>
            Chat with {e.name}
          </button>
          {!e.holderOnly && !e.custom && (
            <button type="button" className="btn block" title={`Call ${e.name}: talk out loud, they answer in their own voice`} onClick={() => { useStore.setState({ selected: null }); void callUi.open(id); }}>
              📞 Call
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

function RosaCard({ onClose }: { onClose: () => void }) {
  const quota = useStore((s) => s.quota);
  const lastMode = useStore((s) => s.lastMode);
  const reset = quota ? new Date(quota.resetsAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
  const left = (k: "task" | "chat" | "meeting" | "image" | "site" | "app" | "launch" | "commerce" | "creative" | "onchain" | "agent" | "game" | "support" | "finance" | "people" | "legal" | "podcast" | "events" | "datadesk") => (quota?.owner ? "Unlimited" : quota ? Math.max(0, (quota.limits[k] ?? 1) - (quota.used[k] ?? 0)) : "–");
  return (
    <div className="card profile-card" role="dialog" aria-label="Rosa, Receptionist">
      <button type="button" className="icon-btn close" aria-label="Close" onClick={onClose}>×</button>
      <div className="profile-head">
        <Avatar id="rosa" size={56} />
        <div>
          <h3>Rosa</h3>
          <p className="muted">Receptionist</p>
        </div>
      </div>
      {quota?.owner ? (
        <p className="notice small">
          👑 Owner mode: no daily limits in this browser, and the team always uses the main AI models. Your usage still counts toward the daily AI budget.{" "}
          <button type="button" className="link-btn" onClick={() => leaveOwnerMode()}>Turn off owner mode</button>
        </p>
      ) : ownerToken() ? (
        <p className="notice small">
          This browser has an owner link, but the server didn't accept it (wrong or changed OWNER_TOKEN).{" "}
          <button type="button" className="link-btn" onClick={() => leaveOwnerMode()}>Forget it</button>
        </p>
      ) : null}
      <p className="bio">Welcome back! Here's what you have left today:</p>
      <ul className="quota-list">
        <li><b>{left("task")}</b> team tasks</li>
        <li><b>{left("chat")}</b> chat messages</li>
        <li><b>{left("meeting")}</b> meeting recordings</li>
        <li><b>{left("image")}</b> images from Pablo</li>
        <li><b>{left("site")}</b> websites from Ravi</li>
        <li><b>{left("app")}</b> app from App Studio</li>
        <li><b>{left("launch")}</b> launch kit from Launch Studio</li>
        <li><b>{left("commerce")}</b> store kit from Commerce Desk</li>
        <li><b>{left("creative")}</b> video kit from Creative Studio</li>
        <li><b>{left("onchain")}</b> chain kit from Onchain Desk</li>
        <li><b>{left("agent")}</b> agent kit from Agent Studio</li>
        <li><b>{left("game")}</b> game from Game Studio</li>
        <li><b>{left("support")}</b> support kit from Support Desk</li>
        <li><b>{left("finance")}</b> finance kit from Finance Desk</li>
        <li><b>{left("people")}</b> people kit from People Desk</li>
        <li><b>{left("legal")}</b> legal kit from Legal Desk</li>
        <li><b>{left("podcast")}</b> podcast episode from Podcast Studio</li>
        <li><b>{left("events")}</b> event kit from Events Desk</li>
        <li><b>{left("datadesk")}</b> data kit from Data Desk</li>
      </ul>
      {reset && <p className="muted small">Your free quota resets at {reset} (your time).</p>}
      {lastMode === "fallback" && (
        <p className="notice">Today's AI budget is used up, so the team is on a lighter free model. Answers may be simpler.</p>
      )}
      {lastMode === "demo" && <p className="notice">The team is in demo mode right now and gives sample answers.</p>}
      <DesktopNotifyToggle />
      <p className="muted small">
        Everyone here is an AI. <a href="/ai" target="_blank" rel="noopener">AI disclosure</a> · <a href="/privacy" target="_blank" rel="noopener">Privacy</a> · <a href="/terms" target="_blank" rel="noopener">Terms</a>
      </p>
      <button
        type="button"
        className="btn block"
        onClick={() => {
          onClose();
          useStore.setState({ tourStep: 0 });
        }}
      >
        Replay the tour
      </button>
    </div>
  );
}

function HanaDocChip() {
  const doc = useStore((s) => s.hanaDoc);
  if (!doc) return null;
  return (
    <div className="doc-chip">
      📄 <span>{doc.name}</span>
      <span className="muted small">on Hana's desk</span>
      <button type="button" className="icon-btn" aria-label="Remove document" onClick={() => useStore.setState({ hanaDoc: null })}>×</button>
    </div>
  );
}

function DesktopNotifyToggle() {
  const [on, setOn] = useState(desktopNotificationsOn);
  if (!desktopNotificationsSupported()) return null;
  return (
    <label className="notify-toggle">
      <input
        type="checkbox"
        checked={on}
        onChange={async (e) => {
          const ok = await setDesktopNotifications(e.target.checked);
          setOn(ok);
          if (e.target.checked && !ok) actions.toast("Notifications are blocked in your browser settings.");
        }}
      />
      <span>Notify me on my desktop when work is done (even in another tab)</span>
    </label>
  );
}

/** Everyone's jobs in a shared office, newest first: yours and your teammates'. */
function RoomQueue() {
  const peers = useRoomQueue((s) => s.peers);
  const cards = useBoard((s) => s.cards);
  const mine = cards
    .filter((c) => c.source !== "manual" && (c.col === "doing" || (c.col === "done" && Date.now() - c.updatedAt < 2 * 3600_000)))
    .map((c) => ({ id: c.id, title: c.title, state: c.col === "doing" ? "doing" : "done", who: c.who, at: c.updatedAt, from: "You" }));
  const all = [...mine, ...Object.values(peers).flatMap((p) => p.items.map((it) => ({ ...it, from: p.from })))]
    .sort((a, b) => (a.state === b.state ? b.at - a.at : a.state === "doing" ? -1 : 1))
    .slice(0, 14);
  return (
    <div className="card room-queue">
      <b>Shared queue</b>
      {!all.length ? (
        <p className="muted small">Nothing yet. Anyone in this office can give the team a task: it shows up here for everyone, and finished results are shared.</p>
      ) : (
        <ul>
          {all.map((it) => (
            <li key={`${it.from}:${it.id}`} className={it.state}>
              <span className={`q-dot ${it.state}`} aria-hidden="true" />
              <span className="q-title">{it.title}</span>
              <span className="muted small">
                {it.from}
                {it.who && isEmployeeId(it.who) ? ` · ${TEAM_BY_ID[it.who].name}` : ""}
                {it.state === "done" ? " · done" : " · working"}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** A private room: who's here, the invite link, and whether your results are shared. */
function RoomBanner({ id, here }: { id: string; here: number }) {
  const share = useRoom((st) => st.share);
  const [queue, setQueue] = useState(true);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(roomLink(id));
      actions.toast("Invite link copied.");
    } catch {
      actions.toast(roomLink(id));
    }
  };
  return (
    <div className="room-banner" role="status">
      <span className="dot" aria-hidden="true" />
      <b>Shared office</b>
      <span className="muted">{here > 1 ? `${here} here` : "Only you so far"}</span>
      <label className="room-share" title="Results you make here go to everyone in this office">
        <input type="checkbox" checked={share} onChange={(e) => roomUi.setShare(e.target.checked)} /> Share my results
      </label>
      <button type="button" className="btn small" onClick={() => void copy()}>
        Copy invite
      </button>
      <button type="button" className={`btn small ${queue ? "primary" : ""}`} aria-pressed={queue} onClick={() => setQueue((v) => !v)}>
        Queue
      </button>
      <button type="button" className="btn small ghost" onClick={() => roomUi.leave()}>
        Leave
      </button>
      {queue && <RoomQueue />}
    </div>
  );
}

/** 🔊 on a chat reply: the employee reads it out loud in their own voice. */
function SpeakButton({ k, text, who }: { k: string; text: string; who: EmployeeId }) {
  const speech = useSpeech();
  const on = speech.playing === k, loading = speech.loading === k;
  return (
    <button type="button" className={`speak-btn${on ? " on" : ""}`} aria-label={on ? "Stop" : "Read aloud"} title={on ? "Stop" : "Read aloud"} onClick={() => void speak(k, text, who)}>
      {loading ? "…" : on ? "■" : "🔊"}
    </button>
  );
}

function ChatPanel({ id, scene }: { id: EmployeeId; scene: OfficeScene }) {
  const e = TEAM_BY_ID[id];
  const msgs = useStore((s) => s.chats[id]);
  const pending = useStore((s) => s.chatPending === id);
  const quota = useStore((s) => s.quota);
  const [text, setText] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const list = msgs ?? [];

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [list.length, pending]);

  const send = () => {
    if (!text.trim() || pending) return;
    void sendChat(scene, id, text);
    setText("");
  };
  const left = quota ? Math.max(0, quota.limits.chat - quota.used.chat) : null;

  return (
    <section className="card chat-panel" aria-label={`Chat with ${e.name}`}>
      <header>
        <Avatar id={id} size={34} />
        <div>
          <b>{e.name}</b>
          <span className="muted small">{e.role}</span>
        </div>
        <button type="button" className="icon-btn" aria-label="Close chat" onClick={() => useStore.setState({ chatWith: null })}>×</button>
      </header>
      {id === "hana" && <HanaDocChip />}
      <div className="chat-list" ref={listRef}>
        {list.length === 0 && <p className="muted small center">Say hi to {e.name}. Each message uses one free chat.</p>}
        {list.map((m, i) =>
          m.role === "user" ? (
            <div key={i} className="msg user">{m.content}</div>
          ) : (
            <div key={i} className={`msg-wrap bot`}>
              <div className={`msg bot ${m.note ? "note" : ""}`} dangerouslySetInnerHTML={{ __html: renderMarkdown(m.content) }} />
              {!m.note && <SpeakButton k={`chat:${id}:${i}`} text={m.content} who={id} />}
            </div>
          ),
        )}
        {pending && <div className="msg bot typing"><span /><span /><span /></div>}
      </div>
      <form
        className="chat-input"
        onSubmit={(ev) => {
          ev.preventDefault();
          send();
        }}
      >
        <label className="sr-only" htmlFor="chat-text">Message {e.name}</label>
        <textarea
          id="chat-text"
          rows={2}
          value={text}
          maxLength={2000}
          placeholder={`Message ${e.name}…`}
          onChange={(ev) => setText(ev.target.value)}
          onKeyDown={(ev) => {
            if (ev.key === "Enter" && !ev.shiftKey) {
              ev.preventDefault();
              send();
            }
          }}
        />
        <button type="submit" className="btn primary" disabled={pending || !text.trim() || left === 0}>Send</button>
      </form>
      {left !== null && <p className="muted small chat-left">{quota?.owner ? "👑 Owner mode: unlimited chat" : `${left} free chat messages left today`}</p>}
    </section>
  );
}
