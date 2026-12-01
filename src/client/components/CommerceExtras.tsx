import { useEffect, useMemo, useRef, useState } from "react";
import {
  COMMERCE_LANGUAGES,
  COMMERCE_SECTIONS,
  icsCalendar,
  listingProducts,
  MARKET_FEES,
  marketplaceCsv,
  MARKETS,
  matchName,
  parseReviewsText,
  priceMaths,
  pricesFrom,
  productFacts,
  ratingSpread,
  restockPlan,
  stockFrom,
  toCsv,
  type CommerceLanguage,
  type CommerceRole,
  type MarketId,
  type ProductRow,
  type ReviewItem,
} from "../../shared/commerce";
import { firstTable } from "../../shared/launch";
import { TEAM_BY_ID } from "../../shared/team";
import { api, ApiFailure } from "../api";
import { canvasBlob, drawListingImage, LISTING_IMAGES, LISTING_THEMES, readPhoto, reviewChart, type ListingImageKind, type ListingTheme } from "../commerce/media";
import { readAttachment } from "../docs/attach";
import { tablesToXlsx } from "../docs/workbook";
import { labeledPng } from "../images/pablo";
import { renderMarkdown, slugify } from "../markdown";
import { downloadBlob, markdownToDocx } from "../meeting/docx";
import { services } from "../services";
import { actions, useStore, type Result, type ResultExtra } from "../store";
import { LaunchItButton } from "./LaunchItButton";

type Commerce = Extract<ResultExtra, { kind: "commerce" }>;

const sectionOf = (kit: Commerce, role: CommerceRole) => kit.sections.find((s) => s.role === role);
const errText = (err: unknown) => (err instanceof ApiFailure ? err.message : (err as Error).message || "That didn't work. Please try again.");
const money = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? "–" : n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
const csvBlob = (text: string) => new Blob([text], { type: "text/csv;charset=utf-8" });

/** Product photos picked in this visit, per kit (kept out of storage: they're big). */
const photos = new Map<string, ImageBitmap>();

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

/** Price, cost and stock per product: Arjun's table, then the visitor's sheet, then Sven's table. */
function productNumbers(kit: Commerce) {
  const prices = pricesFrom(sectionOf(kit, "pricing")?.markdown ?? "");
  const stock = kit.items?.length ? kit.items : stockFrom(sectionOf(kit, "stock")?.markdown ?? "");
  return (name: string) => {
    const p = matchName(name, prices, (x) => x.name);
    const s = matchName(name, stock, (x) => x.name);
    return { price: p?.price ?? s?.price ?? null, cost: p?.cost ?? s?.cost ?? null, stock: s?.stock ?? null };
  };
}

/** A line Arjun ends his section with ("**Free shipping from:** 40"), or "". */
function arjunLine(kit: Commerce, label: RegExp): string {
  // the last one: Arjun ends his section with these lines
  const md = sectionOf(kit, "pricing")?.markdown ?? "";
  let found = "";
  for (const l of md.split("\n")) {
    const m = /^\s*(?:[-*]\s+)?\*\*([^*]+?):?\*\*:?\s*(.+)$/.exec(l);
    if (m && label.test(m[1].trim())) found = m[2].replace(/\*\*/g, "").trim();
  }
  return found;
}

