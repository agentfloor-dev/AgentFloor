import { describe, expect, it } from "vitest";
import {
  checkFeedItem,
  checkFlowEmail,
  flowJson,
  forecast90,
  forecastMarkdown,
  FORECAST_DEFAULTS,
  googleFeedXml,
  gtinValid,
  metaFeedCsv,
  payLinkOk,
  preorderConfigSchema,
  preorderCsv,
  preorderJoinSchema,
  preorderTotals,
  shortShop,
  tidyFeedItem,
  waitText,
  type FeedItem,
} from "./storefront";

const item = (o: Partial<FeedItem> = {}): FeedItem => ({
  id: "MUG-12",
  title: "Tidewell Stoneware Mug, 12 oz",
  description: "A hand-glazed stoneware mug that keeps coffee warm and sits well in the hand.",
  link: "https://tidewell.example/products/mug",
  image: "https://cdn.tidewell.example/mug.jpg",
  price: 28,
  currency: "USD",
  availability: "in_stock",
  availabilityDate: "",
  brand: "Tidewell",
  gtin: "",
  mpn: "",
  condition: "new",
  ...o,
});

describe("pay links", () => {
  it("allows the checkout services over https", () => {
    expect(payLinkOk("https://buy.stripe.com/test_123")).toBe(true);
    expect(payLinkOk("https://tidewell.gumroad.com/l/mug")).toBe(true);
    expect(payLinkOk("https://tidewell.myshopify.com/cart/123:1")).toBe(true);
    expect(payLinkOk("https://paypal.me/tidewell")).toBe(true);
  });
  it("refuses anything else", () => {
    expect(payLinkOk("http://buy.stripe.com/x")).toBe(false);
    expect(payLinkOk("https://buy.stripe.com.evil.io/x")).toBe(false);
    expect(payLinkOk("https://evil.io/?u=buy.stripe.com")).toBe(false);
    expect(payLinkOk("https://user:pw@buy.stripe.com/x")).toBe(false);
    expect(payLinkOk("javascript:alert(1)")).toBe(false);
    expect(payLinkOk("")).toBe(false);
  });
  it("is checked in the settings", () => {
    expect(preorderConfigSchema.safeParse({ items: [{ name: "Mug", pay: "https://evil.io/pay" }] }).success).toBe(false);
    const ok = preorderConfigSchema.parse({ items: [{ name: "Mug", price: 28, variants: ["Sand"], pay: "https://buy.stripe.com/x" }] });
    expect(ok.currency).toBe("USD");
    expect(preorderJoinSchema.safeParse({ email: "a@b.co", consent: true, item: "Mug", qty: 11 }).success).toBe(false);
    expect(preorderJoinSchema.safeParse({ email: "a@b.co", consent: false, item: "Mug", qty: 1 }).success).toBe(false);
  });
});

describe("pre-order totals", () => {
  const items = [
    { name: "Mug", price: 28, variants: ["Sand", "Ink"], pay: "" },
    { name: "Bowl", price: null, variants: [], pay: "" },
  ];
  const rows = [
    { email: "a@x.co", at: 1_700_000_000, item: "Mug", variant: "Sand", qty: 2 },
    { email: "b@x.co", at: 1_700_000_100, item: "Mug", variant: "Sand", qty: 1 },
    { email: "c@x.co", at: 1_700_000_200, item: "Mug", variant: "Ink", qty: 1 },
  ];
  it("counts orders, units and value per variant", () => {
    const t = preorderTotals(rows, items);
    expect(t.orders).toBe(3);
    expect(t.units).toBe(4);
    expect(t.value).toBe(112);
    expect(t.lines[0]).toMatchObject({ item: "Mug", variant: "Sand", orders: 2, units: 3, value: 84 });
  });
  it("has no total value when a product has no price", () => {
    expect(preorderTotals([...rows, { email: "d@x.co", at: 1, item: "Bowl", variant: "", qty: 1 }], items).value).toBeNull();
  });
  it("writes a CSV with the value, safe from formulas", () => {
    const csv = preorderCsv([{ email: "a@x.co", at: 1_700_000_000, name: "=HYPERLINK()", item: "Mug", variant: "Sand", qty: 2 }], items);
    expect(csv.split("\n")[0]).toContain("Value (USD)");
    expect(csv).toContain("28.00,56.00");
    expect(csv).toContain(`"'=HYPERLINK()"`);
  });
});

describe("the shop's name", () => {
  it("takes the name from a description", () => {
    expect(shortShop("Tidewell, a small studio selling hand-glazed stoneware: a 12")).toBe("Tidewell");
    expect(shortShop("Bread & Butter Co. sells sourdough")).toBe("Bread & Butter Co");
    expect(shortShop("Moss - plants for tiny flats")).toBe("Moss");
    expect(shortShop("Kettle Corner")).toBe("Kettle Corner");
  });
});

