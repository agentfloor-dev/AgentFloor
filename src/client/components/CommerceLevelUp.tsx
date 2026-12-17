// Commerce Desk level 2: from a store kit to a store that sells. Real pre-orders on a published page (our
// panel asks for a clear yes; the buyer pays on the shop's own checkout, never here), a 15-second product
// ad recorded in the browser, the Google Merchant Center and Meta catalog feed checked by code, Elif's
// email flow, and the 90-day forecast worked out by code with Owen's read, as a PDF.
import { useEffect, useMemo, useRef, useState } from "react";
import { handleOf, listingProducts, matchName, pricesFrom, stockFrom, type ProductRow } from "../../shared/commerce";
import type { WaitlistRes } from "../../shared/launchday";
import { SendPreorders } from "./Handoffs";
import { SendOrders } from "./FloorsUpPass";
import {
  checkFeedItem,
  checkFlowEmail,
  FEED_LIMITS,
  FLOW,
  FLOW_LIMITS,
  forecast90,
  FORECAST_DEFAULTS,
  forecastMarkdown,
  googleFeedXml,
  metaFeedCsv,
  PAY_SERVICES,
  payLinkOk,
  PREORDER,
  preorderCsv,
  preorderTotals,
  shortShop,
  waitText,
  type Availability,
  type FeedItem,
  type FlowKey,
  type ForecastSettings,
  type PreorderConfig,
} from "../../shared/storefront";
import { api, ApiFailure } from "../api";
import { AD_SIZES, adPainter, AD_SECONDS, makeAd, shortBenefit, stopCommerceJob, useCommerceMedia, type AdSize } from "../commerce/ad";
import { flowEmailHtml, flowEmailText, flowZip, forecastChart, forecastPdf, moneyText } from "../commerce/level2";
import { LISTING_THEMES, photos, readPhoto, type ListingTheme } from "../commerce/media";
import { canRecordVideo, loadImage } from "../creative/media";
import { renderMarkdown, slugify } from "../markdown";
import { downloadBlob } from "../meeting/docx";
import { services } from "../services";
import { actions, useStore, type Result, type ResultExtra } from "../store";

type Commerce = Extract<ResultExtra, { kind: "commerce" }>;
type Role = Commerce["sections"][number]["role"];
const sectionOf = (kit: Commerce, role: Role) => kit.sections.find((s) => s.role === role)?.markdown ?? "";
const errText = (e: unknown) => (e instanceof ApiFailure ? e.message : (e as Error)?.message || "That didn't work. Please try again.");
const textBlob = (t: string, type = "text/plain") => new Blob([t], { type: `${type};charset=utf-8` });
const filled = (s: string) => !!s.trim() && !/\[[^\]]*\]/.test(s);
const save = (id: string, patch: Partial<Commerce>) => {
  const cur = useStore.getState().results.find((x) => x.id === id);
  if (cur?.extra?.kind === "commerce") actions.updateExtra(id, { ...cur.extra, ...patch });
};
const copy = async (t: string, what = "Copied.") => {
  try {
    await navigator.clipboard.writeText(t);
    actions.toast(what);
  } catch {
    actions.toast("Couldn't copy here: select the text and copy it.");
  }
};

/** Price, cost, stock and monthly sales per product: the visitor's sheet, else Sven's table, priced from Arjun's. */
function productRows(kit: Commerce): ProductRow[] {
  const prices = pricesFrom(sectionOf(kit, "pricing"));
  const base = kit.items?.length ? kit.items : stockFrom(sectionOf(kit, "stock"));
  return base.map((p) => {
    const m = matchName(p.name, prices, (x) => x.name);
    return { ...p, price: p.price ?? m?.price ?? null, cost: p.cost ?? m?.cost ?? null };
  });
}

/** A line Arjun ends his section with ("**Free shipping from:** 40"), or "". */
function arjunLine(kit: Commerce, label: RegExp): string {
  let found = "";
  for (const l of sectionOf(kit, "pricing").split("\n")) {
    const m = /^\s*(?:[-*]\s+)?\*\*([^*]+?):?\*\*:?\s*(.+)$/.exec(l);
    if (m && label.test(m[1].trim())) found = m[2].replace(/\*\*/g, "").trim();
  }
  return filled(found) ? found : "";
}

function usePublishedSites() {
  const results = useStore((s) => s.results);
  return useMemo(
    () =>
      results
        .filter((x): x is Result & { extra: Extract<ResultExtra, { kind: "site" }> } => x.extra?.kind === "site" && !!x.extra.published && x.extra.published.expiresAt * 1000 > Date.now())
        .sort((a, b) => b.createdAt - a.createdAt),
    [results],
  );
}

function Count({ len, max }: { len: number; max: number }) {
  return <span className={`al2-count ${len <= max ? "ok" : "bad"}`}>{len}/{max}</span>;
}

export function CommerceLevelUp({ r, kit, base: kitBase }: { r: Result; kit: Commerce; base: string }) {
  // files named after the shop ("tidewell-google-feed.xml"), not the kit's long title
  const base = slugify(shortShop(kit.shop)).replace(/-+$/, "").slice(0, 40) || kitBase;
  const sites = usePublishedSites();
  const listing = sectionOf(kit, "listing");
  const products = useMemo(() => listingProducts(listing), [listing]);
  const pageUrl = sites.find((s) => s.extra.published!.slug === kit.preorderSlug)?.extra.published?.url ?? "";
  const items = useMemo(() => productRows(kit), [kit]);
  return (
    <>
      <h4 className="ll2-h cl2-h">Level 2 · a store that sells</h4>
      <div className="studio-media al2 ll2">
        <PreorderBox r={r} kit={kit} base={base} sites={sites} products={products} />
        <AdBox r={r} kit={kit} base={base} products={products} url={kit.feed?.shopUrl || pageUrl} />
        <FeedBox r={r} kit={kit} base={base} products={products} />
        <FlowBox r={r} kit={kit} base={base} url={kit.feed?.shopUrl || pageUrl} />
        <ForecastBox r={r} kit={kit} base={base} />
        <SendOrders shop={shortShop(kit.shop)} items={items} />
      </div>
    </>
  );
}

