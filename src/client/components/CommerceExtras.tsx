import { firstTable } from "../../shared/launch";
import { TEAM_BY_ID } from "../../shared/team";
import { tablesToXlsx } from "../docs/workbook";
import { slugify } from "../markdown";
import { downloadBlob } from "../meeting/docx";
import { services } from "../services";
import { useStore, type Result, type ResultExtra } from "../store";
import { LaunchItButton } from "./LaunchItButton";

type Commerce = Extract<ResultExtra, { kind: "commerce" }>;

/** Each level-3 block of a section (a listing, a reply) as a row: heading and text. */
function blocks(md: string): string[][] {
  return md
    .split(/^###\s+/m)
    .slice(1)
    .map((b) => {
      const [head, ...rest] = b.split("\n");
      return [head.replace(/[*_`]/g, "").trim(), rest.join("\n").replace(/\*\*/g, "").trim()];
    })
    .filter(([h, t]) => h && t);
}

/** A store kit: jump to a section, the listings and replies as a spreadsheet, and what to do next. */
export function CommerceExtras({ r, kit }: { r: Result; kit: Commerce }) {
  const running = useStore((s) => s.running);
  const quota = useStore((s) => s.quota);
  const siteLeft = quota?.owner ? 1 : quota ? Math.max(0, (quota.limits.site ?? 1) - (quota.used.site ?? 0)) : 1;
  const listing = kit.sections.find((s) => s.role === "listing");
  const support = kit.sections.find((s) => s.role === "support");
  const pricing = kit.sections.find((s) => s.role === "pricing");
  const stock = kit.sections.find((s) => s.role === "stock");
  const sheets = [
    listing && blocks(listing.markdown).length ? { title: "Listings", columns: ["Product", "Listing"], rows: blocks(listing.markdown) } : null,
    pricing && firstTable(pricing.markdown) ? { title: "Prices", ...firstTable(pricing.markdown)! } : null,
    stock && firstTable(stock.markdown) ? { title: "Stock", ...firstTable(stock.markdown)! } : null,
    support && blocks(support.markdown).length ? { title: "Replies", columns: ["Situation", "Reply"], rows: blocks(support.markdown) } : null,
  ].filter((s): s is { title: string; columns: string[]; rows: string[][] } => !!s);
  const brief = `<shop>\n${r.markdown.slice(0, 6000)}\n</shop>`;
  return (
    <div className="doc-extras launch-extras">
      <div className="launch-chips">
        {kit.sections.map((s) => (
          <button
            key={s.role}
            type="button"
            className="btn small ghost"
            onClick={() => {
              const first = /^##\s+(.+)$/m.exec(s.markdown)?.[1]?.trim() ?? s.title;
              const h = [...document.querySelectorAll("article.markdown h2")].find((x) => (x.textContent || "").trim() === first.replace(/[*_`]/g, ""));
              h?.scrollIntoView({ behavior: "smooth", block: "start" });
            }}
            title={`By ${TEAM_BY_ID[s.who].name}`}
          >
            {s.title}
          </button>
        ))}
      </div>
      <div className="result-actions">
        {sheets.length > 0 && (
          <button type="button" className="btn small" onClick={async () => downloadBlob(await tablesToXlsx(sheets), `${slugify(r.title) || "store-kit"}.xlsx`)}>
            Listings, prices, stock and replies (.xlsx)
          </button>
        )}
        <button
          type="button"
          className="btn small"
          disabled={running || siteLeft <= 0}
          title={siteLeft > 0 ? "Ravi builds a website for the shop from this kit" : "Today's websites are used"}
          onClick={() => void services.docs?.site(`A website for this shop: ${kit.shop}. Use the products, prices and FAQ from the store kit.`.slice(0, 1500), brief)}
        >
          🌐 Build the shop's website (Ravi)
        </button>
      </div>
      <LaunchItButton r={r} what={kit.shop} context={brief} />
      <p className="muted small">Use PDF or Word above to download the whole kit. AI-generated: check prices, policies and any claims before you publish. Rules for returns and product claims differ by country and marketplace.</p>
    </div>
  );
}
