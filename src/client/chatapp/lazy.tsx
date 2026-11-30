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
