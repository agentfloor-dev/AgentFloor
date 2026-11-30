import { useState } from "react";
import { TEAM_BY_ID } from "../../shared/team";
import type { MeetingReplay } from "../../shared/account";
import { services } from "../services";
import { useStore } from "../store";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A meeting the team held while you were away: watch them talk it through in the meeting room. */
export function ReplayExtras({ replay }: { replay: MeetingReplay }) {
  const running = useStore((s) => s.running);
  const [playing, setPlaying] = useState(false);
  const watch = async () => {
    const scene = services.scene;
    if (!scene || playing) return;
    setPlaying(true);
    const ids = [...new Set(["jason", "grace", ...replay.people])].filter((id) => TEAM_BY_ID[id as keyof typeof TEAM_BY_ID]) as (keyof typeof TEAM_BY_ID)[];
    try {
      if (scene.getFloor() !== 1) scene.setFloor(1);
      await scene.gatherInMeetingRoom(ids);
      scene.setStatus("grace", "Taking notes…", "work");
      for (const l of replay.lines) {
        const seconds = Math.min(10, Math.max(3.5, l.text.split(/\s+/).length / 2.6 + 1.2));
        scene.say(l.id, l.text.length > 140 ? `${l.text.slice(0, 138)}…` : l.text, seconds);
        await sleep(seconds * 1000);
      }
    } finally {
      scene.clearStatus("grace");
      void scene.returnToDesks(ids);
      setPlaying(false);
    }
  };
  return (
    <div className="doc-extras">
      <div className="result-actions">
        <button type="button" className="btn small primary" disabled={running || playing} onClick={() => void watch()}>
          {playing ? "In the meeting room…" : "▶ Watch the meeting"}
        </button>
      </div>
      <p className="muted small">
        The team met while you were away: {["jason", ...replay.people].map((id) => TEAM_BY_ID[id as keyof typeof TEAM_BY_ID]?.name).filter(Boolean).join(", ")}, with Grace taking notes. Watch them talk it through in the meeting room.
      </p>
    </div>
  );
}