// ---- 1. real pre-orders ------------------------------------------------------------------------------------

interface ItemDraft {
  on: boolean;
  name: string;
  price: string;
  variants: string;
  pay: string;
}

function PreorderBox({ r, kit, base, sites, products }: { r: Result; kit: Commerce; base: string; sites: ReturnType<typeof usePublishedSites>; products: ReturnType<typeof listingProducts> }) {
  const running = useStore((s) => s.running);
  const [slug, setSlug] = useState(kit.preorderSlug ?? sites[0]?.extra.published?.slug ?? "");
  const site = sites.find((s) => s.extra.published!.slug === slug) ?? null;
  const token = site?.extra.published?.token ?? "";
  const [list, setList] = useState<WaitlistRes | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const rows = useMemo(() => productRows(kit), [kit]);
  const fresh = (): ItemDraft[] =>
    (products.length ? products.map((p) => p.name) : rows.map((p) => p.name)).slice(0, PREORDER.items).map((name, i) => {
      const price = matchName(name, rows, (x) => x.name)?.price;
      return { on: i < 3, name: name.slice(0, 80), price: price != null ? String(price) : "", variants: "", pay: "" };
    });
  const [items, setItems] = useState<ItemDraft[]>(fresh);
  const [ships, setShips] = useState("");
  const [currency, setCurrency] = useState("USD");
  useEffect(() => {
    if (!slug && sites[0]) setSlug(sites[0].extra.published!.slug);
  }, [sites, slug]);
  const run = async (fn: () => Promise<WaitlistRes>) => {
    setBusy(true);
    setErr("");
    try {
      const l = await fn();
      setList(l);
      // the page's saved settings win over the fresh draft
      if (l.preorder) {
        const p = l.preorder;
        setItems((cur) => {
          const kept = p.items.map((x) => ({ on: true, name: x.name, price: x.price == null ? "" : String(x.price), variants: x.variants.join(", "), pay: x.pay }));
          return [...kept, ...cur.filter((c) => !p.items.some((x) => x.name === c.name)).map((c) => ({ ...c, on: false }))].slice(0, PREORDER.items);
        });
        setShips(p.ships);
        setCurrency(p.currency);
      }
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    setList(null);
    if (site && token) void run(() => api.waitlistList(site.extra.published!.slug, token));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, token]);
  const config = (): PreorderConfig | string => {
    const on = items.filter((x) => x.on && x.name.trim());
    if (!on.length) return "Pick at least one product.";
    for (const x of on) if (x.pay.trim() && !payLinkOk(x.pay)) return `The payment link for ${x.name} has to be an https link to ${PAY_SERVICES}.`;
    if (!/^[A-Z]{3}$/.test(currency)) return "The currency is a 3-letter code (USD, EUR, GBP).";
    return {
      items: on.map((x) => {
        const p = Number(x.price.replace(/[^\d.]/g, ""));
        return { name: x.name.trim().slice(0, 80), price: x.price.trim() && Number.isFinite(p) ? p : null, variants: [...new Set(x.variants.split(",").map((v) => v.trim().slice(0, 40)).filter(Boolean))].slice(0, PREORDER.variants), pay: x.pay.trim() };
      }),
      currency,
      ships: ships.trim().slice(0, 60),
    };
  };
  const turnOn = () => {
    const c = config();
    if (typeof c === "string") return setErr(c);
    save(r.id, { preorderSlug: slug });
    void run(() => api.waitlistSet(slug, { token, on: true, name: shortShop(kit.shop), preorder: c }));
  };
  const on = !!list?.on && list.mode === "preorder";
  const cfg = list?.preorder ?? null;
  const totals = cfg && list ? preorderTotals(list.rows, cfg.items) : null;
  const fmt = (n: number) => {
    try {
      return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(n);
    } catch {
      return n.toFixed(2);
    }
  };
  const setItem = (i: number, patch: Partial<ItemDraft>) => setItems((cur) => cur.map((x, k) => (k === i ? { ...x, ...patch } : x)));
  const buildPage = () => {
    const named = items.filter((x) => x.on).map((x) => `${x.name}${x.price ? ` (${x.price} ${currency})` : ""}`).join("; ");
    void services.docs?.site(
      `A pre-order page for this shop: ${kit.shop}. For each product (${named || "the hero products"}): a photo area, the title, three benefits, the price, ${ships ? `"${ships}", ` : ""}and a pre-order form with only an email field and a "Pre-order" button; put data-product="<the product's exact name>" on each form. Say clearly that payment is taken later or on the shop's checkout. Use the listings and prices from the store kit.`.slice(0, 1500),
      `<shop>\n${r.markdown.slice(0, 6000)}\n</shop>`,
    );
  };
  return (
    <section className="studio-card">
      <header>
        <b>Real pre-orders</b>
        <span className="muted small">
          Your published page takes real pre-orders: the product, option and quantity, with a clear yes from each buyer in a box of ours. A Pay now button can send them on to your own checkout ({PAY_SERVICES}). We never take payments. The totals are counted by code.
        </span>
      </header>
      {!sites.length ? (
        <>
          <p className="muted small">No published website yet. Ravi can build a pre-order page from this kit; publish it, then come back here.</p>
          <div className="result-actions">
            <button type="button" className="btn small primary" disabled={running} onClick={buildPage}>
              🌐 Build the pre-order page (Ravi)
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="result-actions commerce-row">
            <label className="small">
              Page{" "}
              <select
                value={slug}
                onChange={(e) => {
                  setSlug(e.target.value);
                  save(r.id, { preorderSlug: e.target.value });
                }}
              >
                {sites.map((s) => (
                  <option key={s.id} value={s.extra.published!.slug}>
                    {s.title.slice(0, 60)}
                  </option>
                ))}
              </select>
            </label>
            {site && (
              <a className="small" href={site.extra.published!.url} target="_blank" rel="noopener noreferrer">
                Open the page
              </a>
            )}
            {list?.on && list.mode !== "preorder" && <span className="muted small">This page has a waitlist on: turning pre-orders on replaces it (the emails stay).</span>}
          </div>
          <div className="cl2-items">
            {items.map((x, i) => (
              <div key={i} className={`cl2-item ${x.on ? "" : "off"}`}>
                <label className="ll2-check small">
                  <input type="checkbox" checked={x.on} onChange={(e) => setItem(i, { on: e.target.checked })} /> <b>{x.name}</b>
                </label>
                <label className="small">
                  Price <input value={x.price} inputMode="decimal" maxLength={12} placeholder="28.00" onChange={(e) => setItem(i, { price: e.target.value })} />
                </label>
                <label className="small">
                  Options <input value={x.variants} maxLength={400} placeholder="Sand, Ink, Moss" onChange={(e) => setItem(i, { variants: e.target.value })} />
                </label>
                <label className="small cl2-pay">
                  Pay link <input value={x.pay} maxLength={500} placeholder="https://buy.stripe.com/…" onChange={(e) => setItem(i, { pay: e.target.value })} />
                  {x.pay.trim() && !payLinkOk(x.pay) && <span className="al2-bad">Not a checkout link we allow</span>}
                </label>
              </div>
            ))}
          </div>
          <div className="result-actions commerce-row">
            <label className="small">
              Ships <input value={ships} maxLength={60} placeholder="Ships in March" onChange={(e) => setShips(e.target.value)} />
            </label>
            <label className="small">
              Currency <input value={currency} maxLength={3} size={4} onChange={(e) => setCurrency(e.target.value.toUpperCase())} />
            </label>
          </div>
          {list && totals && (
            <div className="ll2-wl">
              <div className="ll2-wl-count">
                <b>{totals.units}</b>
                <span className="small">
                  units · {totals.orders} pre-order{totals.orders === 1 ? "" : "s"}
                  {totals.value != null && totals.orders ? ` · ${fmt(totals.value)}` : ""}
                </span>
              </div>
              {totals.lines.length > 0 && (
                <table className="cl2-table small">
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th>Option</th>
                      <th>Orders</th>
                      <th>Units</th>
                      <th>Value</th>
                    </tr>
                  </thead>
                  <tbody>
                    {totals.lines.map((l) => (
                      <tr key={`${l.item}|${l.variant}`}>
                        <td>{l.item}</td>
                        <td>{l.variant || "–"}</td>
                        <td>{l.orders}</td>
                        <td>{l.units}</td>
                        <td>{l.value == null ? "no price" : fmt(l.value)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
          {list && list.rows.length > 0 && (
            <ul className="ll2-wl-rows">
              {list.rows.slice(-8).reverse().map((x) => (
                <li key={x.email}>
                  <span>
                    {x.email}
                    {x.item ? ` · ${x.qty ?? 1} × ${x.item}${x.variant ? ` (${x.variant})` : ""}` : " · waitlist"}
                  </span>
                  <span className="muted small">{new Date(x.at * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
                  <button type="button" className="link-btn small" disabled={busy} onClick={() => void run(() => api.waitlistRemove(slug, token, x.email))} aria-label={`Remove ${x.email}`}>
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="result-actions">
            <button type="button" className="btn small primary" disabled={busy || !site} onClick={turnOn}>
              {on ? "Save the changes" : "Turn pre-orders on"}
            </button>
            {on && (
              <button type="button" className="btn small ghost" disabled={busy} onClick={() => void run(() => api.waitlistSet(slug, { token, on: false, name: shortShop(kit.shop) }))}>
                Turn pre-orders off
              </button>
            )}
            <button type="button" className="btn small" disabled={!list?.rows.length} onClick={() => list && downloadBlob(textBlob(preorderCsv(list.rows, cfg?.items ?? [], cfg?.currency ?? currency), "text/csv"), `${base}-preorders.csv`)}>
              preorders.csv
            </button>
            <button type="button" className="btn small ghost" disabled={busy || !site} onClick={() => void run(() => api.waitlistList(slug, token))}>
              Refresh
            </button>
            {!!list?.rows.length && (
              <button type="button" className="btn small ghost" disabled={busy} onClick={() => window.confirm(`Delete all ${list.count} pre-orders on this page?`) && void run(() => api.waitlistClear(slug, token))}>
                Clear the list
              </button>
            )}
            <button type="button" className="btn small ghost" disabled={running} onClick={buildPage}>
              🌐 Build a pre-order page (Ravi)
            </button>
          </div>
          {on && cfg && list && list.rows.length > 0 && <SendPreorders rows={list.rows} items={cfg.items} currency={cfg.currency} business={shortShop(kit.shop)} />}
          <p className="muted small">The page's email form opens our panel; a form with data-product="name" picks that product. One pre-order per email (sending again changes it). Only you see the list: it's tied to the page's private link, and it goes with the page, after 180 days at the latest. Changes to the page can take a minute to show.</p>
        </>
      )}
      {err && <p className="studio-err small">{err}</p>}
    </section>
  );
}

// ---- 2. the 15-second product ad -------------------------------------------------------------------------------

function AdBox({ r, kit, base, products, url }: { r: Result; kit: Commerce; base: string; products: ReturnType<typeof listingProducts>; url: string }) {
  const job = useCommerceMedia((s) => s.job);
  const mine = job?.id === r.id ? job : null;
  const clips = useCommerceMedia((s) => s.ads[r.id]);
  const err = useCommerceMedia((s) => s.err[r.id]);
  const rows = useMemo(() => productRows(kit), [kit]);
  const [pick, setPick] = useState(products[0]?.name ?? "");
  const p = products.find((x) => x.name === pick) ?? products[0];
  const [theme, setTheme] = useState<ListingTheme>("mint");
  const fromProduct = () => {
    const price = p ? matchName(p.name, rows, (x) => x.name)?.price : null;
    const ship = arjunLine(kit, /free shipping/i);
    return {
      hook: p ? (p.description.split(/(?<=[.!?])\s/)[0] ?? p.title).slice(0, 90) : "",
      benefits: (p?.bullets ?? []).filter(filled).slice(0, 3).map(shortBenefit),
      price: price != null ? `$${price % 1 ? price.toFixed(2) : price}` : "",
      promo: ship ? `Free shipping from ${ship.replace(/^from\s+/i, "")}` : "",
    };
  };
  const [copyText, setCopyText] = useState(fromProduct);
  useEffect(() => setCopyText(fromProduct()), [pick]); // eslint-disable-line react-hooks/exhaustive-deps
  const [cta, setCta] = useState(kit.preorderSlug ? "Pre-order now" : "Shop now");
  const [link, setLink] = useState(url);
  useEffect(() => setLink((l) => l || url), [url]);
  const [photo, setPhoto] = useState<ImageBitmap | HTMLImageElement | null>(() => photos.get(r.id) ?? null);
  useEffect(() => {
    if (photo || !kit.lifestyle) return;
    let live = true;
    void loadImage(kit.lifestyle.dataUrl).then((img) => live && setPhoto(img)).catch(() => {});
    return () => {
      live = false;
    };
  }, [kit.lifestyle, photo]);
  const box = useRef<HTMLCanvasElement>(null);
  const can = canRecordVideo();
  const input = { shop: shortShop(kit.shop), product: (p?.name ?? shortShop(kit.shop)).slice(0, 80), hook: copyText.hook, benefits: copyText.benefits, price: copyText.price, promo: copyText.promo, cta, url: link, photo, theme };
  const paint = (cv: HTMLCanvasElement) => {
    const c = box.current;
    if (!c) return;
    c.width = cv.width / 4;
    c.height = cv.height / 4;
    c.getContext("2d")!.drawImage(cv, 0, 0, c.width, c.height);
  };
  // a still preview of the hook (and a play-through without recording)
  const playing = useRef(0);
  useEffect(() => {
    if (mine || playing.current) return;
    const { draw } = adPainter(input, "tall");
    paint(draw(1.6));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify({ ...input, photo: !!photo }), photo, mine]);
  const play = () => {
    const { draw } = adPainter(input, "tall");
    const t0 = performance.now();
    const id = Date.now();
    playing.current = id;
    const tick = () => {
      if (playing.current !== id) return;
      const t = (performance.now() - t0) / 1000;
      paint(draw(Math.min(t, AD_SECONDS)));
      if (t < AD_SECONDS) requestAnimationFrame(tick);
      else playing.current = 0;
    };
    tick();
  };
  const choose = async (f: File | undefined) => {
    if (!f) return;
    try {
      const bmp = await readPhoto(f);
      photos.set(r.id, bmp);
      setPhoto(bmp);
    } catch (e) {
      actions.toast(errText(e));
    }
  };
  if (!products.length) return null;
  const setB = (i: number, v: string) => setCopyText((c) => ({ ...c, benefits: [0, 1, 2].map((k) => (k === i ? v : c.benefits[k] ?? "")) }));
  return (
    <section className="studio-card">
      <header>
        <b>15-second product ad</b>
        <span className="muted small">The hook over your product photo, three benefits from Margot's bullets, Arjun's price and offer, and a closing card with your button. An original music bed. 9:16 for Reels, Stories, TikTok and Shorts, 1:1 for feeds. Recorded in your browser; only the words below go on it.</span>
      </header>
      <div className="cl2-ad">
        <canvas ref={box} className="ll2-live cl2-preview" aria-label="Ad preview" />
        <div className="al2-fields">
          <div className="result-actions commerce-row">
            {products.length > 1 && (
              <label className="small">
                Product{" "}
                <select value={p?.name} onChange={(e) => setPick(e.target.value)}>
                  {products.map((x) => (
                    <option key={x.name}>{x.name}</option>
                  ))}
                </select>
              </label>
            )}
            <label className="small">
              Colours{" "}
              <select value={theme} onChange={(e) => setTheme(e.target.value as ListingTheme)}>
                {(Object.keys(LISTING_THEMES) as ListingTheme[]).map((k) => (
                  <option key={k} value={k}>
                    {LISTING_THEMES[k].label}
                  </option>
                ))}
              </select>
            </label>
            <label className="btn small ghost">
              {photo ? "Change the photo" : "Add a product photo"}
              <input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => void choose(e.target.files?.[0])} />
            </label>
          </div>
          <label className="al2-field">
            <span className="al2-flabel">Hook (first 3 seconds)</span>
            <input value={copyText.hook} maxLength={90} onChange={(e) => setCopyText((c) => ({ ...c, hook: e.target.value }))} />
          </label>
          {[0, 1, 2].map((i) => (
            <label key={i} className="al2-field">
              <span className="al2-flabel">Benefit {i + 1}</span>
              <input value={copyText.benefits[i] ?? ""} maxLength={70} onChange={(e) => setB(i, e.target.value)} />
            </label>
          ))}
          <div className="result-actions commerce-row">
            <label className="small">
              Price <input value={copyText.price} maxLength={14} size={8} placeholder="none" onChange={(e) => setCopyText((c) => ({ ...c, price: e.target.value }))} />
            </label>
            <label className="small">
              Offer <input value={copyText.promo} maxLength={50} placeholder="none" onChange={(e) => setCopyText((c) => ({ ...c, promo: e.target.value }))} />
            </label>
          </div>
          <div className="result-actions commerce-row">
            <label className="small">
              Button <input value={cta} maxLength={24} onChange={(e) => setCta(e.target.value)} />
            </label>
            <label className="small">
              Link <input value={link} maxLength={120} placeholder="yourshop.com" onChange={(e) => setLink(e.target.value)} />
            </label>
          </div>
        </div>
      </div>
      {mine && (
        <div className="draft-progress">
          <span className="hook-bar">
            <i style={{ width: `${mine.pct}%` }} />
          </span>
          <span className="muted small">{mine.what} Keep this tab open.</span>
          <button type="button" className="link-btn small" onClick={stopCommerceJob}>
            Stop
          </button>
        </div>
      )}
      {clips && (
        <div className="al2-videos ll2-videos">
          {(Object.keys(AD_SIZES) as AdSize[]).map((k) =>
            clips[k] ? (
              <figure key={k}>
                <video src={clips[k]!.url} controls playsInline className={k === "tall" ? "tall" : "wide"} />
                <figcaption>
                  <span className="small">
                    {AD_SIZES[k].label} · {clips[k]!.seconds} s
                  </span>
                  <button type="button" className="btn small" onClick={() => downloadBlob(clips[k]!.blob, `${base}-ad-${k === "tall" ? "9x16" : "1x1"}.${clips[k]!.ext}`)}>
                    Download (.{clips[k]!.ext})
                  </button>
                </figcaption>
              </figure>
            ) : null,
          )}
        </div>
      )}
      <div className="result-actions">
        <button type="button" className="btn small ghost" disabled={!!mine} onClick={play}>
          ▶ Preview
        </button>
        {(Object.keys(AD_SIZES) as AdSize[]).map((k) => (
          <button key={k} type="button" className={`btn small ${k === "tall" ? "primary" : ""}`} disabled={!can || !!job} onClick={() => void makeAd(r.id, input, k, paint)}>
            {clips?.[k] ? "Record again" : "Record"} {k === "tall" ? "9:16" : "1:1"}
          </button>
        ))}
        <span className="muted small">{can ? `Uses nothing. It takes ${AD_SECONDS} seconds.` : "This browser can't record video. Try Chrome or Edge."}</span>
      </div>
      {!photo && <p className="muted small">No photo yet: the ad uses the shop's colours. Add your product photo (or Pablo's lifestyle shot above) for a better ad.</p>}
      {err && <p className="studio-err small">{err}</p>}
    </section>
  );
}

// ---- 3. Google Merchant Center and Meta catalog -----------------------------------------------------------------

function FeedBox({ r, kit, base, products }: { r: Result; kit: Commerce; base: string; products: ReturnType<typeof listingProducts> }) {
  const feed = kit.feed ?? { shopUrl: "", brand: shortShop(kit.shop), currency: "USD", rows: {} };
  const rows = useMemo(() => productRows(kit), [kit]);
  const set = (patch: Partial<NonNullable<Commerce["feed"]>>) => save(r.id, { feed: { ...feed, ...patch } });
  const setRow = (name: string, patch: Partial<NonNullable<Commerce["feed"]>["rows"][string]>) => set({ rows: { ...feed.rows, [name]: { ...rowOf(name), ...patch } } });
  const shop = feed.shopUrl.trim().replace(/\/+$/, "");
  const rowOf = (name: string) => feed.rows[name] ?? { link: "", image: "", gtin: "", mpn: "", availability: "in_stock" as Availability, date: "" };
  const items: FeedItem[] = products.map((p) => {
    const x = rowOf(p.name);
    return {
      id: handleOf(p.name).toUpperCase().slice(0, 40),
      title: p.title,
      description: p.description,
      link: x.link || (shop ? `${shop}/products/${handleOf(p.name)}` : ""),
      image: x.image,
      price: matchName(p.name, rows, (y) => y.name)?.price ?? null,
      currency: feed.currency,
      availability: x.availability,
      availabilityDate: x.date,
      brand: feed.brand,
      gtin: x.gtin,
      mpn: x.mpn,
      condition: "new",
    };
  });
  if (!products.length) return null;
  const checks = items.map((it) => ({ google: checkFeedItem(it, "google"), meta: checkFeedItem(it, "meta") }));
  const errs = (k: "google" | "meta") => checks.reduce((n, c) => n + c[k].filter((x) => x.level === "error").length, 0);
  const warns = (k: "google" | "meta") => checks.reduce((n, c) => n + c[k].filter((x) => x.level === "warn").length, 0);
  return (
    <section className="studio-card">
      <header>
        <b>Google Shopping and Meta catalog feed</b>
        <span className="muted small">Margot's listings as a Google Merchant Center feed (XML) and a Meta catalog file (CSV), with each platform's rules checked by code: required fields, lengths, links, a real GTIN check digit, no promo words in titles, a ship date for pre-orders. Titles over a limit are cut at a word.</span>
      </header>
      <div className="result-actions commerce-row">
        <label className="small">
          Shop link <input value={feed.shopUrl} maxLength={200} placeholder="https://yourshop.com" onChange={(e) => set({ shopUrl: e.target.value.trim() })} />
        </label>
        <label className="small">
          Brand <input value={feed.brand} maxLength={70} onChange={(e) => set({ brand: e.target.value })} />
        </label>
        <label className="small">
          Currency <input value={feed.currency} maxLength={3} size={4} onChange={(e) => set({ currency: e.target.value.toUpperCase() })} />
        </label>
      </div>
      <div className="cl2-feed">
        {products.map((p, i) => {
          const x = rowOf(p.name);
          const g = checks[i].google, m = checks[i].meta;
          // the same problem on both platforms counts once
          const e = new Set([...g, ...m].filter((y) => y.level === "error").map((y) => y.text)).size;
          const w = new Set([...g, ...m].filter((y) => y.level === "warn").map((y) => y.text)).size;
          return (
            <details key={p.name}>
              <summary>
                <b>{p.name}</b> <span className={`al2-count ${e ? "bad" : "ok"}`}>{e ? `${e} to fix` : "ready"}</span>
                {w > 0 && <span className="muted small"> · {w} note{w === 1 ? "" : "s"}</span>}
                <span className="muted small"> · title {items[i].title.length}/{FEED_LIMITS.google.title}</span>
              </summary>
              <div className="cl2-feed-row">
                <label className="small">
                  Product page <input value={x.link} maxLength={500} placeholder={items[i].link || "https://yourshop.com/products/…"} onChange={(ev) => setRow(p.name, { link: ev.target.value.trim() })} />
                </label>
                <label className="small">
                  Photo link <input value={x.image} maxLength={500} placeholder="https://…/photo.jpg" onChange={(ev) => setRow(p.name, { image: ev.target.value.trim() })} />
                </label>
                <label className="small">
                  GTIN / barcode <input value={x.gtin} maxLength={20} inputMode="numeric" placeholder="if it has one" onChange={(ev) => setRow(p.name, { gtin: ev.target.value })} />
                </label>
                <label className="small">
                  MPN <input value={x.mpn} maxLength={70} placeholder="optional" onChange={(ev) => setRow(p.name, { mpn: ev.target.value })} />
                </label>
                <label className="small">
                  Availability{" "}
                  <select value={x.availability} onChange={(ev) => setRow(p.name, { availability: ev.target.value as Availability })}>
                    <option value="in_stock">In stock</option>
                    <option value="out_of_stock">Out of stock</option>
                    <option value="preorder">Pre-order</option>
                    <option value="backorder">Back-order</option>
                  </select>
                </label>
                {(x.availability === "preorder" || x.availability === "backorder") && (
                  <label className="small">
                    Ships on <input type="date" value={x.date} onChange={(ev) => setRow(p.name, { date: ev.target.value })} />
                  </label>
                )}
              </div>
              {[...g.map((y) => ({ ...y, p: "Google" })), ...m.filter((y) => !g.some((z) => z.text === y.text)).map((y) => ({ ...y, p: "Meta" }))].map((y, k) => (
                <p key={k} className={`small ${y.level === "error" ? "al2-bad" : "muted"}`}>
                  {y.level === "error" ? "✗" : "•"} {y.p} · {y.field}: {y.text}
                </p>
              ))}
            </details>
          );
        })}
      </div>
      <div className="result-actions">
        <button type="button" className="btn small primary" onClick={() => downloadBlob(textBlob(googleFeedXml(items, { title: feed.brand || shortShop(kit.shop), link: shop || "https://example.com" }), "application/xml"), `${base}-google-feed.xml`)}>
          google-feed.xml
        </button>
        <button type="button" className="btn small" onClick={() => downloadBlob(textBlob(metaFeedCsv(items), "text/csv"), `${base}-meta-catalog.csv`)}>
          meta-catalog.csv
        </button>
        <span className={`small ${errs("google") ? "al2-bad" : "al2-ok"}`}>Google: {errs("google") ? `${errs("google")} to fix` : "ready"}{warns("google") ? ` · ${warns("google")} notes` : ""}</span>
        <span className={`small ${errs("meta") ? "al2-bad" : "al2-ok"}`}>Meta: {errs("meta") ? `${errs("meta")} to fix` : "ready"}{warns("meta") ? ` · ${warns("meta")} notes` : ""}</span>
      </div>
      <p className="muted small">Upload the XML in Merchant Center (Products → Add products → Add from a file) and the CSV in Meta Commerce Manager (Catalog → Data sources → Data feed). Items with something to fix get turned down. The photo has to be on your own shop or a host: we don't host photos.</p>
    </section>
  );
}

// ---- 4. Elif's email flow ---------------------------------------------------------------------------------------

function FlowBox({ r, kit, base, url }: { r: Result; kit: Commerce; base: string; url: string }) {
  const busy = useStore((s) => s.running || !!s.meeting) || !services.docs;
  const flow = kit.flow;
  const [offer, setOffer] = useState(flow?.offer ?? "");
  const [link, setLink] = useState(flow?.url || url);
  useEffect(() => setLink((l) => l || url), [url]);
  const [view, setView] = useState<FlowKey | null>(null);
  const [making, setMaking] = useState(false);
  const shipping = arjunLine(kit, /free shipping/i);
  const write = (only?: FlowKey[]) => void services.docs?.commerceEmails(r.id, { offer: offer.trim(), shipping: shipping ? `Free shipping from ${shipping.replace(/^from\s+/i, "")}` : "", url: link.trim(), only });
  const setEmail = (key: FlowKey, patch: Partial<NonNullable<Commerce["flow"]>["emails"][number]>) => flow && save(r.id, { flow: { ...flow, emails: flow.emails.map((e) => (e.key === key ? { ...e, ...patch } : e)) } });
  const setWait = (key: FlowKey, hours: number) => flow && save(r.id, { flow: { ...flow, waits: { ...flow.waits, [key]: Math.max(0, Math.min(8760, Math.round(hours))) } } });
  const shown = flow?.emails.find((e) => e.key === view);
  return (
    <section className="studio-card">
      <header>
        <b>Email flow</b>
        <span className="muted small">Elif writes the four emails that sell while you sleep: welcome, left in the cart, thank you with an honest review ask, and come back. HTML and text for each, the timing as JSON, all checked by code (subject and preview lengths, spam words, fake urgency, no reward for a review, no offer you didn't give).</span>
      </header>
      <div className="result-actions commerce-row">
        <label className="small">
          Offer for the come-back email <input value={offer} maxLength={160} placeholder="none (e.g. 10% off with COMEBACK10)" onChange={(e) => setOffer(e.target.value)} />
        </label>
        <label className="small">
          Shop link <input value={link} maxLength={200} placeholder="https://yourshop.com" onChange={(e) => setLink(e.target.value)} />
        </label>
      </div>
      {flow?.emails.length ? (
        <div className="cl2-flow">
          {FLOW.map((f, i) => {
            const e = flow.emails.find((x) => x.key === f.key);
            if (!e) return null;
            const issues = checkFlowEmail(e, flow.offer);
            return (
              <div key={f.key} className="cl2-mail">
                <div className="cl2-mail-top">
                  <b>
                    {i + 1}. {f.label}
                  </b>
                  <span className="muted small">
                    {f.trigger}, then wait{" "}
                    <input type="number" min={0} max={8760} value={flow.waits[f.key] ?? f.wait} onChange={(ev) => setWait(f.key, Number(ev.target.value))} aria-label={`Hours to wait before ${f.label}`} /> h ({waitText(flow.waits[f.key] ?? f.wait)})
                  </span>
                </div>
                <label className="al2-field">
                  <span className="al2-flabel">
                    Subject <Count len={e.subject.length} max={FLOW_LIMITS.subject} />
                  </span>
                  <input value={e.subject} maxLength={140} onChange={(ev) => setEmail(f.key, { subject: ev.target.value })} />
                </label>
                <label className="al2-field">
                  <span className="al2-flabel">
                    Preview text <Count len={e.preview.length} max={FLOW_LIMITS.preview} />
                  </span>
                  <input value={e.preview} maxLength={200} onChange={(ev) => setEmail(f.key, { preview: ev.target.value })} />
                </label>
                {issues.length > 0 && <p className={`small ${issues.some((x) => x.level === "error") ? "al2-bad" : "muted"}`}>{issues.map((x) => x.text).join(" · ")}</p>}
                <div className="result-actions">
                  <button type="button" className="link-btn small" onClick={() => setView(view === f.key ? null : f.key)}>
                    {view === f.key ? "Hide" : "See the email"}
                  </button>
                  <button type="button" className="link-btn small" onClick={() => void copy(flowEmailText(e, link), `${f.label} copied.`)}>
                    Copy text
                  </button>
                  <button type="button" className="link-btn small" disabled={busy} onClick={() => write([f.key])}>
                    Write again
                  </button>
                </div>
                {view === f.key && shown && <iframe className="cl2-mail-view" title={`${f.label} email`} sandbox="" srcDoc={flowEmailHtml(shown, shortShop(kit.shop), "mint", link)} />}
              </div>
            );
          })}
        </div>
      ) : null}
      <div className="result-actions">
        <button type="button" className="btn small primary" disabled={busy} onClick={() => write()}>
          {flow?.emails.length ? "Write the flow again (Elif)" : "✉️ Write the email flow (Elif)"}
        </button>
        <button
          type="button"
          className="btn small"
          disabled={!flow?.emails.length || making}
          onClick={async () => {
            if (!flow) return;
            setMaking(true);
            try {
              downloadBlob(await flowZip(shortShop(kit.shop), flow.emails, flow.waits, "mint", link, flow.offer), `${base}-email-flow.zip`);
            } finally {
              setMaking(false);
            }
          }}
        >
          Email flow (.zip)
        </button>
        <span className="muted small">A team task. Set the four up in Shopify Email, Klaviyo or Mailchimp: the ZIP says how.</span>
      </div>
    </section>
  );
}

// ---- 5. the 90-day forecast ---------------------------------------------------------------------------------

function ForecastBox({ r, kit, base }: { r: Result; kit: Commerce; base: string }) {
  const busy = useStore((s) => s.running || !!s.meeting) || !services.docs;
  const [s, setS] = useState<ForecastSettings>(kit.forecast?.settings ?? FORECAST_DEFAULTS);
  const [cur, setCur] = useState("$");
  const items = useMemo(() => productRows(kit), [kit]);
  const sc = useMemo(() => forecast90(items, s), [items, s]);
  const figures = useMemo(() => forecastMarkdown(sc, s, cur), [sc, s, cur]);
  const chart = useMemo(() => (sc[0]?.products.length ? forecastChart(sc, 1200, 560, cur).toDataURL("image/png") : ""), [sc, cur]);
  const read = kit.forecast?.read ?? "";
  const stale = !!read && kit.forecast?.figures !== figures;
  const num = (k: keyof ForecastSettings, v: string, min: number, max: number, pct = false) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return;
    setS((x) => ({ ...x, [k]: Math.max(min, Math.min(max, pct ? n / 100 : n)) }));
  };
  if (!sc[1]?.products.length)
    return (
      <section className="studio-card">
        <header>
          <b>90-day forecast</b>
          <span className="muted small">Ninety days at three paces, worked out by code: when to restock and the cash it needs, revenue, gross profit and margin. It needs stock and monthly sales per product: attach a product sheet when you start the kit, or ask Sven to fill in his stock table.</span>
        </header>
        <p className="muted small">No products with both stock and sales per month yet.</p>
      </section>
    );
  const b = sc[1];
  return (
    <section className="studio-card">
      <header>
        <b>90-day forecast</b>
        <span className="muted small">Ninety days, day by day, at three paces: when each product needs restocking, the cash each order takes and when, revenue, gross profit and margin, all worked out by code from {kit.items?.length ? "your sheet" : "Sven's and Arjun's tables"}. Then Owen reads it. Fees, shipping and ads aren't in it.</span>
      </header>
      <div className="result-actions commerce-row cl2-settings">
        <label className="small">
          Lead time <input type="number" min={1} max={180} value={s.leadDays} onChange={(e) => num("leadDays", e.target.value, 1, 180)} /> days
        </label>
        <label className="small">
          Safety <input type="number" min={0} max={90} value={s.safetyDays} onChange={(e) => num("safetyDays", e.target.value, 0, 90)} /> days
        </label>
        <label className="small">
          Each order covers <input type="number" min={7} max={180} value={s.coverDays} onChange={(e) => num("coverDays", e.target.value, 7, 180)} /> days
        </label>
        <label className="small">
          Slow <input type="number" min={10} max={100} value={Math.round(s.slow * 100)} onChange={(e) => num("slow", e.target.value, 0.1, 1, true)} />%
        </label>
        <label className="small">
          Fast <input type="number" min={100} max={400} value={Math.round(s.fast * 100)} onChange={(e) => num("fast", e.target.value, 1, 4, true)} />%
        </label>
        <label className="small">
          Sign <input value={cur} maxLength={3} size={3} onChange={(e) => setCur(e.target.value)} />
        </label>
      </div>
      <div className="ll2-week">
        <table>
          <thead>
            <tr>
              <th>Pace</th>
              <th>Units</th>
              <th>Revenue</th>
              <th>Gross profit</th>
              <th>Margin</th>
              <th>Restock cash</th>
              <th>Lowest point</th>
              <th>Missed</th>
            </tr>
          </thead>
          <tbody>
            {sc.map((x) => (
              <tr key={x.key} className={x.key === "base" ? "cl2-base" : ""}>
                <td>{x.key === "base" ? "Today's pace" : `${x.key === "slow" ? "Slow" : "Fast"} · ${Math.round(x.k * 100)}%`}</td>
                <td>{x.units.toLocaleString("en-US")}</td>
                <td>{moneyText(x.revenue, cur)}</td>
                <td>{moneyText(x.profit, cur)}</td>
                <td>{x.margin == null ? "–" : `${(x.margin * 100).toFixed(1)}%`}</td>
                <td>{moneyText(x.restockCash, cur)}</td>
                <td>{x.low.day < 0 ? "never below today" : `${moneyText(x.low.value, cur)} · day ${x.low.day + 1}`}</td>
                <td>{x.lost ? `${x.lost} units` : "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {chart && <img className="ll2-chart" src={chart} alt="Cash from sales minus restocking over 90 days, three paces" />}
      {b.products.some((p) => p.orders.length) && (
        <div className="ll2-week">
          <table>
            <thead>
              <tr>
                <th>Order by</th>
                <th>Product</th>
                <th>Qty</th>
                <th>Cash</th>
                <th>On the shelf</th>
              </tr>
            </thead>
            <tbody>
              {b.products
                .flatMap((p) => p.orders)
                .sort((x, y) => x.day - y.day)
                .map((o) => (
                  <tr key={`${o.name}-${o.day}`}>
                    <td>{o.date}</td>
                    <td>{o.name}</td>
                    <td>{o.qty.toLocaleString("en-US")}</td>
                    <td>{o.cash == null ? "no cost" : moneyText(o.cash, cur)}</td>
                    <td>{o.arrives}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}
      {b.missing.length > 0 && <p className="muted small">No price or cost for {b.missing.join(", ")}: left out of the money figures.</p>}
      {read && (
        <div className="cl2-read">
          {stale && <p className="muted small">The settings changed since Owen read it: ask him again for a read of these figures.</p>}
          <div className="markdown" dangerouslySetInnerHTML={{ __html: renderMarkdown(read) }} />
        </div>
      )}
      <div className="result-actions">
        <button type="button" className="btn small primary" disabled={busy} onClick={() => void services.docs?.commerceForecast(r.id, figures, s)}>
          {read ? "Ask Owen again" : "📈 Owen's read (team task)"}
        </button>
        <button type="button" className="btn small" onClick={() => downloadBlob(forecastPdf(shortShop(kit.shop), sc, s, stale ? "" : read, cur), `${base}-90-day-forecast.pdf`)}>
          Forecast report (.pdf)
        </button>
        <button type="button" className="btn small ghost" onClick={() => void copy(figures, "Figures copied.")}>
          Copy the figures
        </button>
      </div>
    </section>
  );
}
