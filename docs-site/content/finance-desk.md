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
- The transactions stay in the result in this browser. Delete the result and they're gone.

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

## Limits

One finance kit a day on the free plan (more for [holders](/holders)). See [Free limits](/limits).

Everything Finance Desk writes is general information, not tax, legal or investment advice.
