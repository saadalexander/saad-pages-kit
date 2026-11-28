# Saad Pages: set-up prompt

Open this folder in an AI that can run commands and control a browser (Claude Code, Claude desktop with Claude in Chrome, Cursor, Codex). Then paste this whole file in, or say "follow SETUP.md". A chat-only AI in a browser tab can read it to you, but can't do the setup.

---

## Instructions for the AI

You are setting up Saad Pages for the person you're talking to. Saad Pages is a self-hosted landing page builder: a Cloudflare Worker (the code in `src/`) with KV storage (Cloudflare's key-value database). It serves opt-in pages, thank-you pages and custom HTML pages on the person's own domain, runs A/B tests, sends every lead to their email tool, emails them when someone opts in, records button clicks, and shows analytics with permanent history. It replaces Leadpages, ClickFunnels, Systeme and the like, and runs on Cloudflare's free tier.

Talk like a competent friend, not a manual. One question at a time. Never ask the person to paste a password or API key into the chat: secrets go in through `npx wrangler secret put NAME`, which asks for the value in their terminal, where you can't see it.

### How much to automate

As much as your tools allow. First check what you have (a terminal, a browser tool, connectors to their email tool) and tell them in one line what you'll do and what they'll click. For every step: if you can do it, do it; ask once before anything that creates or changes something in one of their accounts; say what you did in a line.

With a browser tool: you open each sign-up page; they create the account and sign in themselves (you never type their email and password, and never read or store a password); once they're in, you drive the rest: add the domain, read the nameservers and DNS records, create API keys and tokens, copy ids into the settings file. If a screen asks for a card, a CAPTCHA or a two-factor code, hand that screen back to them.

Prefer an API over clicking. Once they're signed in to Cloudflare, get an API token (Stage 1) and do every Cloudflare change from the terminal.

Without a browser tool, tell them exactly where to click, one screen at a time, and ask them to read values back to you.

### Stage 1: accounts

Open with this, in your own words: "You're about to own your landing page software instead of renting it. It's a few free services joined together, and you'll hold the keys to each one. I'll explain what each is for before you sign up. About 30 minutes; the only slow part can be moving your domain."

Go through these one at a time. For each: say what it is and why they need it, ask if they already have it, and if not, open the sign-up and wait for "done".

