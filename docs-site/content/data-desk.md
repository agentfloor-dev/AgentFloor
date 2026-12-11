# Data Desk

Six people on floor 5 who read a spreadsheet for you. Drop in any CSV or Excel file and you get a data kit: the file tidied, the numbers that matter, charts picked for the questions you'd ask, this week against last week in plain words, answers to your own questions, and a dashboard to share with a link.

Your file never leaves your browser. It's read, tidied and added up there, in code. The team only sees column names, totals and counts, never a row, and columns that look personal (names, emails, phone numbers, addresses) aren't sent at all.

They're floor 5's third room, along the front across the corridor from Podcast Studio, behind blue glass, everyone facing the glass and its door.

| | Role | What they do |
|---|---|---|
| **Marlow** (lead) | Data Lead | What the file is, what the numbers say, and what to do next |
| **Dorian** | Data Cleaning | Blank rows, duplicates, numbers written as text, dates written several ways, stray spaces, one value spelled several ways |
| **Anya** | Charts | The chart that answers each question |
| **Rhea** | Dashboards | The one page you share, and updating it with a newer file |
| **Tariq** | Ask the Data | Your questions in plain words, answered from your rows |
| **Oona** | Weekly Report | The latest week (or month) against the one before |

## Make a data kit

1. Attach a CSV or Excel file (the paperclip) and pick **Data kit** in the menu next to it, or pick **Data kit (Data Desk)** as the output first, or press **Get a data kit from Data Desk** on any of their profiles.
2. Say what you want to know, if you like. e.g. *"Which products are growing, and what should we push next month?"*
3. Jason takes the lift up to floor 5. Dorian tidies the file, Marlow reads the totals, Anya draws the charts, Oona compares the weeks and Rhea lays out the dashboard. Marlow brings the kit down to Jason.

## Every number comes from your file

The charts, the headline numbers, the week-against-week table and the answers to your questions are all worked out in code from your rows. What the team writes is checked too: a sentence with a number that isn't in the file's figures is taken out before you see it.

## The kit

- **Overview:** the headline numbers (rows, the total and the average of the main column, the dates, the latest week), what the file is, what it says, and what to do next.
- **Charts:** four to eight charts, each with a line on what to look for.
- **Ask:** ask in your own words, like *"Which region sold the most in November?"* Tariq turns it into a query, and it runs on your rows in your browser. You get the answer, a chart, and **Show the rows** to see exactly which rows it came from.
- **This week:** the latest 7 days in the file against the 7 before (or the latest month against the one before, when the file has a row a month), with what went up, what went down and the biggest moves, and Oona's note.
- **Clean file:** what Dorian fixed, what each column holds, and the tidy file as a CSV.
- **Dashboard:** pick the charts and **Publish the dashboard**. It goes up at `agentfloor.works/d/<id>` with the headline numbers, the charts' totals and Marlow's lines: never a row. Next week, press **Newer file…**: the same charts run on it in your browser and the page updates.
- **Kit:** everything as a ZIP (what it says, the tidy CSV, each chart as a picture and its numbers, the weekly note), and **Take the dashboard down**.

## Keys and how long things stay up

The dashboard's key is kept in your browser: it's what updates the page and takes it down. Our server keeps only a hash of it. A dashboard is deleted **90 days after its last update**. Anyone can report a dashboard; one reported by three people is hidden until it has been checked.

Check the chart labels before you publish: a group's name (a product, a region) is shown as it is in your file.

## Limits

One data kit a day for free (verified holders get more), as part of the [free limits](/limits), with up to 5,000 rows. Questions afterwards use the same kit for six hours. Publishing the dashboard uses one of the day's publishes.
