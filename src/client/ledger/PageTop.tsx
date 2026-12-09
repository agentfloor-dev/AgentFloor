// The top bar of the public pages (jobs board, leaderboard): the brand, links between them, the office.
import { useEffect, useRef } from "react";
import { isHolidaySeason } from "../../shared/holiday";

export function PageTop() {
  const here = location.pathname;
  const nav = useRef<HTMLElement>(null);
  // on a phone the links swipe sideways: bring the page you are on into view
  useEffect(() => {
    const on = nav.current?.querySelector<HTMLElement>("a.on");
    if (on && nav.current && nav.current.scrollWidth > nav.current.clientWidth) nav.current.scrollLeft = on.offsetLeft - nav.current.offsetLeft - 16;
  }, []);
  const link = (href: string, label: string) => (
    <a href={href} className={here === href || here.startsWith(`${href}/`) ? "on" : ""} aria-current={here === href ? "page" : undefined}>
      {label}
    </a>
  );
  return (
    <header className="ledger-top">
      <a className="ledger-brand" href="/">
        <img src="/favicon.svg" width="26" height="26" alt="" />
        <b>
          Agent<span>Floor</span>
        </b>
      </a>
      <nav ref={nav} className="page-nav" aria-label="Community">
        {link("/jobs", "Jobs")}
        {link("/leaderboard", "Leaderboard")}
        {link("/weekly", "Weekly")}
        <a href="/work">Case studies</a>
        {link("/standup", "Standup")}
        {link("/battle", "Team Battle")}
        {link("/contest", "Contest")}
        {isHolidaySeason() && link("/santa", "Secret Santa")}
        {isHolidaySeason() && link("/wrapped", "2026 Wrapped")}
        <a className="btn primary small" href="/office">
          Open the office
        </a>
      </nav>
    </header>
  );
}