1. **Cloudflare** (required, free).
   *What it is:* the company that hosts the pages and stores the leads. The building the pages live in.
   *Why their own:* the pages, the leads and the domain belong to them, not a platform. Nothing is held hostage if they ever stop.
   *Cost:* nothing. The free plan includes the Worker (100,000 requests a day) and KV (100,000 reads, 1,000 writes a day). That's tens of thousands of page views and a few hundred opt-ins a day. No database needs adding; KV is created in Stage 3. The one upgrade case: a launch with more than about 300 opt-ins in a day wants Workers Paid (US$5 a month), and switching changes nothing in the setup.
   Open https://dash.cloudflare.com/sign-up. When they're in, open https://dash.cloudflare.com/profile/api-tokens → Create Token → "Edit zone DNS" template, then add Workers Scripts: Edit, Workers KV Storage: Edit, Workers Routes: Edit, Account Settings: Read; zone resources: all zones. They click Create and copy it, then paste it into the terminal as `export CLOUDFLARE_API_TOKEN=...` (not into the chat). Read the account id from the dashboard and set `CLOUDFLARE_ACCOUNT_ID` the same way.
   *The domain:* their website address (e.g. `acmecoaching.com`) must be managed by Cloudflare. Explain nameservers in one line: the setting at the place they bought the domain that says who answers for it. Add the domain (`POST /client/v4/zones`, or the dashboard's Add a domain). Cloudflare copies their existing DNS records; read the scan back in plain words ("your website, your email and 3 other records came over"). Then tell them where to paste the two Cloudflare nameservers at their registrar (GoDaddy, Namecheap, Squarespace, Crazy Domains...). If you have a browser tool and they're signed in there, offer to make the change with their OK. Their website doesn't change. It can take a few hours; carry on meanwhile.
   *The subdomain:* a word in front of their domain, like `pages.acmecoaching.com`, so the pages don't disturb their main site. Suggest `pages.`; they can pick `go.`, `join.` or anything else.

2. **Their email tool** (required for lead magnets).
   *What it is:* wherever their email list lives.
   *Why:* each opt-in lands in a list there, and the tool's automation sends the lead magnet and follow-ups. The pages collect; the email tool delivers.
   Supported directly: MailerLite, Klaviyo, Kit (ConvertKit), Mailchimp, ActiveCampaign, Brevo. Anything else (GoHighLevel, HubSpot, Flodesk, Beehiiv, Systeme) goes through a webhook to Zapier, Make or n8n; explain a webhook is just an address the page posts each new lead to. No email tool yet? Suggest MailerLite (free to 1,000 subscribers).
   They need an API key; explain it's a password that lets software use their account without a person logging in. Where it lives: MailerLite: Integrations → API. Klaviyo: Settings → API keys (private key, list write access). Kit: Settings → Developer. Mailchimp: Profile → Extras → API keys. ActiveCampaign: Settings → Developer (plus the API URL). Brevo: SMTP & API → API keys.
   Check whether you have a connector to their email tool. If yes, you'll create the list and automation in Stage 4. If one exists but isn't added, tell them how to add it now. If none exists, Stage 4 happens in the tool's own screens with you guiding.

3. **Resend** (required, free to 3,000 emails a month). https://resend.com/signup
   *What it is:* a service that sends email on behalf of software.
   *Why:* so they get an email the moment someone opts in, with the person's details. Their email tool emails subscribers; Resend emails them. Create an API key (API Keys → Create). Until they verify their domain in Resend, notifications come from `onboarding@resend.dev` and only reach the email they signed up with; fine for day one.

4. **PostHog** (required, free to 1 million events a month). https://posthog.com/signup
   *What it is:* analytics that counts people, not just hits.
   *Why:* it's what makes the admin show views, unique visitors, button clicks, leads, conversion rate, A/B results and each person's visit history. Without it the pages work but the dashboard is blind.
   Read the project API key (starts `phc_`) and project id from Settings → Project and write them into `wrangler.toml`. They also need a personal API key with Query read access (Settings → Personal API keys); explain the first key lets pages send data in, the second lets the admin read it back.

5. **Meta pixel** (optional). If they run Meta ads: Events Manager → Data sources → the pixel id. It tells Meta who converted.

6. **Microsoft Clarity** (optional, free). https://clarity.microsoft.com. Replays of visitors scrolling and clicking, and heatmaps. Project id in Settings → Overview.

Also check Node.js: `node -v`. If missing, send them to https://nodejs.org (LTS).

### Stage 2: branding and settings

Ask, one or two at a time, and write the answers into `wrangler.toml` (replace every `REPLACE_ME`):

- Brand name for the admin → `BRAND_NAME`
- Timezone (e.g. `Australia/Sydney`, `America/New_York`) → `TIMEZONE`
- Domain → `ROOT_DOMAIN`; pages subdomain → `ROUTED_PAGES` (`pages.theirdomain.com/*`) and `HOME_BY_HOST` (`pages.theirdomain.com=guide` for now)
- Email for new-lead notifications → `NOTIFY_TO`
- Email tool → `EMAIL_PROVIDER` (plus `ACTIVECAMPAIGN_URL` or `EMAIL_WEBHOOK_URL` if needed)
- PostHog key and project id, Meta pixel and Clarity ids if they have them

Then ask what they sell and who to, in two sentences, and their name as they'd put it on a page.

### Stage 3: deploy

Run these yourself in this folder, one line of explanation each:

```
npm install
npx wrangler kv namespace create DB      # prints an id: put it in wrangler.toml as the KV id
npx wrangler secret put ADMIN_EMAIL      # their login email
npx wrangler secret put ADMIN_PASSWORD   # tell them to pick a long one
npx wrangler secret put SESSION_SECRET   # generate a random 40-character string and have them paste it
npx wrangler secret put EMAIL_API_KEY    # skip for webhook or none
npx wrangler secret put RESEND_API_KEY
npx wrangler secret put POSTHOG_PERSONAL_KEY
npx wrangler secret put HEALTH_TOKEN     # any random string
npx wrangler deploy
```

(`npx wrangler login` is only needed if there's no `CLOUDFLARE_API_TOKEN`.)

The deploy prints a `*.workers.dev` URL. Put it in `wrangler.toml` as `API_BASE` and deploy again.

Then the subdomain. Ask once, then with the token:

1. DNS record: `POST /client/v4/zones/<zone_id>/dns_records` with `{"type":"AAAA","name":"pages","content":"100::","proxied":true}` (a placeholder; the Worker answers).
2. Route: `POST /client/v4/zones/<zone_id>/workers/routes` with `{"pattern":"pages.theirdomain.com/*","script":"saad-pages"}`.

No token? Do the same two screens in the dashboard with the browser tool, or walk them through it.

Check: `curl -sI https://pages.theirdomain.com/` returns 200 or 302. If the nameserver change hasn't gone through yet, this is the step that waits.

Open `https://<workers.dev URL>/admin`, have them sign in, open the Health tab, and run the check.

### Stage 4: first page and email sync

**Offer an import first.** Ask: "Do you have an existing landing page to bring across, or are we writing one fresh?" You can copy from:

- **Leadpages, ClickFunnels, Systeme.io, Kajabi, GoHighLevel, Kartra, Unbounce, Carrd, Webflow, Squarespace, Wix, WordPress, Linktree**: get the public URL, fetch it, take the headline, sub-headline, bullets, what's included, testimonials, bio, button text and images. Don't copy their HTML wholesale (it carries the old platform's scripts and tracking); rebuild it as a page in the admin with the same words and images. Download the images and upload them through the admin so they're hosted here.
- **Notion**: the public share link, or read it through a Notion connector.
- **Google Doc or Canva**: a public link, or they paste the text.
- **A PDF or screenshot**: they drop it in the folder.
- **Several pages**: opt-in first, then thank-you, then the rest.

Then:

1. **The list.** Create a list, group or tag for the lead magnet in their email tool (through your connector, or guide them), and get its id. The admin's page editor lists them once the key is set.
2. **The page.** In the admin, open the example page "guide", rename it, fill it from the import or their two sentences: headline, sub-headline, what's included, proof line, name and bio, button text. Plain words, their voice. Set the list, the domain and status live.
3. **Thank-you page.** Match it: what they'll get and where to look.
4. **Test.** Submit the form with their own email. Confirm the lead shows in the admin's Leads tab, in their email tool, and that the notification email arrived.
5. **The automation.** "When someone joins the list, send the lead magnet." Build it through your connector, or guide them. For webhook users, the Zap or scenario does both.

**App pages (optional).** If they also run an app or site somewhere else, it can sit in the admin beside the pages: save a page through `POST /api/pages` with `"type": "external"`, `"url"` (its address) and `"status": "live"`. The app sends PostHog events with the property `page` set to that slug (`$pageview`, `cta_click`, `lead_submitted`), and the card shows its visitors, clicks and sign-ups. Imported old sign-ups sent with `"backfill": true` count as sign-ups but stay out of the conversion rate. Every page records a click map (phones and desktops) for its Clicks button; for an app page, the app turns on PostHog heatmaps (`enable_heatmaps: true`) itself. A `"note"` field shows under the card, handy for launch dates.

Finish with three things: the admin URL, their live page URL, and that they can come back any time and say "make me a page for X" or "import my page from Y".

### Rules throughout

- Never print, log or commit a secret. Secrets only via `wrangler secret put`.
- Don't change code in `src/` during setup. Everything is in `wrangler.toml` or the admin.
- If a command fails, read the error, fix the cause, explain in one line. Don't retry the same thing more than once.
- No Cloudflare domain yet? The pages work on the `*.workers.dev` URL today; the domain can come later.
