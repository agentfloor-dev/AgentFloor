import { useEffect, useRef } from "react";
import { TEAM_BY_ID, type EmployeeId } from "../../shared/team";
import { drawCharacter, shade } from "../office/draw";

export function LogoIcon({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      <polygon points="10,50 50,70 50,82 10,62" fill="#1E3FAE" />
      <polygon points="50,70 90,50 90,62 50,82" fill="#2549C8" />
      <polygon points="50,30 90,50 50,70 10,50" fill="#2F5BEA" />
      <polyline points="10,50 50,70 90,50" fill="none" stroke="#5B82FF" strokeWidth="1.6" strokeLinejoin="round" />
      <ellipse cx="36" cy="44" rx="6" ry="2.2" fill="#1E3FAE" />
      <ellipse cx="64" cy="44" rx="6" ry="2.2" fill="#1E3FAE" />
      <rect x="31" y="33" width="10" height="11" rx="5" fill="#FFFFFF" />
      <circle cx="36" cy="27.5" r="4.6" fill="#FFFFFF" />
      <rect x="59" y="33" width="10" height="11" rx="5" fill="#FFFFFF" />
      <circle cx="64" cy="27.5" r="4.6" fill="#FFFFFF" />
      <ellipse cx="50" cy="54" rx="6.5" ry="2.4" fill="#1E3FAE" />
      <rect x="45" y="43" width="10" height="11" rx="5" fill="#FFB020" />
      <circle cx="50" cy="37.5" r="4.6" fill="#FFB020" />
    </svg>
  );
}

export function GitHubIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
      <path d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.53-1.33-1.28-1.69-1.28-1.69-1.04-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.25.73-1.54-2.56-.29-5.25-1.28-5.25-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.41-2.7 5.38-5.27 5.67.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5Z" />
    </svg>
  );
}

export function XIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
      <path d="M18.24 2.25h3.31l-7.23 8.26 8.5 11.24h-6.66l-5.21-6.82-5.97 6.82H1.67l7.73-8.84L1.25 2.25h6.83l4.71 6.23 5.45-6.23Zm-1.16 17.52h1.83L7.08 4.13H5.12l11.96 15.64Z" />
    </svg>
  );
}

export function TelegramIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="11" fill="currentColor" />
      <path d="M5.5 11.6 16.8 7.2c.53-.19 1 .13.83.92l-1.93 9.07c-.14.64-.53.8-1.07.5l-2.94-2.17-1.42 1.37c-.16.16-.29.29-.6.29l.21-3 5.46-4.93c.24-.21-.05-.33-.37-.12l-6.75 4.25-2.9-.9c-.63-.2-.64-.63.13-.93Z" fill="#fff" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="wordmark">
      Agent<span>Floor</span>
    </span>
  );
}

/** Small chibi portrait drawn with the same renderer as the office. */
export function Avatar({ id, size = 36 }: { id: EmployeeId; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const e = TEAM_BY_ID[id];
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = size * dpr;
    cv.height = size * dpr;
    const ctx = cv.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = shade(e.shirt, 0.38);
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
    ctx.clip();
    const k = size / 40;
    ctx.scale(k, k);
    drawCharacter(ctx, 20, 20 + 33 + 6, e, { facing: "+x", sitting: false, walkPhase: 0, working: false, t: 0, jump: 0 });
    ctx.restore();
  }, [id, size]);
  return <canvas ref={ref} className="avatar" style={{ width: size, height: size }} aria-hidden="true" />;
}

export function StatusDot({ tone }: { tone: string }) {
  return <span className={`dot dot-${tone}`} aria-hidden="true" />;
}
