// Dev-only design sheet: every character drawn large from the front, back and seated (open /?sheet).
import { useEffect, useRef } from "react";
import { TEAM } from "../../shared/team";
import { drawCharacter, type CharPose } from "../office/draw";

const POSES: [string, Partial<CharPose>][] = [
  ["front", { facing: "+x" }],
  ["left", { facing: "+y" }],
  ["back", { facing: "-y" }],
  ["walking", { facing: "+x", walkPhase: 1.2 }],
  ["seated", { facing: "+y", sitting: true, working: true }],
];

function Cell({ id, pose }: { id: (typeof TEAM)[number]["id"]; pose: Partial<CharPose> }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!;
    const k = 4;
    cv.width = 64 * k * 2;
    cv.height = 80 * k * 2;
    const ctx = cv.getContext("2d")!;
    ctx.setTransform(k * 2, 0, 0, k * 2, 0, 0);
    const e = TEAM.find((t) => t.id === id)!;
    drawCharacter(ctx, 32, 74, e, { facing: "+x", sitting: false, walkPhase: 0, working: false, t: 0, jump: 0, ...pose });
  }, [id, pose]);
  return <canvas ref={ref} style={{ width: 64 * 4, height: 80 * 4, background: "#EEF2FB", borderRadius: 12 }} />;
}

export function CharacterSheet() {
  return (
    <div style={{ padding: 16, display: "grid", gap: 16, background: "#fff", minHeight: "100vh", overflow: "auto" }}>
      {TEAM.map((e) => (
        <div key={e.id} style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <b style={{ width: 70, fontFamily: "Space Grotesk" }}>{e.name}</b>
          {POSES.map(([label, pose]) => (
            <Cell key={label} id={e.id} pose={pose} />
          ))}
        </div>
      ))}
    </div>
  );
}
