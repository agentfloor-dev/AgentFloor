import { describe, expect, it } from "vitest";
import { helpCenterHtml, inboxMarkdown, parseArticles, parseInbox, scrub, ticketsCsv } from "./supportdesk";

describe("Support Desk", () => {
  it("keeps good help articles only", () => {
    const a = parseArticles(JSON.stringify({ articles: [{ title: "Where is my order?", category: "Orders", body: "Orders ship within [2 days]. You get a tracking link by email." }, { title: "x", body: "too short" }] }));
    expect(a).toHaveLength(1);
    expect(a[0].category).toBe("Orders");
  });
  it("sorts the inbox urgent first and removes personal details", () => {
    const { tickets, macros } = parseInbox(
      JSON.stringify({
        tickets: [
          { from: "Sam", summary: "Asks about sizes", topic: "Sizing", urgency: "low", mood: "happy", reply: "Thanks Sam, our size guide is here: [link]." },
          { from: "Ana", summary: "Charged twice, write to ana@mail.example", topic: "Billing", urgency: "URGENT", mood: "upset", reply: "So sorry Ana. Call us on +1 555 123 4567 and we'll refund it today." },
        ],
        macros: [{ name: "Shipping times", when: "Asked when it arrives", body: "Orders arrive in [3 to 5 days]." }],
      }),
    );
    expect(tickets.map((t) => t.urgency)).toEqual(["urgent", "low"]);
    expect(tickets[0].summary).not.toContain("@");
    expect(tickets[0].reply).not.toContain("555");
    expect(macros).toHaveLength(1);
    expect(inboxMarkdown(tickets, macros)).toContain("### Reply templates");
    expect(ticketsCsv(tickets).split("\n")).toHaveLength(3);
    expect(scrub("mail me at a@b.co")).toBe("mail me at [removed]");
  });
  it("writes a help center page with the articles escaped", () => {
    const html = helpCenterHtml("Mug <Shop>", [{ title: "Returns?", category: "Orders", body: "Within <b>30</b> days." }]);
    expect(html).toContain("Mug &lt;Shop&gt;");
    expect(html).toContain("&lt;b&gt;30&lt;/b&gt;");
    expect(html).toContain('type="search"');
  });
});
