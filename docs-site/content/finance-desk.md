# Finance Desk

Six people on floor 4 who do the money side of a small business. Attach your bank or payment export, tell them a little about the business, and you get a finance kit: every transaction sorted, a monthly report, your cash flow 13 weeks ahead, payment reminders and an invoice maker, your subscriptions, budget vs actual, a tax prep checklist with deadlines, and answers to questions about your own books.

They work behind the blue glass in the middle of floor 4, facing the **numbers screen**. While they work on your kit, the screen shows your real money in, money out and runway.

| | Role | What they do |
|---|---|---|
| **Evelyn** (lead) | Finance Lead | The month in one page: how it went, three things to do this week, what to cap next month |
| **Tomas** | Bookkeeper | Sorts the transactions the rules missed, and points out duplicates and odd charges |
| **Caleb** | Reports & KPIs | The monthly report: profit and loss, KPIs, in plain words |
| **Malik** | Cash Flow Analyst | Where the cash stands, the next 13 weeks, the runway and what would help |
| **Leila** | Invoices & Billing | Payment terms and three reminders: friendly, firm and final |
| **Greta** | Tax Prep | A checklist of records to keep and the usual deadlines for your region |

## Your numbers stay in your browser

- Your file is **read in your browser**, never uploaded. Every number (totals, months, categories, subscriptions, the forecast) is **worked out by code**, not guessed by the AI.
- The team only gets **totals, categories and merchant names with the numbers taken out** (no account numbers, card numbers or raw rows).
- The transactions stay in the result in this browser, and aren't copied to your account when you sign in. Delete the result and they're gone.
- Receipt photos (level 2) are sent to be read and aren't kept. They stay in the tab you added them in, for the accountant pack.
- An invoice you publish (level 2) is online for your client: only that invoice, never your transactions. Your client's email stays in this browser.

## Get a finance kit

1. Pick **Finance kit (Finance Desk)** as the output, or press **Get a finance kit from Finance Desk** on any of their profiles.
2. **Attach** your bank or payment export: a CSV or Excel file with a header row. Finance Desk finds the columns: a **Date**, a **Description** (or Details, Payee, Memo) and an **Amount** (or **Debit** and **Credit**). A **Balance** column is used for your cash today. Payment exports (like Stripe's) use the **Net** column, after fees.
3. Write a line about the business (optional), e.g. *"A two-person design studio in Denver, paid through Stripe."*

Up to 5,000 transactions at a time. Dates can be month-first or day-first, amounts can use commas or dots, and `(45.00)` counts as money out. Without a file, the team still writes the kit from what you type, and the number tools ask for a file.

## The eight tools

Under the kit:

1. **Ledger.** Every transaction with its category. Change one and every line from the same merchant follows; your changes win. **Download the workbook** (.xlsx) with the ledger, months, categories and subscriptions.
2. **Report.** Income, expenses and net by month, with a chart. **Download the report** as a PDF.
3. **Cash flow.** Your balance 13 weeks ahead at your average month, with sliders: sales up or down, costs up or down, a one-off payment in a week of your choice, and the cash you start with. It shows the runway and the first week the balance would go below zero.
4. **Invoices.** Fill in who it's for and the lines, and **download the invoice** as a PDF, with Leila's payment terms. Her three reminders are there to copy.
5. **Subscriptions.** Charges that come back every month at about the same amount. Tick the ones you'd stop to see what you'd keep in a year. Possible duplicate charges are listed too.
6. **Budget.** Each category against a budget that starts at your average month. Change any amount and pick the month.
7. **Tax.** Greta's checklist, and the deadlines as a calendar file (.ics). Preparation, not tax advice: confirm with an accountant.
8. **Ask the books.** Ask a question like *"How much did I spend on software in March?"*. It's turned into a search that runs on your own numbers, and the answer shows the transactions it used. The team never sees an amount. Each question uses one chat message.

## Level 2: books an accountant can close

Under the eight tools, five more take the kit from a report to books you can hand over at the month's end. They're marked **L2**.

| Tool | Who | What you get | Uses |
|---|---|---|---|
| **Invoices clients can pay** | Leila | Publish the invoice as a page your client opens. Its **Pay now** button goes to your own checkout: Stripe Payment Links, Gumroad, Shopify, PayPal, Lemon Squeezy, Ko-fi, Square, Paddle, Etsy or Payhip, and only those (checked by code). **We never take payments.** Each invoice shows **sent**, **viewed**, **paid** or **late** (with the days), worked out by code from the due date, when the page was opened and when you mark it paid. Leila says which reminder to send and when: friendly 3 days after the due date, firm after 14, final after 30, filled in with the client, amount and link. Email it, copy it, or put every reminder in your calendar (.ics). Mark it paid and the reminders stop. A page stays online for 120 days and you can take it offline any time. | One publish |
| **Receipts** | Tomas | Add photos of receipts (JPG, PNG or WebP, 6 at a time, up to 60 a kit). Tomas reads the date, the shop, the total and the tax; you can fix the date, shop and total. Code finds the bank line each receipt belongs to: the same amount within 5 days, or a tip, a rounding or a late posting from the same shop. **Costs without a receipt** lists every expense of 75 or more that still needs one (transfers, refunds, taxes, payroll and bank fees are left out). | Part of the kit |
| **Several accounts** | Tomas | Add the export of each account (checking, savings, the card, Stripe or PayPal), up to 6, in the kit's currency. Each file is read in your browser. Money that leaves one account and arrives in another (the same amount within 4 days) is a **transfer**: it's left out of income and expenses, so nothing counts twice. Say **not a transfer** and the pair is undone. | Nothing |
| **Month close** | Evelyn | Pick a month. Code compares it with the month before: income, expenses and net, the categories that moved, merchants paid for the first time, recurring charges that changed price or didn't come, duplicates, transfers, receipts matched and missing, and invoices paid or late. Then Evelyn reads it: how the month went, what to check before you close, and the number to watch. **Month close (PDF)**, and a monthly reminder for your calendar on the day you pick. | Part of the kit |
| **Accountant pack** | Evelyn | One ZIP with what an accountant asks for: the ledger (CSV and .xlsx), profit and loss (CSV and PDF), receipts.csv with the photos, missing-receipts.csv, transfers.csv, invoices.csv, the tax checklist, your month closes and a README. Plus bank import files for **QuickBooks Online** and **Xero**, with dates in your region's order. Code checks each one before you download it: the columns, every date, every amount, a description on every line, and no cell that starts like a spreadsheet formula. | Nothing |

"Part of the kit" means it uses the kit's own session: it lasts 3 hours after the kit is made and covers your receipt reads and month closes. After that, ask the desk for a new kit with your file attached. To close a new month in the same kit, add the month's bank file under [Your month](/your-month): it opens a new session for the kit.

## Work from other desks

Other desks can send Finance Desk what they made: a new hire's pay from People Desk, pre-orders from Commerce Desk, what your contracts say you pay from Legal Desk, Data Desk's sales forecast (it stands in for your usual income in the weeks it covers) and an event's budget from Events Desk. It waits under **From other desks** at the top of the kit until you add it; planned money is drawn into the **Cash flow** on its own dates. In the **Report** tab, **Send the books to Data Desk** gives Tariq one row per transaction (no descriptions, no transfers between your accounts) to read like data. See [Handoffs](/handoffs).

## Limits

One finance kit a day on the free plan (more for [holders](/holders)). See [Free limits](/limits).

Everything Finance Desk writes is general information, not tax, legal or investment advice.
