# Data Desk

Six people on floor 5 who read a spreadsheet for you. Drop in any CSV or Excel file and you get a data kit: the file tidied, the numbers that matter, charts picked for the questions you'd ask, this week against last week in plain words, answers to your own questions, and a dashboard to share with a link.

Your file never leaves your browser. It's read, tidied and added up there, in code. The team only sees column names, totals and counts, never a row, and columns that look personal (names, emails, phone numbers, addresses) aren't sent at all.

They're floor 5's third room, at the west end next to Podcast Studio, behind blue glass, everyone facing the glass and its door.

| | Role | What they do |
|---|---|---|
| **Marlow** (lead) | Data Lead | What the file is, what the numbers say, and what to do next |
| **Dorian** | Data Cleaning | Blank rows, duplicates, numbers written as text, dates written several ways, stray spaces, one value spelled several ways |
| **Anya** | Charts | The chart that answers each question |
| **Rhea** | Dashboards | The one page you share, and updating it with a newer file |
| **Tariq** | Ask the Data | Your questions in plain words, answered from your rows |
| **Oona** | Weekly Report | The latest week (or month) against the one before, and the monthly report |

## Make a data kit

1. Attach a CSV or Excel file (the paperclip) and pick **Data kit** in the menu next to it, or pick **Data kit (Data Desk)** as the output first, or press **Get a data kit from Data Desk** on any of their profiles.
2. Say what you want to know, if you like. e.g. *"Which products are growing, and what should we push next month?"*
3. Jason takes the lift up to floor 5. Dorian tidies the file, Marlow reads the totals, Anya draws the charts, Oona compares the weeks, Tariq counts who came back, Dorian flags the odd days, Marlow works out the forecast, Oona writes the month's report and Rhea lays out the dashboard. Marlow brings the kit down to Jason.

## Every number comes from your file

The charts, the headline numbers, the week-against-week table, the month, the customers who came back, the forecast, the odd days and the answers to your questions are all worked out in code from your rows. What the team writes is checked too: a sentence with a number that isn't in the file's figures is taken out before you see it.

## The kit

- **Overview:** the headline numbers (rows, the total and the average of the main column, the dates, the latest week), what the file is, what it says, and what to do next.
- **Charts:** four to eight charts, each with a line on what to look for.
- **Ask:** ask in your own words, like *"Which region sold the most in November?"* Tariq turns it into a query, and it runs on your rows in your browser. You get the answer, a chart, and **Show the rows** to see exactly which rows it came from.
- **This week:** the latest 7 days in the file against the 7 before (or the latest month against the one before, when the file has a row a month), with what went up, what went down and the biggest moves, and Oona's note.
- **The month** (the tab is named after it, like *November 2026*): the latest whole month in the file against the one before, the split by one column, the best day, new customers and customers back again, and Oona's notes and what to do next. **Report (PDF)** and **Slides (PowerPoint)** download the monthly report: the notes, every figure, and the charts (the slides use real PowerPoint charts you can edit). After a join, **New notes from Oona** writes them again. Once the next month ends, add its sales file under [Your month](/your-month) and Oona makes the report for it.
- **Customers:** when the file has a column that says who bought (an email or a customer ID), how many customers there are, how many came back (bought on two or more days), what share of the money they brought, and a table by the month each customer first bought: the share who bought again 1 to 5 months later. A month the file ends part-way through isn't counted yet. The best customers are listed by name here, in your browser only: the team only ever sees how many.
- **Forecast:** the next 30 and 90 days, each with a likely low and high. It's worked out in code from up to 120 days: the trend plus the usual pattern for each weekday, with the trend eased off further out, and the odd days left out so one big day doesn't bend it. The range would have held about 8 days in 10 in the past: a guide, not a promise. It needs at least four weeks of dates.
- **Odd days:** each day set against the same weekday in the four weeks either side of it. Days far outside the usual (or with almost nothing, or three times as much) are ringed, with what stood out on them (like *Gift Box was 91% of it, usually 11%*) and **Show the rows** behind each one.
- **Join:** add a second file that shares a column with this one, like a customer list next to the orders. Dorian suggests the matching columns, shows how many rows would match, and joins them in your browser. Every tab then works on both files: the charts get one by each new group (like *Revenue by Plan*), and you can ask Tariq about the new columns. The second file's personal columns stay in your browser too.
- **Clean file:** what Dorian fixed, what each column holds, and the tidy file as a CSV.
- **Dashboard:** pick the charts and **Publish the dashboard**. It goes up at `agentfloor.works/d/<id>` with the headline numbers, the charts' totals and Marlow's lines: never a row. Next week, press **Newer file…**: the same charts run on it in your browser and the page updates.
- **Kit:** everything as a ZIP (what it says, the tidy CSV, each chart as a picture and its numbers, the weekly note, the monthly report as a PDF, slides and Markdown, customers who came back and the best customers, the forecast day by day and the odd days as CSVs), and **Take the dashboard down**.

## Passing work on floor 5

**Send to Podcast Studio** under the monthly report turns it into a short episode, and **Send the guest list to Events Desk** under **Customers** makes your best 10, 20 or 30 the guests of a thank-you night (the emails stay in your browser). On **Forecast**, when the figure is money, **Send the forecast to Finance Desk** puts each of the next 13 weeks into Malik's cash flow, in place of the usual income. Events Desk can send you a whole event series, Podcast Studio a show's listens and Finance Desk the books: they wait above the task box when you pick Data Desk. See [Handoffs](/handoffs).

## Keys and how long things stay up

The dashboard's key is kept in your browser: it's what updates the page and takes it down. Our server keeps only a hash of it. A dashboard is deleted **90 days after its last update**. Anyone can report a dashboard; one reported by three people is hidden until it has been checked.

Check the chart labels before you publish: a group's name (a product, a region) is shown as it is in your file.

## Limits

One data kit a day for free (verified holders get more), as part of the [free limits](/limits), with up to 5,000 rows. Questions afterwards use the same kit for six hours. Publishing the dashboard uses one of the day's publishes.