/** A store kit: the desk's new tools (files, pictures, calculator, replies, restock, reviews, languages), then changes. */
export function CommerceExtras({ r, kit }: { r: Result; kit: Commerce }) {
  const running = useStore((s) => s.running);
  const quota = useStore((s) => s.quota);
  const base = slugify(r.title).replace(/-+$/, "") || "store-kit";
  const siteLeft = quota?.owner ? 1 : quota ? Math.max(0, (quota.limits.site ?? 1) - (quota.used.site ?? 0)) : 1;
  const listing = sectionOf(kit, "listing");
  const support = sectionOf(kit, "support");
  const pricing = sectionOf(kit, "pricing");
  const stock = sectionOf(kit, "stock");
  const sheets = [
    listing && blocks(listing.markdown).length ? { title: "Listings", columns: ["Product", "Listing"], rows: blocks(listing.markdown) } : null,
    pricing && firstTable(pricing.markdown) ? { title: "Prices", ...firstTable(pricing.markdown)! } : null,
    stock && firstTable(stock.markdown) ? { title: "Stock", ...firstTable(stock.markdown)! } : null,
    support && blocks(support.markdown).length ? { title: "Replies", columns: ["Situation", "Reply"], rows: blocks(support.markdown) } : null,
  ].filter((s): s is { title: string; columns: string[]; rows: string[][] } => !!s);
  const brief = `<shop>\n${r.markdown.slice(0, 6000)}\n</shop>`;
  return (
    <div className="doc-extras launch-extras commerce-extras">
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
      <div className="studio-media">
        <MarketFiles kit={kit} />
        <ListingImages r={r} kit={kit} base={base} />
        <PriceCalc kit={kit} />
        <BuyerReply kit={kit} base={base} />
        <Restock r={r} kit={kit} base={base} />
        <ReviewDashboard r={r} kit={kit} base={base} />
        <Languages r={r} kit={kit} base={base} />
      </div>
      <div className="result-actions">
        {sheets.length > 0 && (
          <button type="button" className="btn small" onClick={async () => downloadBlob(await tablesToXlsx(sheets), `${base}.xlsx`)}>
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
      <ChangesAndWeek r={r} kit={kit} />
      <LaunchItButton r={r} what={kit.shop} context={brief} />
      <p className="muted small">Use PDF or Word above to download the whole kit. AI-generated: check prices, policies and any claims before you publish. Rules for returns and product claims differ by country and marketplace.</p>
    </div>
  );
}

// ---- Margot's marketplace files ---------------------------------------------------------------------
function MarketFiles({ kit }: { kit: Commerce }) {
  const listing = sectionOf(kit, "listing");
  const [lang, setLang] = useState<"" | CommerceLanguage>("");
  const [vendor, setVendor] = useState("");
  const [currency, setCurrency] = useState("USD");
  const source = lang ? kit.translations?.find((t) => t.language === lang)?.markdown : listing?.markdown;
  const products = useMemo(() => (source ? listingProducts(source) : []), [source]);
  const english = useMemo(() => (listing ? listingProducts(listing.markdown) : []), [listing]);
  if (!listing || !english.length) return null;
  const numbers = productNumbers(kit);
  // a translated product keeps the numbers of the product in the same place in Margot's list
  const rows = products.map((p, i) => ({ product: p, ...numbers(english[i]?.name ?? p.name) }));
  const priced = rows.filter((x) => x.price != null).length;
  const todo = rows.filter((x) => /\[[^\]]*\]/.test(`${x.product.title} ${x.product.description} ${x.product.bullets.join(" ")}`)).length;
  const download = (m: MarketId) => {
    const meta = MARKETS.find((x) => x.id === m)!;
    downloadBlob(csvBlob(marketplaceCsv(m, rows, { vendor, currency })), lang ? meta.file.replace(".csv", `-${slugify(lang)}.csv`) : meta.file);
    actions.log(`Margot made the ${meta.label} file: ${rows.length} product${rows.length === 1 ? "" : "s"}.`, "margot");
  };
  return (
    <section className="studio-card">
      <header>
        <b>Marketplace files</b>
        <span className="muted small">
          Margot's {rows.length} listing{rows.length === 1 ? "" : "s"} in each marketplace's import columns{priced < rows.length ? `; ${rows.length - priced} without a price from Arjun's table (fill them in)` : ", with Arjun's prices"}
        </span>
      </header>
      {todo > 0 && <p className="studio-warn small">{todo} listing{todo === 1 ? " still has" : "s still have"} [placeholders] (a size, a material): fill them in, in the file or with Change below, before you import.</p>}
      <div className="result-actions commerce-row">
        <label className="small">
          Brand <input value={vendor} maxLength={80} onChange={(e) => setVendor(e.target.value)} placeholder="Your brand" />
        </label>
        <label className="small">
          Currency <input className="short" value={currency} maxLength={3} onChange={(e) => setCurrency(e.target.value.toUpperCase().replace(/[^A-Z]/g, ""))} />
        </label>
        {!!kit.translations?.length && (
          <label className="small">
            Language{" "}
            <select value={lang} onChange={(e) => setLang(e.target.value as CommerceLanguage | "")}>
              <option value="">As written</option>
              {kit.translations.map((t) => (
                <option key={t.language} value={t.language}>
                  {t.language}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className="market-grid">
        {MARKETS.map((m) => (
          <div key={m.id} className="market">
            <button type="button" className="btn small" disabled={!rows.length} onClick={() => download(m.id)}>
              {m.label} (.csv)
            </button>
            <span className="muted small">{m.note}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

// ---- Margot's listing images (drawn from the visitor's photo) and Pablo's lifestyle shot --------------------
function ListingImages({ r, kit, base }: { r: Result; kit: Commerce; base: string }) {
  const listing = sectionOf(kit, "listing");
  const products = useMemo(() => (listing ? listingProducts(listing.markdown) : []), [listing]);
  const running = useStore((s) => s.running || !!s.meeting);
  const [pick, setPick] = useState(0);
  const [theme, setTheme] = useState<ListingTheme>("mint");
  const [heading, setHeading] = useState("Why you'll love it");
  // "Brew Set (Dripper + Mug) at 52" → "Brew Set"; "50 (assumes …)" → "50"; nothing that's still a [placeholder]
  const short = (x: string) => (/\[[^\]]*\]/.test(x.split(/\s*[(;]/)[0]) ? "" : x.split(/\s*[(;]/)[0].split(/\s+at\s+/i)[0].replace(/[.,]$/, "").trim());
  const bundle = short(arjunLine(kit, /^best bundle$/i));
  const ship = short(arjunLine(kit, /^free shipping( from)?$/i));
  const [headline, setHeadline] = useState(bundle && bundle.length <= 40 ? bundle : "Now in the shop");
  const [sub, setSub] = useState(ship && ship.length <= 20 ? `Free shipping from ${ship}` : "");
  const [photo, setPhoto] = useState<ImageBitmap | null>(() => photos.get(r.id) ?? null);
  const [shots, setShots] = useState<{ kind: ListingImageKind; url: string; blob: Blob }[]>([]);
  const [busy, setBusy] = useState(false);
  const [painting, setPainting] = useState(false);
  const [err, setErr] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => () => shots.forEach((s) => URL.revokeObjectURL(s.url)), [shots]);
  const product = products[pick] ?? products[0];
  // redraw when anything changes (a short wait so typing stays smooth)
  useEffect(() => {
    if (!photo || !product) return;
    let live = true;
    const t = window.setTimeout(async () => {
      setBusy(true);
      try {
        const made = [];
        for (const { kind } of LISTING_IMAGES) {
          const cv = await drawListingImage(kind, { photo, product, theme, heading, promo: { headline, sub } });
          const blob = await canvasBlob(cv, "image/jpeg", 0.92);
          made.push({ kind, url: URL.createObjectURL(blob), blob });
        }
        if (live) setShots(made);
        else made.forEach((m) => URL.revokeObjectURL(m.url));
      } catch (e) {
        if (live) setErr(errText(e));
      } finally {
        if (live) setBusy(false);
      }
    }, 350);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [photo, product, theme, heading, headline, sub]);
  if (!product) return null;
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setErr("");
    try {
      const bmp = await readPhoto(f);
      photos.set(r.id, bmp);
      setPhoto(bmp);
      actions.log(`Margot is making listing images from ${f.name}.`, "margot");
    } catch (e) {
      setErr(errText(e));
    }
  };
  const name = (kind: ListingImageKind) => `${base}-${slugify(product.name) || "product"}-${LISTING_IMAGES.findIndex((x) => x.kind === kind) + 1}-${kind}.jpg`;
  const paint = async () => {
    if (!services.docs) return;
    setPainting(true);
    setErr("");
    const problem = await services.docs.commerceLifestyle(r.id, product.name).catch((e) => errText(e));
    if (problem) setErr(problem);
    setPainting(false);
  };
  return (
    <section className="studio-card">
      <header>
        <b>Listing images</b>
        <span className="muted small">Four 2000 × 2000 images from your product photo, with Margot's words on them. Made in your browser: the photo isn't uploaded.</span>
      </header>
      <div className="result-actions commerce-row">
        {products.length > 1 && (
          <select value={pick} onChange={(e) => setPick(Number(e.target.value))} aria-label="Product">
            {products.map((p, i) => (
              <option key={i} value={i}>
                {p.name}
              </option>
            ))}
          </select>
        )}
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => void onFile(e.target.files?.[0])} />
        <button type="button" className={`btn small ${photo ? "" : "primary"}`} onClick={() => input.current?.click()}>
          {photo ? "Use another photo" : "Add a product photo"}
        </button>
        <select value={theme} onChange={(e) => setTheme(e.target.value as ListingTheme)} aria-label="Colours">
          {Object.entries(LISTING_THEMES).map(([k, t]) => (
            <option key={k} value={k}>
              {t.label}
            </option>
          ))}
        </select>
      </div>
      {photo && (
        <>
          <div className="result-actions commerce-row">
            <label className="small">
              Feature heading <input value={heading} maxLength={40} onChange={(e) => setHeading(e.target.value)} />
            </label>
            <label className="small">
              Promo <input value={headline} maxLength={40} onChange={(e) => setHeadline(e.target.value)} />
            </label>
            <label className="small">
              Under it <input value={sub} maxLength={50} onChange={(e) => setSub(e.target.value)} placeholder="e.g. Free shipping from $40" />
            </label>
          </div>
          <div className={`listing-shots${busy ? " busy" : ""}`}>
            {shots.map((s) => {
              const meta = LISTING_IMAGES.find((x) => x.kind === s.kind)!;
              return (
                <figure key={s.kind}>
                  <img src={s.url} alt={`${meta.label} for ${product.name}`} />
                  <figcaption>
                    <button type="button" className="btn small ghost" onClick={() => downloadBlob(s.blob, name(s.kind))}>
                      {meta.label}
                    </button>
                    <span className="muted small">{meta.note}</span>
                  </figcaption>
                </figure>
              );
            })}
          </div>
          {shots.length > 0 && (
            <div className="result-actions">
              <button type="button" className="btn small" onClick={() => shots.forEach((s, i) => window.setTimeout(() => downloadBlob(s.blob, name(s.kind)), i * 400))}>
                All four (.jpg)
              </button>
              <span className="muted small">Works best with a photo on a plain, light background.</span>
            </div>
          )}
        </>
      )}
      <div className="result-actions">
        {kit.lifestyle ? (
          <figure className="lifestyle">
            <img src={kit.lifestyle.dataUrl} alt={`A lifestyle shot painted by Pablo for ${product.name}`} />
            <figcaption className="muted small">
              An idea shot by Pablo, from Margot's listing: a product like yours, not your exact one. Use it as a mood reference, or as a picture where that's allowed.{" "}
              <button type="button" className="btn small ghost" onClick={async () => downloadBlob(await labeledPng(kit.lifestyle!), `${base}-lifestyle.png`)}>
                Download (.png)
              </button>
            </figcaption>
          </figure>
        ) : (
          <>
            <button type="button" className="btn small" disabled={painting || running} onClick={paint}>
              {painting ? "Pablo is painting…" : "Pablo paints a lifestyle shot"}
            </button>
            <span className="muted small">An idea shot of the product in use. Uses one of today's images.</span>
          </>
        )}
      </div>
      {err && <p className="studio-err small">{err}</p>}
    </section>
  );
}

// ---- Arjun's price and promo calculator ------------------------------------------------------------------
function PriceCalc({ kit }: { kit: Commerce }) {
  const list = useMemo(() => {
    const fromTable = pricesFrom(sectionOf(kit, "pricing")?.markdown ?? "");
    return fromTable.length ? fromTable : (kit.items ?? []).map((x) => ({ name: x.name, price: x.price, cost: x.cost }));
  }, [kit]);
  const [pick, setPick] = useState(0);
  const [market, setMarket] = useState<string>("own");
  const first = list[0];
  const [v, setV] = useState(() => ({ price: first?.price ?? 25, cost: first?.cost ?? 10, feePct: 2.9, feeFixed: 0.3, shipping: 0, discountPct: 15, fixedSpend: 0, targetMargin: 40 }));
  const out = priceMaths(v);
  const num = (k: keyof typeof v, label: string, step = 0.01, suffix = "") => (
    <label className="small calc-field">
      <span>{label}</span>
      <input type="number" step={step} min={0} value={Number.isFinite(v[k]) ? v[k] : 0} onChange={(e) => setV({ ...v, [k]: Math.max(0, Number(e.target.value) || 0) })} />
      {suffix && <em>{suffix}</em>}
    </label>
  );
  return (
    <section className="studio-card">
      <header>
        <b>Price and promo calculator</b>
        <span className="muted small">Arjun's maths, worked out by code as you type. Fees are typical US rates: check your own plan.</span>
      </header>
      <div className="result-actions commerce-row">
        {list.length > 0 && (
          <select
            value={pick}
            aria-label="Product"
            onChange={(e) => {
              const i = Number(e.target.value);
              setPick(i);
              setV({ ...v, price: list[i]?.price ?? v.price, cost: list[i]?.cost ?? v.cost });
            }}
          >
            {list.map((p, i) => (
              <option key={i} value={i}>
                {p.name}
              </option>
            ))}
          </select>
        )}
        <select
          value={market}
          aria-label="Where you sell"
          onChange={(e) => {
            setMarket(e.target.value);
            const f = MARKET_FEES.find((x) => x.id === e.target.value);
            if (f && f.id !== "custom") setV({ ...v, feePct: f.pct, feeFixed: f.fixed });
          }}
        >
          {MARKET_FEES.map((f) => (
            <option key={f.id} value={f.id}>
              {f.label}
            </option>
          ))}
        </select>
      </div>
      <div className="calc-grid">
        {num("price", "Price")}
        {num("cost", "Cost per unit")}
        {num("feePct", "Fee", 0.1, "%")}
        {num("feeFixed", "Fee per order")}
        {num("shipping", "Shipping you pay")}
        {num("discountPct", "Discount", 1, "%")}
        {num("fixedSpend", "One-off spend (ads)", 1)}
        {num("targetMargin", "Target margin", 1, "%")}
      </div>
      <div className="calc-out">
        <div>
          <span>Full price</span>
          <b>{money(out.profitFull)}</b>
          <em>profit · {pct(out.marginFull)} margin</em>
        </div>
        <div className={out.profit < 0 ? "bad" : ""}>
          <span>With {v.discountPct}% off ({money(out.salePrice)})</span>
          <b>{money(out.profit)}</b>
          <em>profit · {pct(out.margin)} margin · fees {money(out.fees)}</em>
        </div>
        <div>
          <span>The discount needs</span>
          <b>{out.salesNeeded ? `${out.salesNeeded.toFixed(1)}×` : "–"}</b>
          <em>{out.salesNeeded ? "the sales to make the same profit" : out.profit <= 0 ? "it loses money on every sale" : "no discount set"}</em>
        </div>
        <div>
          <span>Break-even</span>
          <b>{out.breakEven ?? "–"}</b>
          <em>{out.breakEven ? "units to win back the one-off spend" : "set a one-off spend"}</em>
        </div>
        <div>
          <span>Price for {v.targetMargin}% margin</span>
          <b>{money(out.priceForTarget)}</b>
          <em>after fees and shipping</em>
        </div>
      </div>
    </section>
  );
}

// ---- Elif answers a buyer ---------------------------------------------------------------------------------
function BuyerReply({ kit, base }: { kit: Commerce; base: string }) {
  const support = sectionOf(kit, "support");
  const visitorId = useStore((s) => s.visitorId);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<{ reply: string; check: string[] } | null>(null);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  if (!support) return null;
  const replies = blocks(support.markdown);
  const ask = async () => {
    setBusy(true);
    setErr("");
    setOut(null);
    try {
      const listing = sectionOf(kit, "listing")?.markdown ?? "";
      const res = await api.commerceReply({ visitorId, message: msg.trim(), shop: kit.shop.slice(0, 200), policies: `${support.markdown}\n\n${listing}`.slice(0, 14_000) });
      if (res.quota) actions.setQuota(res.quota);
      actions.noteMode(res.mode);
      setOut({ reply: res.reply, check: res.check });
      actions.log("Elif wrote a reply to a buyer.", "elif");
    } catch (e) {
      if (e instanceof ApiFailure) actions.setQuota(e.quota);
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="studio-card">
      <header>
        <b>Answer a buyer</b>
        <span className="muted small">Paste what a buyer wrote; Elif replies in their language, following the kit's policies. Uses one of today's chats.</span>
      </header>
      <textarea className="commerce-text" rows={3} maxLength={3000} value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="e.g. Hi, my mug arrived with a chip on the handle. Can I get a new one?" aria-label="The buyer's message" />
      <div className="result-actions">
        <button type="button" className="btn primary small" disabled={busy || msg.trim().length < 3} onClick={ask}>
          {busy ? "Elif is writing…" : "Write the reply"}
        </button>
        {replies.length > 0 && (
          <button
            type="button"
            className="btn small"
            title="Every reply in Elif's section, for your help desk's saved replies"
            onClick={() => downloadBlob(csvBlob(toCsv([["Title", "Reply"], ...replies], true)), `${base}-saved-replies.csv`)}
          >
            Saved replies (.csv)
          </button>
        )}
      </div>
      {out && (
        <div className="buyer-reply">
          <p>{out.reply}</p>
          {out.check.length > 0 && (
            <ul className="muted small">
              {out.check.map((c, i) => (
                <li key={i}>Check: {c}</li>
              ))}
            </ul>
          )}
          <button
            type="button"
            className="btn small ghost"
            onClick={async () => {
              await navigator.clipboard.writeText(out.reply).catch(() => {});
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1500);
            }}
          >
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      )}
      {err && <p className="studio-err small">{err}</p>}
    </section>
  );
}

// ---- Sven's restock plan, reminders and purchase order -----------------------------------------------------------
function Restock({ r, kit, base }: { r: Result; kit: Commerce; base: string }) {
  const start = useMemo<ProductRow[]>(() => (kit.items?.length ? kit.items : stockFrom(sectionOf(kit, "stock")?.markdown ?? "")).slice(0, 40), [kit]);
  const [rows, setRows] = useState(start);
  const [set, setSet] = useState({ leadDays: 14, safetyDays: 7, coverDays: 60 });
  const [supplier, setSupplier] = useState("");
  useEffect(() => setRows(start), [start]);
  if (!rows.length) return null;
  const plan = restockPlan(rows, set);
  const due = plan.filter((l) => l.status === "now" || l.status === "soon");
  const costOf = (name: string) => matchName(name, pricesFrom(sectionOf(kit, "pricing")?.markdown ?? ""), (x) => x.name)?.cost ?? matchName(name, rows, (x) => x.name)?.cost ?? null;
  const edit = (i: number, k: "stock" | "sold", val: string) => setRows(rows.map((x, j) => (j === i ? { ...x, [k]: val === "" ? null : Math.max(0, Number(val) || 0) } : x)));
  const today = new Date().toISOString().slice(0, 10);
  const poNo = `PO-${today.replace(/-/g, "")}`;
  const poLines = (due.length ? due : plan.filter((l) => l.qty)).filter((l) => l.qty);
  const po = () => {
    const lines = poLines.map((l) => {
      const c = costOf(l.name);
      return [l.name, l.qty ?? 0, c, c != null && l.qty ? Math.round(c * l.qty * 100) / 100 : null] as const;
    });
    const total = lines.reduce((a, l) => a + (l[3] ?? 0), 0);
    const md = `# Purchase order ${poNo}\n\n| | |\n| --- | --- |\n| From | ${kit.shop} |\n| To | ${supplier || "[supplier]"} |\n| Date | ${today} |\n| Needed by | ${new Date(Date.now() + set.leadDays * 86_400_000).toISOString().slice(0, 10)} |\n\n| Product | Quantity | Unit cost | Line total |\n| --- | --- | --- | --- |\n${lines.map((l) => `| ${l[0]} | ${l[1]} | ${l[2] == null ? "[unit cost]" : money(l[2])} | ${l[3] == null ? "" : money(l[3])} |`).join("\n")}\n\n**Total:** ${total ? money(total) : "[total]"}\n\nPlease confirm the quantities, price and delivery date. Delivery address: [address]. Payment terms: [terms].\n\n*Quantities from Sven's restock plan (Commerce Desk): ${set.coverDays} days of sales at the current pace. Check them before you send.*`;
    return { md, lines, total };
  };
  return (
    <section className="studio-card">
      <header>
        <b>Restock plan</b>
        <span className="muted small">
          Sven's dates, worked out by code from {kit.items?.length ? "your sheet" : "his stock table"}: order when stock reaches lead time plus safety days of sales. Edit any number.
        </span>
      </header>
      <div className="calc-grid">
        <label className="small calc-field">
          <span>Supplier lead time</span>
          <input type="number" min={0} max={365} value={set.leadDays} onChange={(e) => setSet({ ...set, leadDays: Math.max(0, Number(e.target.value) || 0) })} />
          <em>days</em>
        </label>
        <label className="small calc-field">
          <span>Safety stock</span>
          <input type="number" min={0} max={365} value={set.safetyDays} onChange={(e) => setSet({ ...set, safetyDays: Math.max(0, Number(e.target.value) || 0) })} />
          <em>days</em>
        </label>
        <label className="small calc-field">
          <span>Each order covers</span>
          <input type="number" min={1} max={365} value={set.coverDays} onChange={(e) => setSet({ ...set, coverDays: Math.max(1, Number(e.target.value) || 1) })} />
          <em>days</em>
        </label>
      </div>
      <div className="restock-table">
        <table>
          <thead>
            <tr>
              <th>Product</th>
              <th>Stock</th>
              <th>Sold / month</th>
              <th>Lasts</th>
              <th>Order by</th>
              <th>Order</th>
            </tr>
          </thead>
          <tbody>
            {plan.map((l) => {
              const i = rows.findIndex((x) => x.name === l.name);
              return (
                <tr key={l.name} className={l.status}>
                  <td>{l.name}</td>
                  <td>
                    <input type="number" min={0} value={rows[i]?.stock ?? ""} onChange={(e) => edit(i, "stock", e.target.value)} aria-label={`Stock of ${l.name}`} />
                  </td>
                  <td>
                    <input type="number" min={0} value={rows[i]?.sold ?? ""} onChange={(e) => edit(i, "sold", e.target.value)} aria-label={`Sold per month of ${l.name}`} />
                  </td>
                  <td>{l.daysLeft == null ? "–" : `${l.daysLeft} d`}</td>
                  <td className="nowrap">{l.orderBy ? (l.status === "now" ? "Now" : new Date(`${l.orderBy}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric" })) : "–"}</td>
                  <td>{l.qty ?? "–"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="result-actions commerce-row">
        <button
          type="button"
          className="btn small"
          disabled={!plan.some((l) => l.orderBy)}
          onClick={() => {
            const ev = plan.filter((l) => l.orderBy).map((l) => ({ date: l.orderBy!, uid: `${r.id.slice(0, 8)}-${slugify(l.name)}`, title: `Reorder ${l.name} (${l.qty} units)`, description: `Sven's restock plan for ${kit.shop}: stock ${l.stock}, about ${l.sold} sold a month, reorder point ${l.reorderPoint}. Lead time ${set.leadDays} days.` }));
            downloadBlob(new Blob([icsCalendar(ev)], { type: "text/calendar;charset=utf-8" }), `${base}-restock-reminders.ics`);
          }}
        >
          Reminders (.ics)
        </button>
        <label className="small">
          Supplier <input value={supplier} maxLength={80} onChange={(e) => setSupplier(e.target.value)} placeholder="Name" />
        </label>
        <button type="button" className="btn small" disabled={!poLines.length} onClick={() => downloadBlob(markdownToDocx(po().md), `${base}-${poNo}.docx`)}>
          Purchase order (.docx)
        </button>
        <button
          type="button"
          className="btn small"
          disabled={!poLines.length}
          onClick={async () => {
            const { lines, total } = po();
            downloadBlob(await tablesToXlsx([{ title: poNo, columns: ["Product", "Quantity", "Unit cost", "Line total"], rows: [...lines.map((l) => [...l]), ["Total", null, null, total || null]] }]), `${base}-${poNo}.xlsx`);
          }}
        >
          (.xlsx)
        </button>
      </div>
      <p className="muted small">
        {due.length ? `${due.length} product${due.length === 1 ? " is" : "s are"} due in the next two weeks; the order lists ${due.length === 1 ? "it" : "them"}.` : "Nothing is due in the next two weeks; the order lists everything."} The calendar file opens in Google Calendar, Apple Calendar and Outlook.
      </p>
    </section>
  );
}

// ---- Beatriz's review dashboard ------------------------------------------------------------------------------------
function ReviewDashboard({ r, kit, base }: { r: Result; kit: Commerce; base: string }) {
  const busy = useStore((s) => s.running || !!s.meeting) || !services.docs;
  const [paste, setPaste] = useState("");
  const [added, setAdded] = useState<ReviewItem[] | null>(null);
  const [all, setAll] = useState(false);
  const [err, setErr] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const reviews = added ?? kit.reviews ?? [];
  const read = added ? null : kit.reviewRead;
  const spread = ratingSpread(reviews.length ? reviews : read?.items ?? []);
  const counts = read ? read.themes.map((t, i) => ({ ...t, n: read.items.filter((x) => x.themes.includes(i)).length })).sort((a, b) => b.n - a.n) : [];
  const withText = reviews.filter((x) => x.text.length > 2).length;
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setErr("");
    try {
      const att = await readAttachment(f);
      if (att.kind !== "sheet") throw new Error("Use a spreadsheet (.xlsx or .csv) with a Review column, and a Rating column if you have one.");
      const list = productFacts(att.sheets[0].rows, att.name).reviewList;
      if (!list.length) throw new Error("No reviews found. Name the columns Review and Rating.");
      setAdded(list);
    } catch (e) {
      setErr(errText(e));
    }
  };
  const max = Math.max(1, ...spread.buckets.map((b) => b.n));
  return (
    <section className="studio-card">
      <header>
        <b>Review dashboard</b>
        <span className="muted small">Ratings counted by code; Beatriz reads the words, finds the themes and answers every review (up to 120, a team task).</span>
      </header>
      {spread.count > 0 && (
        <div className="review-dash">
          <div className="review-avg">
            <b>{spread.avg?.toFixed(1)}</b>
            <span>{"★".repeat(Math.round(spread.avg ?? 0)).padEnd(5, "☆")}</span>
            <em className="muted small">{spread.count} ratings</em>
          </div>
          <div className="review-bars">
            {spread.buckets.map((b) => (
              <div key={b.stars}>
                <span>{b.stars}★</span>
                <i>
                  <em className={`s${b.stars}`} style={{ width: `${(b.n / max) * 100}%` }} />
                </i>
                <span className="muted">{b.n}</span>
              </div>
            ))}
          </div>
          {counts.length > 0 && (
            <div className="review-themes">
              {counts.map((t) => (
                <span key={t.name} className={`tone-${t.tone}`}>
                  {t.name} <b>{t.n}</b>
                </span>
              ))}
            </div>
          )}
        </div>
      )}
      {read && (
        <>
          <ol className="review-list">
            {(all ? read.items : read.items.slice(0, 4)).map((x, i) => (
              <li key={i}>
                <p>
                  {x.stars != null && <b>{x.stars}★ </b>}
                  {x.text}
                </p>
                {x.reply && <p className="reply">{x.reply}</p>}
              </li>
            ))}
          </ol>
          {read.items.length > 4 && (
            <button type="button" className="btn small ghost" onClick={() => setAll(!all)}>
              {all ? "Show fewer" : `Show all ${read.items.length}`}
            </button>
          )}
          <div className="result-actions">
            <button
              type="button"
              className="btn small"
              onClick={() =>
                downloadBlob(csvBlob(toCsv([["Rating", "Review", "Themes", "Reply"], ...read.items.map((x) => [x.stars, x.text, x.themes.map((t) => read.themes[t]?.name).filter(Boolean).join("; "), x.reply])], true)), `${base}-review-replies.csv`)
              }
            >
              Reviews and replies (.csv)
            </button>
            <button type="button" className="btn small" onClick={async () => downloadBlob(await canvasBlob(await reviewChart(spread, counts, kit.shop)), `${base}-review-chart.png`)}>
              Chart (.png)
            </button>
          </div>
        </>
      )}
      {!read && withText > 0 && (
        <div className="result-actions">
          <button type="button" className="btn primary small" disabled={busy} onClick={() => void services.docs?.commerceReviews(r.id, reviews)}>
            Beatriz reads {Math.min(withText, 120)} review{withText === 1 ? "" : "s"}
          </button>
          <span className="muted small">A team task: themes, and a reply to each one.</span>
        </div>
      )}
      {(!reviews.length || added || read) && (
        <details className="review-add" open={!reviews.length}>
          <summary className="small">{reviews.length ? "Read other reviews" : "Add your reviews"}</summary>
          <textarea className="commerce-text" rows={4} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={"One review per line; a rating first if you have it:\n5★ Lovely glaze, even nicer than the photos\n2★ Arrived chipped, the box was too thin"} aria-label="Reviews, one per line" />
          <div className="result-actions">
            <button type="button" className="btn small" disabled={!paste.trim()} onClick={() => setAdded(parseReviewsText(paste))}>
              Use these
            </button>
            <input ref={file} type="file" accept=".csv,.xlsx" hidden onChange={(e) => void onFile(e.target.files?.[0])} />
            <button type="button" className="btn small ghost" onClick={() => file.current?.click()}>
              From a sheet (.xlsx, .csv)
            </button>
            {added && <span className="muted small">{added.length} reviews ready.</span>}
          </div>
        </details>
      )}
      {err && <p className="studio-err small">{err}</p>}
    </section>
  );
}

// ---- Margot's listings in other languages ---------------------------------------------------------------------------
function Languages({ r, kit, base }: { r: Result; kit: Commerce; base: string }) {
  const busy = useStore((s) => s.running || !!s.meeting) || !services.docs;
  const [pick, setPick] = useState<CommerceLanguage[]>([]);
  if (!sectionOf(kit, "listing")) return null;
  const toggle = (l: CommerceLanguage) => setPick(pick.includes(l) ? pick.filter((x) => x !== l) : pick.length < 3 ? [...pick, l] : pick);
  return (
    <section className="studio-card">
      <header>
        <b>Listings in other languages</b>
        <span className="muted small">Margot writes them as a local copywriter would, with the search words buyers there type. Up to three languages per team task.</span>
      </header>
      <div className="launch-chips">
        {COMMERCE_LANGUAGES.map((l) => (
          <button key={l} type="button" className={`btn small ${pick.includes(l) ? "" : "ghost"}`} aria-pressed={pick.includes(l)} onClick={() => toggle(l)}>
            {l}
          </button>
        ))}
      </div>
      <div className="result-actions">
        <button
          type="button"
          className="btn primary small"
          disabled={busy || !pick.length}
          onClick={() => {
            void services.docs?.commerceTranslate(r.id, pick);
            setPick([]);
          }}
        >
          {pick.length ? `Write them in ${pick.join(", ")}` : "Pick up to three languages"}
        </button>
      </div>
      {kit.translations?.map((t) => (
        <details key={t.language} className="commerce-translation">
          <summary>
            <b>{t.language}</b>{" "}
            <button type="button" className="btn small ghost" onClick={(e) => { e.preventDefault(); downloadBlob(new Blob([t.markdown], { type: "text/markdown" }), `${base}-listings-${slugify(t.language)}.md`); }}>
              (.md)
            </button>
          </summary>
          <div className="markdown small" dangerouslySetInnerHTML={{ __html: renderMarkdown(t.markdown) }} />
        </details>
      ))}
      {!!kit.translations?.length && <p className="muted small">The marketplace files above can use any of these languages.</p>}
    </section>
  );
}

// ---- change one part, and this week vs last week ----------------------------------------------------------------------------
function ChangesAndWeek({ r, kit }: { r: Result; kit: Commerce }) {
  const busy = useStore((s) => s.running || !!s.meeting) || !services.docs;
  const [role, setRole] = useState<CommerceRole>("pricing");
  const [change, setChange] = useState("");
  const [before, setBefore] = useState<{ name: string; rows: ProductRow[] } | null>(null);
  const [now, setNow] = useState<{ name: string; rows: ProductRow[] } | null>(null);
  const [err, setErr] = useState("");
  const fb = useRef<HTMLInputElement>(null);
  const fn = useRef<HTMLInputElement>(null);
  const last = before ?? (kit.items?.length ? { name: "the sheet in this kit", rows: kit.items } : null);
  const load = async (f: File | undefined, set: (v: { name: string; rows: ProductRow[] }) => void) => {
    if (!f) return;
    setErr("");
    try {
      const att = await readAttachment(f);
      if (att.kind !== "sheet") throw new Error("Use a product spreadsheet (.xlsx or .csv).");
      const items = productFacts(att.sheets[0].rows, att.name).items;
      if (!items.length) throw new Error("No products found. Name the columns, e.g. Product, Price, Stock, Sold.");
      set({ name: att.name, rows: items });
    } catch (e) {
      setErr(errText(e));
    }
  };
  const followers: Record<CommerceRole, string> = { plan: "Margot, Arjun, Elif and Sven follow", listing: "Elif's replies follow", pricing: "Owen's plan and Elif's replies follow", support: "", stock: "Elif's replies follow", reviews: "" };
  return (
    <section className="studio-card">
      <header>
        <b>Changes</b>
        <span className="muted small">Each one is a team task. A change makes a new version of the kit, and the parts that depend on it follow.</span>
      </header>
      <form
        className="result-actions change-part"
        onSubmit={(e) => {
          e.preventDefault();
          if (!change.trim()) return;
          void services.docs?.commerceChange(r.id, role, change.trim().slice(0, 800));
          setChange("");
        }}
      >
        <select value={role} onChange={(e) => setRole(e.target.value as CommerceRole)} aria-label="Part to change">
          {COMMERCE_SECTIONS.filter((s) => kit.sections.some((k) => k.role === s.role)).map((s) => (
            <option key={s.role} value={s.role}>
              {s.title} ({TEAM_BY_ID[s.who].name})
            </option>
          ))}
        </select>
        <input value={change} maxLength={800} onChange={(e) => setChange(e.target.value)} placeholder={role === "pricing" ? "e.g. The mugs go up to 28, the set of two to 50" : "What should change?"} aria-label="What to change" />
        <button type="submit" className="btn small" disabled={busy || !change.trim()}>
          Change
        </button>
      </form>
      {followers[role] && <p className="muted small">{followers[role]}.</p>}
      <div className="week-vs">
        <b className="small">This week vs last week</b>
        <span className="muted small">Owen compares two product sheets (Product, Price, Stock, Sold): the figures by code, then three things to do.</span>
        <div className="result-actions commerce-row">
          <input ref={fb} type="file" accept=".csv,.xlsx" hidden onChange={(e) => void load(e.target.files?.[0], setBefore)} />
          <input ref={fn} type="file" accept=".csv,.xlsx" hidden onChange={(e) => void load(e.target.files?.[0], setNow)} />
          <button type="button" className="btn small ghost" onClick={() => fb.current?.click()}>
            Last week: {last ? last.name : "add a sheet"}
          </button>
          <button type="button" className={`btn small ${now ? "ghost" : ""}`} onClick={() => fn.current?.click()}>
            This week: {now ? now.name : "add a sheet"}
          </button>
          <button
            type="button"
            className="btn primary small"
            disabled={busy || !last || !now}
            onClick={() => {
              if (last && now) void services.docs?.commerceCompare(r.id, last, now);
              setBefore(null);
              setNow(null);
            }}
          >
            Compare
          </button>
        </div>
      </div>
      {err && <p className="studio-err small">{err}</p>}
    </section>
  );
}
