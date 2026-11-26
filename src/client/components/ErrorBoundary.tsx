import { Component, type ReactNode } from "react";

/** Last line of defence: a friendly screen instead of a blank page if something crashes. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(err: unknown) {
    console.error("AgentFloor crashed:", err);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="crash">
        <div className="card">
          <h1>Something went wrong in the office</h1>
          <p className="muted">Your files and progress are safe in this browser. Reloading usually fixes it.</p>
          <button type="button" className="btn primary" onClick={() => location.reload()}>Reload AgentFloor</button>
        </div>
      </div>
    );
  }
}