describe("the feed", () => {
  it("checks GTIN check digits", () => {
    expect(gtinValid("036000291452")).toBe(true); // UPC-A
    expect(gtinValid("4006381333931")).toBe(true); // EAN-13
    expect(gtinValid("96385074")).toBe(true); // GTIN-8
    expect(gtinValid("4006381333932")).toBe(false);
    expect(gtinValid("12345")).toBe(false);
    expect(gtinValid("0000000000000")).toBe(false);
  });
  it("passes a good item", () => {
    expect(checkFeedItem(item(), "meta")).toEqual([]);
    // no GTIN or MPN on Google is a note, not an error
    expect(checkFeedItem(item(), "google").filter((x) => x.level === "error")).toEqual([]);
  });
  it("flags what each platform turns down", () => {
    const bad = checkFeedItem(item({ title: "BEST MUG EVER - FREE SHIPPING!", link: "http://x.example/p", image: "", price: null, gtin: "123", brand: "" }), "google");
    const fields = bad.map((x) => `${x.level}:${x.field}`);
    expect(fields).toContain("warn:title");
    expect(fields).toContain("error:link");
    expect(fields).toContain("error:image_link");
    expect(fields).toContain("error:price");
    expect(fields).toContain("error:gtin");
    expect(fields).toContain("error:brand");
  });
  it("needs a ship date for a pre-order on Google", () => {
    const now = new Date("2026-12-07T00:00:00Z");
    expect(checkFeedItem(item({ availability: "preorder" }), "google", now).some((x) => x.field === "availability_date" && x.level === "error")).toBe(true);
    expect(checkFeedItem(item({ availability: "preorder", availabilityDate: "2027-02-01" }), "google", now)).toEqual(checkFeedItem(item(), "google", now));
    expect(checkFeedItem(item({ availability: "preorder", availabilityDate: "2026-11-01" }), "google", now).some((x) => /past/.test(x.text))).toBe(true);
    expect(checkFeedItem(item({ availability: "preorder" }), "meta", now).some((x) => x.field === "availability")).toBe(true);
  });
  it("cuts long titles at a word", () => {
    const t = tidyFeedItem(item({ title: "word ".repeat(60) }), "google").title;
    expect(t.length).toBeLessThanOrEqual(150);
    expect(t.endsWith("…")).toBe(true);
  });
  it("writes Google's XML", () => {
    const x = googleFeedXml([item({ title: "Mug & <Cup>", availability: "preorder", availabilityDate: "2027-02-01" })], { title: "Tidewell", link: "https://tidewell.example" });
    expect(x).toContain('xmlns:g="http://base.google.com/ns/1.0"');
    expect(x).toContain("<g:title>Mug &amp; &lt;Cup&gt;</g:title>");
    expect(x).toContain("<g:price>28.00 USD</g:price>");
    expect(x).toContain("<g:availability>preorder</g:availability>");
    expect(x).toContain("<g:availability_date>2027-02-01T00:00:00Z</g:availability_date>");
    expect(x).toContain("<g:identifier_exists>no</g:identifier_exists>");
    expect(googleFeedXml([item({ gtin: "036000291452" })], { title: "T", link: "https://t.example" })).not.toContain("identifier_exists");
    // an invalid GTIN isn't sent (the check still shows it)
    expect(googleFeedXml([item({ gtin: "123456" })], { title: "T", link: "https://t.example" })).not.toContain("<g:gtin>");
  });
  it("writes Meta's CSV with Meta's words", () => {
    const csv = metaFeedCsv([item({ description: 'Says "hi", twice' }), item({ id: "B", availability: "preorder" })]);
    const lines = csv.trim().split("\n");
    expect(lines[0]).toBe("id,title,description,availability,condition,price,link,image_link,brand,gtin,mpn");
    expect(lines[1]).toContain('"Says ""hi"", twice"');
    expect(lines[1]).toContain(",in stock,new,28.00 USD,");
    expect(lines[2]).toContain(",out of stock,");
  });
});

