import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { AgentsPage, ChatPage, JobsPage, LeaderboardPage, LedgerPage, SantaPage, WeeklyPage, ContestPage, StandupPage, BattlePage, WrappedPage, MeetPage } from "./chatapp/lazy";
import { CharacterSheet } from "./components/CharacterSheet";
import { ErrorBoundary } from "./components/ErrorBoundary";
import "./styles.css";
import "./glass.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>{import.meta.env.DEV && new URLSearchParams(location.search).has("sheet") ? <CharacterSheet /> : /^\/chat\/?$/.test(location.pathname) ? <ChatPage /> : /^\/ledger\/?$/.test(location.pathname) ? <LedgerPage /> : /^\/agents\/?$/.test(location.pathname) ? <AgentsPage /> : /^\/jobs(\/[A-Za-z0-9_-]+)?\/?$/.test(location.pathname) ? <JobsPage /> : /^\/leaderboard\/?$/.test(location.pathname) ? <LeaderboardPage /> : /^\/weekly\/?$/.test(location.pathname) ? <WeeklyPage /> : /^\/santa\/?$/.test(location.pathname) ? <SantaPage /> : /^\/contest\/?$/.test(location.pathname) ? <ContestPage /> : /^\/standup\/?$/.test(location.pathname) ? <StandupPage /> : /^\/battle\/?$/.test(location.pathname) ? <BattlePage /> : /^\/wrapped\/?$/.test(location.pathname) ? <WrappedPage /> : /^\/meet\/?$/.test(location.pathname) || (location.pathname === "/" && !location.search) ? <MeetPage /> : <App />}</ErrorBoundary>
  </StrictMode>,
);
