// The top bar of the public pages (jobs board, leaderboard): the brand, links between them, the office.
import { isHolidaySeason } from "../../shared/holiday";

export function PageTop() {
  const here = location.pathname;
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
      <nav className="page-nav" aria-label="Community">
        {link("/jobs", "Jobs")}
        {link("/leaderboard", "Leaderboard")}
        {link("/weekly", "Weekly")}
        <a href="/work">Case studies</a>
        {link("/contest", "Contest")}
        {isHolidaySeason() && link("/santa", "Secret Santa")}
        <a className="btn primary small" href="/">
          Open the office
        </a>
      </nav>
    </header>
  );
}
