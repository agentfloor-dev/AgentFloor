import { describe, expect, it } from "vitest";
import { articlePassages, csvRows, gapQuestions, helpEmbed, helpStamp, importContext, importMessages, newArticles, weekStats, type HelpQuestion } from "./helpdesk";
import { parseInbox, ticketsCsv } from "./supportdesk";
import { pickSources } from "./agentplus";

describe("inbox import", () => {
  it("reads a CSV with quotes, line breaks and a message column", () => {
    const csv = 'id,subject,message,email\n1,Late order,"Hi, my order is late.\nCan you check?",a@b.com\n2,Refund,"I want a ""refund"" please",c@d.com\n';
    expect(csvRows(csv)).toHaveLength(3);
    const msgs = importMessages(csv, true);
    expect(msgs).toEqual(["Late order: Hi, my order is late.\nCan you check?", 'Refund: I want a "refund" please']);
  });
  it("picks the longest column when no column is named", () => {
    const msgs = importMessages("a1;Where is my parcel, it has been two weeks\na2;Do you ship to Spain or only inside the US?", true);
    expect(msgs).toEqual(["Where is my parcel, it has been two weeks", "Do you ship to Spain or only inside the US?"]);
  });
  it("splits pasted text by blank lines or ---, and removes emails and phone numbers", () => {
    const msgs = importMessages("Hola, ¿puedo cambiar el color? Escríbeme a ana@mail.com\n\n---\n\nCall me on +1 415 555 0199 about my refund\n\nok", false);
    expect(msgs).toEqual(["Hola, ¿puedo cambiar el color? Escríbeme a [removed]", "Call me on [removed] about my refund"]);
    expect(importContext(msgs)).toContain("Message 2:\nCall me on [removed]");
  });
});

describe("Ruby's languages", () => {
  it("keeps the customer's language and the gist", () => {
    const { tickets } = parseInbox(JSON.stringify({ tickets: [{ from: "Customer 1", summary: "Wants to swap colors", topic: "Orders", urgency: "normal", mood: "neutral", lang: "Spanish", reply: "¡Claro! Podemos cambiarlo antes del envío.", gist: "Sure, we can swap it before it ships." }], macros: [] }));
    expect(tickets[0].lang).toBe("Spanish");
    expect(tickets[0].gist).toContain("swap");
    expect(ticketsCsv(tickets)).toContain('"Spanish"');
  });
});

describe("the bubble's articles", () => {
  const articles = [
    { title: "Can I return a broken mug?", category: "Returns", body: "Send a photo within 7 days and we send a new one free." },
    { title: "How long does shipping take?", category: "Shipping", body: "Orders leave within 2 business days." },
  ];
  it("finds the article a question needs and cites it by title", () => {
    const s = pickSources(articlePassages(articles), "my mug arrived broken, can I return it?");
    expect(s[0].doc).toBe("Can I return a broken mug?");
  });
  it("stamps what is online", () => {
    expect(helpStamp({ business: "Mug & Co.", articles })).toBe(helpStamp({ business: "Mug & Co.", articles: [...articles] }));
    expect(helpStamp({ business: "Mug & Co.", articles })).not.toBe(helpStamp({ business: "Mug & Co.", articles: articles.slice(1) }));
    expect(helpEmbed("https://agentfloor.works", "mug-co")).toBe('<script src="https://agentfloor.works/help.js" data-help="mug-co" async></script>');
  });
  it("keeps only articles the help center doesn't have", () => {
    expect(newArticles([{ title: "can I return a broken mug", category: "Returns", body: "x".repeat(40) }, { title: "Do you gift wrap?", category: "Orders", body: "x".repeat(40) }], articles).map((a) => a.title)).toEqual(["Do you gift wrap?"]);
  });
});

describe("the week in numbers", () => {
  const now = 1_800_000_000;
  const rows: HelpQuestion[] = [
    { q: "Do you gift wrap?", answered: false, stars: null, at: now - 100 },
    { q: "do you GIFT wrap", answered: false, stars: 2, at: now - 50 },
    { q: "Shipping time?", answered: true, stars: 5, at: now - 200 },
    { q: "Returns?", answered: true, stars: 2, at: now - 300 },
    { q: "Old one", answered: false, stars: null, at: now - 9 * 86400 },
  ];
  it("counts the last 7 days", () => {
    expect(weekStats(rows, now, 12, true)).toEqual({ online: true, questions: 4, answered: 2, rated: 3, helpful: 1, stars: 3, total: 12 });
  });
  it("lists what Otto should write about, newest first, without repeats", () => {
    expect(gapQuestions(rows)).toEqual(["do you GIFT wrap", "Returns?", "Old one"]);
  });
});

describe("level 2 helpers", () => {
  it("guesses the business's name", async () => {
    const { guessBusiness } = await import("./helpdesk");
    expect(guessBusiness("Customer support for Mug & Co., our small online shop…")).toBe("Mug & Co.");
    expect(guessBusiness("Set up support for our yoga studio")).toBe("yoga studio");
    expect(guessBusiness("Lumen Candles")).toBe("Lumen Candles");
  });
  it("sends a small help center whole, and reads two-digit citations", async () => {
    const { helpSources, citedArticles } = await import("./helpdesk");
    const list = Array.from({ length: 12 }, (_, i) => ({ title: `Q${i + 1}?`, category: "General", body: "An answer." }));
    const s = helpSources(list, "¿Mi taza llegó rota?");
    expect(s).toHaveLength(12);
    expect(citedArticles("See [12] and [3].", s).map((c) => c.doc)).toEqual(["Q3?", "Q12?"]);
  });
});
