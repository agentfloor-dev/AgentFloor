import { describe, expect, it } from "vitest";
import { appCollects, collectsCount, collectsLine, costOf, coverLook, ideaLine, launchEventDraft, moneyOf, orderDay, ordersCsv, privacyDraft, shopOrders, trailerDoc, trailerDraft, type ShopOrders } from "./floorsup";
import { ROUTES } from "./handoff";

const ok = (s: ShopOrders | { error: string }): ShopOrders => {
  if ("error" in s) throw new Error(s.error);
  return s;
};

describe("reading an order export", () => {
  it("reads days and money the way exports write them", () => {
    expect(orderDay("2026-11-03 10:15:00 -0500")).toBe("2026-11-03");
    expect(orderDay("11/03/2026")).toBe("2026-11-03");
    expect(orderDay("23/11/2026")).toBe("2026-11-23");
    expect(orderDay("3 Nov 2026")).toBe("2026-11-03");
    expect(orderDay("Nov 3, 2026")).toBe("2026-11-03");
    expect(orderDay("2026-02-30")).toBe("");
    expect(moneyOf("$1,234.50")).toBe(1234.5);
    expect(moneyOf("1.234,50 €")).toBe(1234.5);
    expect(moneyOf("(12.00)")).toBe(-12);
    expect(moneyOf("")).toBeNull();
  });

  it("reads a Shopify export: one row per item, order fields carried down, cancelled and refunded left out", () => {
    const raw = [
      ["Name", "Email", "Financial Status", "Created at", "Lineitem quantity", "Lineitem name", "Lineitem price", "Total", "Source"],
      ["#1001", "Ana@Example.com", "paid", "2026-11-02 09:00:00 -0500", "2", "Ethiopia 250g", "18.00", "51.00", "web"],
      ["#1001", "", "", "", "1", "Gift Box", "15.00", "", ""],
      ["#1002", "ben@example.com", "refunded", "2026-11-03 10:00:00 -0500", "1", "Ethiopia 250g", "18.00", "18.00", "web"],
      ["#1003", "ana@example.com", "paid", "2026-11-20 11:00:00 -0500", "1", "Gift Box", "15.00", "15.00", "pos"],
    ];
    const s = ok(shopOrders(raw, { items: [{ name: "Ethiopia 250G", price: 18, cost: 6.5, stock: null, sold: null }] }));
    expect(s.rows.map((r) => [r.date, r.order, r.product, r.qty, r.revenue, r.cost, r.email, r.channel])).toEqual([
      ["2026-11-02", "#1001", "Ethiopia 250g", 2, 36, 13, "ana@example.com", "web"],
      ["2026-11-02", "#1001", "Gift Box", 1, 15, null, "ana@example.com", "web"],
      ["2026-11-20", "#1003", "Gift Box", 1, 15, null, "ana@example.com", "pos"],
    ]);
    expect(s.orders).toBe(2);
    expect(s.customers).toBe(1);
    expect(s.skipped).toBe(1);
    expect(s.revenue).toBe(66);
    expect(s.costed).toBe(1);
    expect(s.channels).toEqual(["web", "pos"]);
    expect(s.missing).toEqual([]);
  });

  it("counts an order's total once when the export has no line prices", () => {
    const raw = [
      ["Order Number", "Order Date", "Order Total", "Item Name"],
      ["55", "11/04/2026", "$40.00", "Mug"],
      ["55", "", "", "Tote"],
      ["56", "11/05/2026", "$12.00", "Mug"],
    ];
    const s = ok(shopOrders(raw));
    expect(s.rows.map((r) => [r.order, r.date, r.revenue])).toEqual([
      ["55", "2026-11-04", 40],
      ["56", "2026-11-05", 12],
    ]);
    // the second line of order 55 has no money of its own
    expect(s.skipped).toBe(1);
    expect(s.missing).toEqual(["email", "qty", "channel"]);
  });

  it("adds up the same product twice in one order, and writes money with the export's currency", () => {
    const raw = [
      ["Name", "Created at", "Lineitem quantity", "Lineitem name", "Lineitem price", "Currency"],
      ["#7", "2026-11-02", "1", "Mug", "10.00", "USD"],
      ["#7", "", "2", "Mug", "10.00", ""],
      ["#8", "2026-11-03", "1", "Mug", "10.00", "USD"],
    ];
    const s = ok(shopOrders(raw, { items: [{ name: "Mug", price: 10, cost: 4, stock: null, sold: null }] }));
    expect(s.rows.map((r) => [r.order, r.qty, r.revenue, r.cost])).toEqual([
      ["#7", 3, 30, 12],
      ["#8", 1, 10, 4],
    ]);
    expect(s.symbol).toBe("$");
    expect(ordersCsv(s).text.split("\n")[1]).toBe("2026-11-02,#7,Shop,Mug,3,$30.00,$12.00,$18.00");
    const euro = ok(shopOrders([["Date", "Item", "Line total"], ["2026-11-02", "Mug", "€12,00"]]));
    expect(euro.symbol).toBe("€");
    expect(ok(shopOrders([["Date", "Item", "Line total"], ["2026-11-02", "Mug", "12.00"]])).symbol).toBe("");
  });

  it("says what it couldn't find", () => {
    expect(shopOrders([["Product", "Stock"], ["Mug", "3"]])).toHaveProperty("error");
  });

  it("matches a product's cost by name, or the one name that contains it", () => {
    const items = [{ name: "Gift Box", price: 30, cost: 12, stock: null, sold: null }, { name: "Ethiopia 250g", price: 18, cost: 6, stock: null, sold: null }];
    expect(costOf(items, "gift box")).toBe(12);
    expect(costOf(items, "Ethiopia 250g - Whole bean")).toBe(6);
    expect(costOf(items, "Kenya 250g")).toBeNull();
  });

  it("writes the CSV with cost and profit only when costed, and keeps the newest rows that fit", () => {
    const raw = [["Created at", "Lineitem name", "Lineitem quantity", "Lineitem price", "Email"], ...Array.from({ length: 40 }, (_, i) => [`2026-11-${String((i % 28) + 1).padStart(2, "0")}`, "Mug", "1", "10", `c${i}@x.com`])];
    const plain = ok(shopOrders(raw));
    expect(ordersCsv(plain).text.split("\n")[0]).toBe("Order date,Order,Channel,Product,Qty,Revenue,Customer email");
    const costed = ok(shopOrders(raw, { items: [{ name: "Mug", price: 10, cost: 4, stock: null, sold: null }] }));
    const csv = ordersCsv(costed);
    expect(csv.text.split("\n")[0]).toBe("Order date,Order,Channel,Product,Qty,Revenue,Cost,Profit,Customer email");
    expect(csv.text.split("\n")[1]).toMatch(/,Mug,1,10,4,6,c\d+@x\.com$/);
    const cut = ordersCsv(costed, 400);
    expect(cut.cut).toBeGreaterThan(0);
    expect(cut.text.length).toBeLessThanOrEqual(400);
    expect(cut.text.trim().split("\n").pop()).toContain("2026-11-28");
  });
});

