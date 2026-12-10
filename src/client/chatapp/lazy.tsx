import { lazy, Suspense } from "react";

const ChatApp = lazy(() => import("./ChatApp").then((m) => ({ default: m.ChatApp })));

/** The chat page, loaded only on /chat. */
export function ChatPage() {
  return (
    <Suspense fallback={<div style={{ position: "fixed", inset: 0, display: "grid", placeItems: "center", color: "#64748B", fontFamily: "Inter, sans-serif" }}>Opening the chat…</div>}>
      <ChatApp />
    </Suspense>
  );
}

const LedgerApp = lazy(() => import("../ledger/LedgerApp").then((m) => ({ default: m.LedgerApp })));

/** The public ledger, loaded only on /ledger. */
export function LedgerPage() {
  return (
    <Suspense fallback={<div style={{ position: "fixed", inset: 0, display: "grid", placeItems: "center", color: "#64748B", fontFamily: "Inter, sans-serif" }}>Opening the ledger…</div>}>
      <LedgerApp />
    </Suspense>
  );
}

const AgentsApp = lazy(() => import("../ledger/AgentsApp").then((m) => ({ default: m.AgentsApp })));

/** The agent directory, loaded only on /agents. */
export function AgentsPage() {
  return (
    <Suspense fallback={<div style={{ position: "fixed", inset: 0, display: "grid", placeItems: "center", color: "#64748B", fontFamily: "Inter, sans-serif" }}>Opening the directory…</div>}>
      <AgentsApp />
    </Suspense>
  );
}

const JobsApp = lazy(() => import("../ledger/JobsApp").then((m) => ({ default: m.JobsApp })));

/** The jobs board, loaded only on /jobs. */
export function JobsPage() {
  return (
    <Suspense fallback={<div style={{ position: "fixed", inset: 0, display: "grid", placeItems: "center", color: "#64748B", fontFamily: "Inter, sans-serif" }}>Opening the jobs board…</div>}>
      <JobsApp />
    </Suspense>
  );
}

const LeaderboardApp = lazy(() => import("../ledger/LeaderboardApp").then((m) => ({ default: m.LeaderboardApp })));

/** The weekly leaderboard, loaded only on /leaderboard. */
export function LeaderboardPage() {
  return (
    <Suspense fallback={<div style={{ position: "fixed", inset: 0, display: "grid", placeItems: "center", color: "#64748B", fontFamily: "Inter, sans-serif" }}>Opening the leaderboard…</div>}>
      <LeaderboardApp />
    </Suspense>
  );
}

const WeeklyApp = lazy(() => import("../ledger/WeeklyApp").then((m) => ({ default: m.WeeklyApp })));

/** The Office Weekly and its votes, loaded only on /weekly. */
export function WeeklyPage() {
  return (
    <Suspense fallback={<div style={{ position: "fixed", inset: 0, display: "grid", placeItems: "center", color: "#64748B", fontFamily: "Inter, sans-serif" }}>Opening the Weekly…</div>}>
      <WeeklyApp />
    </Suspense>
  );
}

const SantaApp = lazy(() => import("../ledger/SantaApp").then((m) => ({ default: m.SantaApp })));

/** The Secret Santa wall, loaded only on /santa. */
export function SantaPage() {
  return (
    <Suspense fallback={<div style={{ position: "fixed", inset: 0, display: "grid", placeItems: "center", color: "#64748B", fontFamily: "Inter, sans-serif" }}>Opening the gift wall…</div>}>
      <SantaApp />
    </Suspense>
  );
}

const ContestApp = lazy(() => import("../ledger/ContestApp").then((m) => ({ default: m.ContestApp })));

/** The Office Contest: entries, votes and the winner, loaded only on /contest. */
export function ContestPage() {
  return (
    <Suspense fallback={<div style={{ position: "fixed", inset: 0, display: "grid", placeItems: "center", color: "#64748B", fontFamily: "Inter, sans-serif" }}>Opening the contest…</div>}>
      <ContestApp />
    </Suspense>
  );
}

const StandupApp = lazy(() => import("../ledger/StandupApp").then((m) => ({ default: m.StandupApp })));

/** The daily standup, loaded only on /standup. */
export function StandupPage() {
  return (
    <Suspense fallback={<div style={{ position: "fixed", inset: 0, display: "grid", placeItems: "center", color: "#64748B", fontFamily: "Inter, sans-serif" }}>Opening the standup…</div>}>
      <StandupApp />
    </Suspense>
  );
}

const BattleApp = lazy(() => import("../ledger/BattleApp").then((m) => ({ default: m.BattleApp })));

/** The Team Battle, loaded only on /battle. */
export function BattlePage() {
  return (
    <Suspense fallback={<div style={{ position: "fixed", inset: 0, display: "grid", placeItems: "center", color: "#64748B", fontFamily: "Inter, sans-serif" }}>Opening the Team Battle…</div>}>
      <BattleApp />
    </Suspense>
  );
}

const WrappedApp = lazy(() => import("../ledger/WrappedApp").then((m) => ({ default: m.WrappedApp })));

/** The office's year, loaded only on /wrapped. */
export function WrappedPage() {
  return (
    <Suspense fallback={<div style={{ position: "fixed", inset: 0, display: "grid", placeItems: "center", color: "#64748B", fontFamily: "Inter, sans-serif" }}>Opening the year…</div>}>
      <WrappedApp />
    </Suspense>
  );
}

const MeetApp = lazy(() => import("../meet/MeetApp").then((m) => ({ default: m.MeetApp })));

/** Meet the leaders, loaded only on /meet. */
export function MeetPage() {
  return (
    <Suspense fallback={<div style={{ position: "fixed", inset: 0, background: "#0B1640" }} />}>
      <MeetApp />
    </Suspense>
  );
}

const StatsApp = lazy(() => import("../ledger/StatsApp").then((m) => ({ default: m.StatsApp })));

/** The owner's visitor counts, loaded only on /stats. */
export function StatsPage() {
  return (
    <Suspense fallback={<div style={{ position: "fixed", inset: 0, display: "grid", placeItems: "center", color: "#64748B", fontFamily: "Inter, sans-serif" }}>Opening the counts…</div>}>
      <StatsApp />
    </Suspense>
  );
}