describe("the email flow", () => {
  const e = { key: "welcome" as const, subject: "Welcome to Tidewell", preview: "Your mug, and how it's made", body: "Hi [first name],\n\nThanks for joining.", cta: "See the mugs" };
  it("passes a clean email", () => {
    expect(checkFlowEmail(e)).toEqual([]);
  });
  it("flags long subjects, spam words and fake urgency", () => {
    const out = checkFlowEmail({ ...e, subject: "ACT NOW!!! This is a very long subject line that goes on", body: "Hurry, only 3 left!" });
    expect(out.some((x) => x.field === "subject" && /characters/.test(x.text))).toBe(true);
    expect(out.some((x) => /spam/.test(x.text))).toBe(true);
    expect(out.some((x) => /urgency/.test(x.text))).toBe(true);
  });
  it("never rewards a review", () => {
    expect(checkFlowEmail({ ...e, key: "thanks", body: "Leave a review and get 10% off with code THANKS10" }).some((x) => x.level === "error")).toBe(true);
    expect(checkFlowEmail({ ...e, key: "thanks", body: "Would you tell others what you think? It takes a minute." })).toEqual([]);
  });
  it("catches an offer nobody gave", () => {
    expect(checkFlowEmail({ ...e, key: "winback", body: "Come back for 15% off" }).some((x) => x.level === "error")).toBe(true);
    expect(checkFlowEmail({ ...e, key: "winback", body: "Come back for 15% off" }, "15% off").some((x) => x.level === "error")).toBe(false);
  });
  it("writes the timing", () => {
    const j = JSON.parse(flowJson("Tidewell", [e], { cart: 2 }));
    expect(j.emails).toHaveLength(4);
    expect(j.emails[1]).toMatchObject({ key: "cart", waitHours: 2, wait: "PT2H", files: { html: "2-cart.html" } });
    expect(j.emails[0].subject).toBe("Welcome to Tidewell");
    expect(waitText(0)).toBe("right away");
    expect(waitText(120)).toBe("5 days");
    expect(waitText(4)).toBe("4 hours");
  });
});

describe("the 90-day forecast", () => {
  const now = new Date("2026-12-07T12:00:00Z");
  const items = [
    { name: "Mug", price: 28, cost: 9, stock: 120, sold: 60 },
    { name: "Bowl", price: 34, cost: null, stock: 10, sold: 30 },
    { name: "Nothing sold", price: 10, cost: 2, stock: 5, sold: 0 },
  ];
  const sc = forecast90(items, FORECAST_DEFAULTS, now);
  it("has three paces", () => {
    expect(sc.map((x) => x.key)).toEqual(["slow", "base", "fast"]);
    expect(sc[0].units).toBeLessThan(sc[1].units);
    expect(sc[1].units).toBeLessThanOrEqual(sc[2].units);
  });
  it("orders a restock at the reorder point and pays for it that day", () => {
    const mug = sc[1].products.find((p) => p.name === "Mug")!;
    // 2 a day, reorder point 2 × (21 + 7) = 56: from 120 that's day 32
    expect(mug.perDay).toBe(2);
    expect(mug.orders[0]).toMatchObject({ day: 32, date: "2027-01-08", qty: 90, cash: 810, arrives: "2027-01-29" });
    expect(mug.outDay).toBeNull();
    expect(mug.units).toBe(180);
    expect(mug.revenue).toBe(5040);
    expect(mug.profit).toBe(3420);
  });
  it("counts sales missed when stock runs out", () => {
    const bowl = sc[1].products.find((p) => p.name === "Bowl")!;
    expect(bowl.orders[0].day).toBe(0);
    expect(bowl.orders[0].cash).toBeNull();
    expect(bowl.outDay).toBe(10);
    expect(bowl.lost).toBe(11);
    expect(sc[1].missing).toEqual(["Bowl"]);
  });
  it("leaves out products with no sales and keeps the money right", () => {
    expect(sc[1].products.map((p) => p.name)).toEqual(["Mug", "Bowl"]);
    expect(sc[1].products[0].orders.map((o) => o.day)).toEqual([32, 77]);
    expect(sc[1].restockCash).toBe(1620);
    // margin only over products with both price and cost
    expect(sc[1].margin).toBeCloseTo(3420 / 5040, 5);
    expect(sc[1].months.reduce((a, m) => a + m.restock, 0)).toBe(1620);
    expect(sc[1].cash).toHaveLength(90);
    // the lowest point is measured against today's cash: never below it here (day -1)
    expect(sc[1].low).toEqual({ day: -1, value: 0 });
    // nothing on the shelf: the first order is paid before anything sells
    const empty = forecast90([{ name: "A", price: 10, cost: 8, stock: 0, sold: 30 }], FORECAST_DEFAULTS, now)[1];
    // −360 on day 0; 18 days of sales (+180) before the second order (−360) on day 38
    expect(empty.cash[0]).toBe(-360);
    expect(empty.low).toEqual({ day: 38, value: -540 });
  });
  it("writes the tables", () => {
    const md = forecastMarkdown(sc, FORECAST_DEFAULTS);
    expect(md).toContain("| Today's pace |");
    expect(md).toContain("| 2027-01-08 | Mug | 90 | $810 | 2027-01-29 |");
    expect(md).toContain("No price or cost for Bowl");
    expect(md).toContain("never below today's cash");
  });
});
