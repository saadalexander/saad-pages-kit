# Saad Pages

Your own landing page builder, on your own Cloudflare account, for $0 a month.

Built by Saad Alexander (Strength Of Saad) to replace a US$99 a month Leadpages subscription. Opt-in pages, thank-you pages, custom HTML pages, A/B tests, leads sent to your email tool (MailerLite, Klaviyo, Kit, Mailchimp, ActiveCampaign, Brevo, or anything else via webhook), an email to you for every new lead, button-click tracking, analytics with permanent history, and a profile of everyone who has ever opted in.

Runs on Cloudflare Workers + KV (free), PostHog (free), Resend (free) and your email tool.

## Set it up

1. Download this repo: the green **Code** button → **Download ZIP**, then unzip it. (Or `git clone` it.)
2. Open the folder in an AI that can run commands: Claude Code, Claude desktop with Claude in Chrome, Cursor or Codex.
3. Say: **"Follow SETUP.md"**.

It explains each account before you sign up, asks for your branding, deploys, connects your domain and builds your first page with you. About 30 minutes.

## The admin

`https://<your-worker>.workers.dev/admin`

- **Landing pages**: your funnels grouped by category, with live thumbnails, visitors, clicks, leads and conversion rate per page, drag and drop, and a History section that keeps every day's numbers (CSV export).
- **Create new landing page**: opt-in, thank-you (video, booking calendar, testimonials) or custom HTML.
- **Leads**: every opt-in, with search. Click anyone for their full profile: every opt-in, their email-tool engagement, the pages they visited.
- **Health**: checks domains, email tool, analytics and every live page every six hours.

## Updating

Edit, then `npx wrangler deploy`. Pages and leads live in KV, so a redeploy never touches them.

## Licence

MIT. Use it, change it, run it for clients.
