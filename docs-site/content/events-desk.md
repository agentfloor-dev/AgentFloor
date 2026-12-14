# Events Desk

Six people on floor 5 who plan your meetup, workshop, launch party or team day, and help you run it. Tell them about your event and you get an event kit: the plan with a run of show, an event page with real RSVPs, the invite and the reminder, name badges, the budget and who to book, and the thank-you with a feedback form.

**Level 2:** they help you run the night too. Every RSVP gets a ticket with a QR code that you scan at the door with your phone's camera; the venue's screen shows what's on now and next, the Wi-Fi and the room's top question; guests ask questions from their phones and vote them up; a monthly series publishes the next event in one press and shows your regulars; the recap is worked out in code, as a PDF, and goes to Podcast Studio and Data Desk; and the whole event comes down as one ZIP.

They're floor 5's second room, on the east side next to Podcast Studio, behind lilac glass, everyone facing the front glass and its door. The **event board** on the back wall shows the event being planned, how many days to go and the parts of the plan as they're done.

| | Role | What they do |
|---|---|---|
| **Sloane** (lead) | Events Lead | The plan: what a guest should leave with, the format, the date, the agenda |
| **Remy** | Run of Show | Every minute of the day, from set-up to pack-down, with what to do when something runs late |
| **Juno** | Invites & RSVPs | The event page, the invite and the reminder |
| **Ivy** | Guests & Check-in | The guest list, check-in at the door and the name badges |
| **Nico** | Budget & Suppliers | The budget per guest, and what to ask each supplier |
| **Esme** | Follow-up | The thank-you and the feedback questions |

## Make an event kit

1. Pick **Event kit (Events Desk)** as the output, or press **Get an event kit from Events Desk** on any of their profiles.
2. Say what, for whom, when and where. e.g. *"A meetup for 40 indie game makers in Austin on a Thursday evening in January, with two short talks and pizza."*
3. Jason takes the lift up to floor 5. Sloane plans it and Remy times the run of show; Juno, Nico and Esme write what goes out. Sloane brings the kit down to Jason.

Where a detail isn't known (the venue, a speaker's name, the address), the team leaves a **[placeholder]** instead of making it up.

## The kit

- **Plan:** the agenda guests see, the run of show for your team, and the checklist from a few weeks before to the day after.
- **Event page:** check the name, date, times, place, number of places and the words, then **Publish the event page**. It goes up at `agentfloor.works/ev/<id>` with the agenda, the questions and an **RSVP form**. Guests type their name and email, and tick a box to share them with you, for this event only. When the event is full, new RSVPs join a waitlist, and if someone cancels, the first on the waitlist gets the place. Guests get an "add to calendar" link and a link to cancel. Edit the page any time.
- **Guests:** who's going and who's on the waitlist, with their notes (dietary needs, access, questions), a search box and a tick to **check people in at the door**, and a CSV for your email tool.
- **Invites:** the invite and the reminder for the day before, with the page's link filled in, and the calendar file (.ics).
- **Badges:** name badges, eight to an A4 page, with your guests' names (or blank ones to fill in by hand).
- **Budget:** Nico's lines with typical prices (estimates, not quotes), the total and the cost per guest worked out in code, and what to ask each supplier.
- **Follow-up:** the thank-you for the day after, with the link to the event's **feedback form**, and what people answered: the average for each rating and the written answers. The form doesn't ask for names.
- **Kit:** everything as a ZIP (the plan, the run of show, the checklist and the budget as spreadsheets, the emails, the calendar file, the guest list and the feedback), and **Take the event page down**.

## Level 2: the night itself

- **Tickets at the door.** Every guest who RSVPs gets a ticket page with a QR code and a short code like `K7P4-QX2M` (the confirmation links to it). On **Guests**, press **Scan tickets at the door**: your phone's camera reads the code and says *in*, *already in*, *on the waitlist* or *not a ticket for this event*, with how many are inside. **Door link for another phone** opens the same scanner on a helper's phone (the link holds the event's key, so only give it to people on your door). No camera? Type the code.
- **The live screen.** `agentfloor.works/ev/<id>/live` is made for the venue's TV or projector: what's on now and until when, what's next and how soon, the Wi-Fi, how many are checked in, the agenda with the current item lit, and a QR code (to RSVP before the day, to ask a question during it, to give feedback after). It works it out from the agenda in the event's time zone (set it and the Wi-Fi on **Event page**; the screen is public like the page, so use a guest network) and reloads every 20 seconds. On **Live**, **Preview** shows it as it will look at a time you pick, for a rehearsal.
- **The room's questions.** Guests open `/ev/<id>/ask` (the screen shows its QR), ask without a name and vote up what they want answered. On **Live** you put one **On screen**, mark it **Answered** or **Hide** it. The screen shows the one you put on, or else the most voted.
- **A monthly series.** On **Series**, **Publish the next one** puts up next month's event (the same weekday of the month, e.g. the second Thursday) with the same page, and adds it to a public series page at `/ev/s/<id>`. It lists your **regulars**: guests who came to more than one.
- **The recap.** On **Recap**: RSVPs, how many came and the show-up rate, when people RSVP'd and when they arrived, the ratings and the top questions, all counted in code from the real data. Download it as a **PDF**, copy it as text, send it to **Podcast Studio** as a recap episode, or send the attendance (without names or emails) to **Data Desk** as a CSV.
- **The event kit ZIP** now has the questions and the recap too.
- **Passing work.** On **Series**, **Send the series to Data Desk** gives Marlow one row a night (who said yes, who came, first-timers, who came back, regulars; nobody named). Data Desk can send you your best customers as the guest list for a thank-you night: the plan waits above the task box, and the list shows on the kit's **Invites** tab, with a **Write** link for each guest, the emails to copy for Bcc and a mail-merge CSV. On **Budget**, **Send the budget to Finance Desk** gives Tomas each line as planned spending on the night. See [Handoffs](/handoffs).

## Keys and how long things stay up

The event's key is kept in your browser: it's what shows you the guest list, checks people in and edits or takes the page down. Our server keeps only a hash of it.

An event page, its RSVPs, tickets, questions and feedback are deleted **30 days after the event's day** (or 120 days after it's published, without a date). Anyone can report an event page; one reported by three people is hidden until it has been checked.

## Limits

One event kit a day for free (verified holders get more), as part of the [free limits](/limits). Publishing the event page uses one of the day's publishes.
