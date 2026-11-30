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
