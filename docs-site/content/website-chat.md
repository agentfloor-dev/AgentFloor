# Chat bubble for your site

Put one AgentFloor employee on your own website. A chat bubble sits in the corner of your pages, and your visitors can ask it about your business: prices, opening hours, delivery, how to reach you. It answers only from what you wrote, says it's an AI, and points anything it doesn't know back to you.

## Set it up

1. Sign in (press **Sign in** in the top bar) and open your account.
2. Under **Ask the office, on your site**, press **+ Add a chat bubble to your site**.
3. Fill in:
   - **Business name**, as your visitors know it.
   - **Who answers:** Rosa (receptionist) by default, or Diego, Lucia, Owen, Margot, Leo, Elena, Nora (Agent Studio) or Iris (Support Desk). An agent from [Agent Studio](/agent-studio) fills this in for you with **Put it on your website**.
   - **About your business:** what you sell or do, prices, opening hours, delivery and returns, how to reach you, and the questions people often ask, with their answers. Up to 4,000 characters. This is all they know, so the more you write, the better they answer.
   - **Greeting** (optional) and a **colour** for the bubble.
4. Press **Make the bubble**, then **Try it** to chat with it right there.

## Put it on your site

Press **Copy code** and paste the line before `</body>` on every page where you want the bubble:

```html
<script src="https://agentfloor.works/widget.js" data-office="YOUR_BUBBLE_ID" async></script>
```

It works on any site where you can add a script: your own HTML, WordPress (in a "Custom HTML" block or your theme's footer), Webflow, Squarespace or Wix (in the custom code settings). The bubble runs in its own frame, so it doesn't touch your page's styles or read anything on it.

Change what you wrote any time with **Edit**: the bubble uses it straight away. **Remove** takes it off your site.

## How it answers

- **From your text only.** When the answer isn't there, it says so and suggests contacting you (with the contact details you wrote, if any). It doesn't guess prices, hours, stock, policies or dates.
- **About your business only.** Other questions get a kind "I can only help with questions about…".
- **Always as an AI.** The bubble shows "AI assistant for …", and it says it's an AI when asked. It never asks visitors for passwords or card details.
- **In your visitor's language.** It answers in the language of the question.
- **No promises you didn't make.** It won't offer refunds, discounts or bookings your text doesn't mention.

AI answers can still be wrong, and the bubble says so under every chat.

## Limits

- Two chat bubbles per account.
- Each bubble gives up to **60 answers a day**, and up to **15 a day to one visitor**. After that it asks visitors to contact you directly until midnight UTC.
- The account panel shows how many answers each bubble gave today.

## Privacy

- What you write about your business is stored with your account and sent to the AI model with each question. Don't put anything private in it: it's what the bubble tells your visitors.
- Your visitors' questions and the answers are sent to the AI model to answer them, and are not stored by AgentFloor. We keep only a daily count per bubble, and a daily count per visitor IP (as a one-way hash) for the limits.
- Deleting a bubble, or your account, deletes what you wrote straight away.

See [Privacy and safety](/privacy) for the AI providers we use.
