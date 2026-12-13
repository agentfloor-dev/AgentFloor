import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { AgentsPage, ChatPage, JobsPage, LeaderboardPage, LedgerPage, SantaPage, WeeklyPage, ContestPage, StandupPage, BattlePage, WrappedPage, MeetPage, StatsPage } from "./chatapp/lazy";
import { CharacterSheet } from "./components/CharacterSheet";
import { ErrorBoundary } from "./components/ErrorBoundary";
import "./styles.css";
import "./glass.css";
import { DoorPage } from "./components/EventDoor";

/**
 * The front page is Meet the leaders; the office lives at /office. A "/" link that carries one of the office's own
 * parameters (an invite, a room, a task, a sign-in link, the installed app…) still opens the office, so links shared
 * before the move keep working. Anything else on "/" (?leader=ada, ?utm_source=…, ?fbclid=…) is the front page.
 */
const OFFICE_PARAMS = ["room", "office", "task", "ref", "wrapped", "source", "notour", "gallery", "signin", "linkwallet", "addemail", "owner", "cam", "event", "advent", "show", "chat"];
const front = location.pathname === "/" && !OFFICE_PARAMS.some((k) => new URLSearchParams(location.search).has(k));

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>{import.meta.env.DEV && new URLSearchParams(location.search).has("sheet") ? <CharacterSheet /> : /^\/chat\/?$/.test(location.pathname) ? <ChatPage /> : /^\/ledger\/?$/.test(location.pathname) ? <LedgerPage /> : /^\/agents\/?$/.test(location.pathname) ? <AgentsPage /> : /^\/jobs(\/[A-Za-z0-9_-]+)?\/?$/.test(location.pathname) ? <JobsPage /> : /^\/leaderboard\/?$/.test(location.pathname) ? <LeaderboardPage /> : /^\/weekly\/?$/.test(location.pathname) ? <WeeklyPage /> : /^\/santa\/?$/.test(location.pathname) ? <SantaPage /> : /^\/contest\/?$/.test(location.pathname) ? <ContestPage /> : /^\/standup\/?$/.test(location.pathname) ? <StandupPage /> : /^\/battle\/?$/.test(location.pathname) ? <BattlePage /> : /^\/wrapped\/?$/.test(location.pathname) ? <WrappedPage /> : /^\/stats\/?$/.test(location.pathname) ? <StatsPage /> : /^\/door\/?$/.test(location.pathname) ? <DoorPage /> : /^\/meet\/?$/.test(location.pathname) || front ? <MeetPage /> : <App />}</ErrorBoundary>
  </StrictMode>,
);
