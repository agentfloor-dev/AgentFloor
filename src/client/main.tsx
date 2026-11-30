import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { ChatPage, LedgerPage } from "./chatapp/lazy";
import { CharacterSheet } from "./components/CharacterSheet";
import { ErrorBoundary } from "./components/ErrorBoundary";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>{import.meta.env.DEV && new URLSearchParams(location.search).has("sheet") ? <CharacterSheet /> : /^\/chat\/?$/.test(location.pathname) ? <ChatPage /> : /^\/ledger\/?$/.test(location.pathname) ? <LedgerPage /> : <App />}</ErrorBoundary>
  </StrictMode>,
);