describe("the other three handoffs", () => {
  it("routes each from floors 1 and 2 to the desk that takes it", () => {
    expect(ROUTES.orders).toMatchObject({ from: "commerce", to: "data", by: "owen", for: "dorian" });
    expect(ROUTES["launch-event"]).toMatchObject({ from: "launch", to: "events", by: "marcus", for: "sloane" });
    expect(ROUTES.trailer).toMatchObject({ from: "creative", to: "podcast", by: "dante", for: "quinn" });
    expect(ROUTES.privacy).toMatchObject({ from: "app", to: "legal", by: "clara", for: "lorenzo" });
  });

  it("makes launch day an event brief with the day and time", () => {
    const d = launchEventDraft({ product: "Simmer", tagline: "Dinner, decided", date: "2027-01-12", time: "09:00", tz: "America/New_York", ph: true, hn: false, waitlist: true });
    expect(d).toContain("An online launch event for Simmer (“Dinner, decided”) on Tuesday, January 12, 2027, starting at 09:00 (America/New_York)");
    expect(d).toContain("on Product Hunt");
    expect(d).toContain("waitlist");
    expect(launchEventDraft({ product: "X", date: "", time: "", tz: "UTC", ph: false, hn: false, waitlist: false })).toContain("on launch day, the day it launches.");
  });

  it("turns the idea and script into a trailer brief, with the cover's look", () => {
    const doc = trailerDoc({ idea: "Why coffee tastes different at home", concept: "## Hook\n\n**Your beans** are fine.", script: "# Script\n\n- [0:00] Line one" });
    expect(doc).toContain("Concept and hook (Dante)\n\nHook\n\nYour beans are fine.");
    expect(doc).toContain("Script (Hazel)\n\nScript\n\n- [0:00] Line one");
    const d = trailerDraft({ show: "The Proof Drawer", idea: "Why coffee tastes different at home", look: "Warm flat-lay, 16:9 widescreen composition. Kraft paper, orange accents." });
    expect(d).toContain("A short trailer episode for the podcast “The Proof Drawer”, about two minutes, made from Creative Studio's idea and script (attached): Why coffee tastes different at home. Open with the hook");
    expect(d).toContain("Paint the cover square, in the look of Creative Studio's lead thumbnail: Warm flat-lay. Kraft paper, orange accents.");
    expect(ideaLine("**Platform:** Reels\n\n**The idea:** A roast date tells you how *fresh* it is.", "brief")).toBe("A roast date tells you how fresh it is.");
    expect(ideaLine("## Concept", "The brief")).toBe("The brief");
    const long = coverLook(`${"A calm scene with soft light. ".repeat(20)}End`);
    expect(long.length).toBeLessThanOrEqual(400);
    expect(long.endsWith("light.")).toBe(true);
    expect(trailerDraft({ show: "S", idea: "i" })).not.toContain("cover");
  });

  it("reads what an app collects from its code, and only that", () => {
    const html = `<form><input type="email" name="email"><input type="password"><textarea></textarea></form>
<script>localStorage.setItem("x",1); fetch("https://api.openweathermap.org/data"); navigator.geolocation.getCurrentPosition(()=>{});</script>
<link href="https://fonts.googleapis.com/css2?family=Inter">`;
    const c = appCollects(html, [{ path: "backend/schema.sql", content: "CREATE TABLE IF NOT EXISTS users (id int);\ncreate table notes (id int);" }, { path: "src/login.ts", content: "// log in, then sign up" }]);
    expect(c.fields).toEqual(["email address", "password", "longer text people write (notes, messages)"]);
    expect(c.storage).toEqual(["in the browser (localStorage)", "in a database on the server"]);
    expect(c.hosts).toEqual(["api.openweathermap.org"]);
    expect(c.extras).toEqual(["the device's location", "accounts (sign up and log in)"]);
    expect(c.tables).toEqual(["users", "notes"]);
    const d = privacyDraft({ app: "Fernway", pitch: "A plant care app.", audience: "people with houseplants", c });
    expect(d).toContain("A privacy policy and terms of use for the app “Fernway”: A plant care app. It's for people with houseplants.");
    expect(privacyDraft({ app: "F", audience: "Busy home cooks", c })).toContain("It's for busy home cooks.");
    expect(collectsLine(c)).toBe("people enter email address, password, longer text people write (notes, messages); kept in the browser and in a database on the server (2 tables); uses the device's location, accounts (sign up and log in); talks to 1 outside service");
    expect(d).toContain("Services it talks to: api.openweathermap.org.");
    const none = appCollects("<h1>Hello</h1>");
    expect(collectsCount(none)).toBe(0);
    expect(privacyDraft({ app: "Hi", c: none })).toContain("People enter no personal details in forms.");
  });
});
