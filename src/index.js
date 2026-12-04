import { render, SEED } from "./templates.js";
import adminHtml from "./admin.html";
import builderJs from "./builder.js.txt";

// ---------- helpers ----------
const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", ...headers } });
const html = (body, status = 200, headers = {}) =>
  new Response(body, { status, headers: { "Content-Type": "text/html; charset=utf-8", ...headers } });

const enc = new TextEncoder();
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function hmac(secret, msg) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64(await crypto.subtle.sign("HMAC", key, enc.encode(msg)));
}
async function sha256(s) { return b64(await crypto.subtle.digest("SHA-256", enc.encode(s))); }

function cookie(req, name) {
  const m = (req.headers.get("Cookie") || "").match(new RegExp("(?:^|;\\s*)" + name + "=([^;]+)"));
  return m ? m[1] : null;
}

async function makeSession(env, email) {
  const exp = Date.now() + 14 * 864e5;
  const payload = `${email}|${exp}`;
  return `${b64(enc.encode(payload))}.${await hmac(env.SESSION_SECRET, payload)}`;
}
async function checkSession(req, env) {
  const tok = cookie(req, "sos_session");
  if (!tok) return null;
  const [p, sig] = tok.split(".");
  if (!p || !sig) return null;
  let payload;
  try { payload = atob(p.replace(/-/g, "+").replace(/_/g, "/")); } catch { return null; }
  if ((await hmac(env.SESSION_SECRET, payload)) !== sig) return null;
  const [email, exp] = payload.split("|");
  if (Number(exp) < Date.now()) return null;
  return email;
}

const slugOk = s => /^[a-z0-9][a-z0-9-]{0,60}$/.test(s);
const RESERVED = new Set(["admin", "api", "assets"]);

// ---------- data ----------
async function listPages(env) {
  const idx = (await env.DB.get("pages:index", "json")) || [];
  const pages = await Promise.all(idx.map(s => env.DB.get("page:" + s, "json")));
  return pages.filter(Boolean);
}
async function getPage(env, slug) { return env.DB.get("page:" + slug, "json"); }
async function savePage(env, p) {
  const idx = (await env.DB.get("pages:index", "json")) || [];
  if (!idx.includes(p.slug)) { idx.unshift(p.slug); await env.DB.put("pages:index", JSON.stringify(idx)); }
  p.updated_at = new Date().toISOString();
  await env.DB.put("page:" + p.slug, JSON.stringify(p));
  // Version history: keep the last 30 saves of every page (undo + audit trail).
  await env.DB.put(`hist:${p.slug}:${p.updated_at}`, JSON.stringify(p), { expirationTtl: 60 * 86400 });
  const hist = await env.DB.list({ prefix: `hist:${p.slug}:` });
  const old = hist.keys.map(k => k.name).sort().slice(0, -30);
  await Promise.all(old.map(k => env.DB.delete(k)));
  await backupSnapshot(env, "save:" + p.slug);
  return p;
}

// Full snapshot of every page to R2 whenever something changes (not on a timer).
async function backupSnapshot(env, reason) {
  try {
    const pages = await listPages(env);
    const ts = new Date().toISOString();
    const body = JSON.stringify({ exported_at: ts, reason, pages });
    // Always keep snapshots in KV (last 50). If R2 is enabled, mirror there too.
    await env.DB.put("snap:" + ts, body, { expirationTtl: 180 * 86400 });
    const snaps = await env.DB.list({ prefix: "snap:" });
    const old = snaps.keys.map(k => k.name).sort().slice(0, -50);
    await Promise.all(old.map(k => env.DB.delete(k)));
    if (env.BACKUPS) {
      await env.BACKUPS.put(`pages/${ts.replace(/[:.]/g, "-")}.json`, body, { httpMetadata: { contentType: "application/json" } });
      await env.BACKUPS.put(`pages/latest.json`, body, { httpMetadata: { contentType: "application/json" } });
    }
    await env.DB.put("backup:last", JSON.stringify({ ts, reason, r2: !!env.BACKUPS }));
  } catch (e) { await env.DB.put("backup:last_error", String(e)); }
}
async function deletePage(env, slug) {
  const idx = ((await env.DB.get("pages:index", "json")) || []).filter(s => s !== slug);
  await env.DB.put("pages:index", JSON.stringify(idx));
  await env.DB.delete("page:" + slug);
  await backupSnapshot(env, "delete:" + slug);
}
async function ensureSeed(env) {
  const idx = await env.DB.get("pages:index", "json");
  if (idx && idx.length) return;
  for (const p of SEED) await savePage(env, { ...p, created_at: new Date().toISOString() });
}

// ---------- MailerLite ----------
async function mailerliteSubscribe(env, lead) {
  if (!emailKey(env)) return { ok: false, error: "EMAIL_API_KEY not set" };
  const body = { email: lead.email, fields: {}, status: "active" };
  if (lead.name) body.fields.name = lead.name;
  if (lead.phone) body.fields.phone = lead.phone;
  if (lead.group_id) body.groups = [lead.group_id];
  const r = await fetch("https://connect.mailerlite.com/api/subscribers", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: "Bearer " + emailKey(env) },
    body: JSON.stringify(body),
  });
  if (r.ok) return { ok: true };
  return { ok: false, error: "MailerLite " + r.status + ": " + (await r.text()).slice(0, 200) };
}


// ---------- Email provider adapters ----------
// EMAIL_PROVIDER picks one: mailerlite (default) | klaviyo | kit | mailchimp | activecampaign | brevo | webhook | none.
// The key goes in the secret EMAIL_API_KEY (MAILERLITE_API_KEY still works for MailerLite). Each page stores the
// destination id in mailerlite_group_id: a MailerLite group, Klaviyo list, Kit tag, Mailchimp audience, ActiveCampaign
// list or Brevo list. "webhook" posts the whole lead as JSON to EMAIL_WEBHOOK_URL (Zapier, Make, n8n, your own app).
function emailProvider(env) { return String(env.EMAIL_PROVIDER || (env.MAILERLITE_API_KEY ? "mailerlite" : "none")).toLowerCase(); }
function emailKey(env) { return env.EMAIL_API_KEY || env.MAILERLITE_API_KEY || ""; }
const PROVIDER_NAMES = { mailerlite: "MailerLite", klaviyo: "Klaviyo", kit: "Kit (ConvertKit)", mailchimp: "Mailchimp", activecampaign: "ActiveCampaign", brevo: "Brevo", webhook: "Webhook", none: "None" };
async function md5hex(str) { const b = await crypto.subtle.digest("MD5", new TextEncoder().encode(str)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join(""); }
async function syncLead(env, lead) {
  const prov = emailProvider(env), key = emailKey(env), first = (lead.name || "").split(/\s+/)[0] || "", last = (lead.name || "").split(/\s+/).slice(1).join(" ");
  const fail = async (r, label) => ({ ok: false, error: `${label} ${r.status}: ${(await r.text()).slice(0, 200)}` });
  try {
    if (prov === "none") return { ok: true, skipped: true };
    if (prov === "webhook") {
      if (!env.EMAIL_WEBHOOK_URL) return { ok: false, error: "EMAIL_WEBHOOK_URL not set" };
      const r = await fetch(env.EMAIL_WEBHOOK_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...lead, list_id: lead.group_id, list_name: lead.group }) });
      return r.ok ? { ok: true } : fail(r, "Webhook");
    }
    if (!key) return { ok: false, error: "EMAIL_API_KEY not set" };
    if (prov === "mailerlite") return mailerliteSubscribe(env, lead);
    if (prov === "klaviyo") {
      if (!lead.group_id) return { ok: false, error: "No Klaviyo list id on this page" };
      const r = await fetch("https://a.klaviyo.com/api/profile-subscription-bulk-create-jobs/", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json", revision: "2024-10-15", Authorization: "Klaviyo-API-Key " + key },
        body: JSON.stringify({ data: { type: "profile-subscription-bulk-create-job", attributes: { profiles: { data: [{ type: "profile", attributes: { email: lead.email, first_name: first || undefined, last_name: last || undefined, phone_number: undefined, subscriptions: { email: { marketing: { consent: "SUBSCRIBED" } } } } }] } }, relationships: { list: { data: { type: "list", id: lead.group_id } } } } }) });
      return r.ok ? { ok: true } : fail(r, "Klaviyo");
    }
    if (prov === "kit") {
      const h = { "Content-Type": "application/json", Accept: "application/json", "X-Kit-Api-Key": key };
      const r = await fetch("https://api.kit.com/v4/subscribers", { method: "POST", headers: h, body: JSON.stringify({ email_address: lead.email, first_name: first || undefined, state: "active" }) });
      if (!r.ok && r.status !== 409) return fail(r, "Kit");
      if (lead.group_id) { const t = await fetch(`https://api.kit.com/v4/tags/${encodeURIComponent(lead.group_id)}/subscribers`, { method: "POST", headers: h, body: JSON.stringify({ email_address: lead.email }) }); if (!t.ok) return fail(t, "Kit tag"); }
      return { ok: true };
    }
    if (prov === "mailchimp") {
      if (!lead.group_id) return { ok: false, error: "No Mailchimp audience id on this page" };
      const dc = key.split("-").pop(); const hash = await md5hex(lead.email.toLowerCase());
      const r = await fetch(`https://${dc}.api.mailchimp.com/3.0/lists/${encodeURIComponent(lead.group_id)}/members/${hash}`, { method: "PUT", headers: { "Content-Type": "application/json", Authorization: "Basic " + btoa("any:" + key) },
        body: JSON.stringify({ email_address: lead.email, status_if_new: "subscribed", merge_fields: { FNAME: first, LNAME: last, PHONE: lead.phone || "" } }) });
      return r.ok ? { ok: true } : fail(r, "Mailchimp");
    }
    if (prov === "activecampaign") {
      if (!env.ACTIVECAMPAIGN_URL) return { ok: false, error: "ACTIVECAMPAIGN_URL not set (https://youraccount.api-us1.com)" };
      const base = env.ACTIVECAMPAIGN_URL.replace(/\/$/, ""), h = { "Content-Type": "application/json", "Api-Token": key };
      const r = await fetch(base + "/api/3/contact/sync", { method: "POST", headers: h, body: JSON.stringify({ contact: { email: lead.email, firstName: first, lastName: last, phone: lead.phone || "" } }) });
      if (!r.ok) return fail(r, "ActiveCampaign");
      const id = (await r.json()).contact?.id;
      if (lead.group_id && id) { const l = await fetch(base + "/api/3/contactLists", { method: "POST", headers: h, body: JSON.stringify({ contactList: { list: lead.group_id, contact: id, status: 1 } }) }); if (!l.ok) return fail(l, "ActiveCampaign list"); }
      return { ok: true };
    }
    if (prov === "brevo") {
      const r = await fetch("https://api.brevo.com/v3/contacts", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json", "api-key": key },
        body: JSON.stringify({ email: lead.email, attributes: { FIRSTNAME: first, LASTNAME: last, SMS: lead.phone || undefined }, listIds: lead.group_id ? [Number(lead.group_id)] : undefined, updateEnabled: true }) });
      return r.ok || r.status === 204 ? { ok: true } : fail(r, "Brevo");
    }
    return { ok: false, error: "Unknown EMAIL_PROVIDER " + prov };
  } catch (e) { return { ok: false, error: String(e).slice(0, 200) }; }
}
// Lists/groups/tags the provider offers, for the editor's dropdown. Cached 10 minutes.
async function listLists(env, fresh = false) {
  const prov = emailProvider(env), key = emailKey(env);
  const cached = !fresh && await env.DB.get("cache:lists", "json"); if (cached) return cached;
  let out = [];
  try {
    if (prov === "mailerlite" && key) { const r = await fetch("https://connect.mailerlite.com/api/groups?limit=200", { headers: { Authorization: "Bearer " + key, Accept: "application/json" } }); if (r.ok) out = ((await r.json()).data || []).map(g => [String(g.id), g.name]); }
    else if (prov === "klaviyo" && key) { const r = await fetch("https://a.klaviyo.com/api/lists/", { headers: { Authorization: "Klaviyo-API-Key " + key, revision: "2024-10-15", Accept: "application/json" } }); if (r.ok) out = ((await r.json()).data || []).map(l => [l.id, l.attributes?.name || l.id]); }
    else if (prov === "kit" && key) { const r = await fetch("https://api.kit.com/v4/tags?per_page=500", { headers: { "X-Kit-Api-Key": key, Accept: "application/json" } }); if (r.ok) out = ((await r.json()).tags || []).map(t => [String(t.id), "tag: " + t.name]); }
    else if (prov === "mailchimp" && key) { const dc = key.split("-").pop(); const r = await fetch(`https://${dc}.api.mailchimp.com/3.0/lists?count=100`, { headers: { Authorization: "Basic " + btoa("any:" + key) } }); if (r.ok) out = ((await r.json()).lists || []).map(l => [l.id, l.name]); }
    else if (prov === "activecampaign" && key && env.ACTIVECAMPAIGN_URL) { const r = await fetch(env.ACTIVECAMPAIGN_URL.replace(/\/$/, "") + "/api/3/lists?limit=100", { headers: { "Api-Token": key } }); if (r.ok) out = ((await r.json()).lists || []).map(l => [String(l.id), l.name]); }
    else if (prov === "brevo" && key) { const r = await fetch("https://api.brevo.com/v3/contacts/lists?limit=50", { headers: { "api-key": key, Accept: "application/json" } }); if (r.ok) out = ((await r.json()).lists || []).map(l => [String(l.id), l.name]); }
  } catch (e) {}
  out.sort((a, b) => a[1].localeCompare(b[1]));
  if (out.length) await env.DB.put("cache:lists", JSON.stringify(out), { expirationTtl: 600 });
  return out;
}

// ---------- Instagram enrichment ----------
// Follower count via Meta Graph API Business Discovery (needs IG_ACCESS_TOKEN + IG_BUSINESS_ID of Saad's own IG professional account).
async function igLookup(env, handle) {
  if (!env.IG_ACCESS_TOKEN || !env.IG_BUSINESS_ID || !handle) return null;
  try {
    const u = `https://graph.facebook.com/v21.0/${env.IG_BUSINESS_ID}?fields=business_discovery.username(${encodeURIComponent(handle)}){username,name,followers_count,media_count,biography}&access_token=${encodeURIComponent(env.IG_ACCESS_TOKEN)}`;
    const r = await fetch(u); const d = await r.json();
    if (d.business_discovery) return d.business_discovery;
    return { error: (d.error && d.error.message) || "not a professional account or not found" };
  } catch (e) { return { error: String(e) }; }
}
async function findLeadKey(env, id) {
  for (const prefix of ["lead:", "trash:lead:"]) {
    const list = await env.DB.list({ prefix, limit: 1000 });
    const k = list.keys.map(k => k.name).find(k => k.endsWith(":" + id));
    if (k) return k;
  }
  return null;
}


// Best guess at a lead's full name: the name field, topped up with a surname pulled from the email address
// (isabelle.allen@pm.me + "Isabelle" -> "Isabelle Allen"; georgiebeaven@gmail.com + "Georgia" -> "Georgia Beaven").
function guessFullName(name, email) {
  const clean = w => w.replace(/[^a-z]/gi, "");
  const cap = w => w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : "";
  const words = String(name || "").trim().split(/\s+/).map(clean).filter(Boolean);
  if (words.length >= 2) return words.map(cap).join(" ");
  const local = String(email || "").split("@")[0].toLowerCase();
  const toks = local.split(/[._\-+]+/).map(t => t.replace(/\d+$/, "")).filter(t => t.length > 1 && !/^\d+$/.test(t));
  const first = (words[0] || toks[0] || "").toLowerCase();
  if (!first) return "";
  const stem = first.slice(0, 4);
  const related = t => t === first || first.startsWith(t) || t.startsWith(first) || (stem.length === 4 && t.startsWith(stem));
  let rest = toks.filter(t => !related(t));
  if (!rest.length) {
    // single-token local part such as "georgiebeaven": drop the first name (or a close variant of it) and keep the tail
    const t = toks.find(t => t.startsWith(first) && t.length > first.length + 2) || toks.find(t => stem.length === 4 && t.startsWith(stem) && t.length > stem.length + 3);
    if (t) {
      let tail = t.startsWith(first) ? t.slice(first.length) : t.slice(stem.length);
      // variant spellings (georgia -> georgie): skip letters until the tail stops looking like the first name
      if (!t.startsWith(first)) { let i = stem.length; while (i < first.length && t[i] === first[i]) i++; tail = t.slice(i); if (/^(ie|y|e|a|i|o)/.test(tail) && tail.length > 4) tail = tail.replace(/^(ie|y|e|a|i|o)/, ""); }
      if (tail.length > 2) rest = [tail];
    }
  }
  const surname = rest.filter(t => !["mail", "email", "info", "hello", "contact", "coach", "coaching", "fit", "fitness", "pt", "health"].includes(t)).slice(0, 2);
  return [cap(first), ...surname.map(cap)].join(" ").trim();
}
// Links for finding a lead who hasn't given an Instagram handle.
function findLeadKeyLinks(lead) { return findLinks(lead.name, lead.email); }
function findLinks(name, email) {
  const full = guessFullName(name, email);
  if (!full) return { full: "", links: [] };
  const q = encodeURIComponent;
  const parts = full.toLowerCase().split(" ");
  const f = parts[0], l = parts.slice(1).join("");
  const handles = l ? [f + l, f + "." + l, f + "_" + l, f + l + "_", f + l + "coaching", f + l + "fitness", f + l + "pt", l + f] : [];
  const links = [
    ["Instagram name search", `https://www.instagram.com/explore/search/keyword/?q=${q(full)}`],
    ["Google: Instagram + coach", `https://www.google.com/search?q=${q(`"${full}" site:instagram.com (coach OR trainer OR PT OR nutrition OR health OR pilates OR yoga)`)}`],
    ["Google: wider", `https://www.google.com/search?q=${q(`"${full}" ("health coach" OR "personal trainer" OR nutritionist OR naturopath OR coach OR Australia)`)}`],
    ["LinkedIn", `https://www.google.com/search?q=${q(`"${full}" site:linkedin.com`)}`],
    ["Facebook", `https://www.facebook.com/search/people/?q=${q(full)}`],
  ];
  return { full, links, handles };
}

// ---------- Lead notification email (Resend) ----------
async function notifyLead(env, lead, subjectPrefix) {
  if (!env.RESEND_API_KEY || !env.NOTIFY_TO) return;
  const fl = findLeadKeyLinks(lead);
  const igRow = lead.instagram
    ? `<tr><td style="padding:4px 14px 4px 0;color:#686872">Instagram</td><td><a href="https://instagram.com/${encodeURIComponent(lead.instagram)}">@${String(lead.instagram).replace(/[&<>]/g, "")}</a>${lead.ig && lead.ig.followers_count != null ? ` · <b>${Number(lead.ig.followers_count).toLocaleString("en-AU")} followers</b>${lead.ig.media_count != null ? `, ${lead.ig.media_count} posts` : ""}${lead.ig.name ? ` · ${String(lead.ig.name).replace(/[&<>]/g, "")}` : ""}` : (lead.ig && lead.ig.error ? ` <span style="color:#686872">(followers unavailable: ${String(lead.ig.error).replace(/[&<>]/g, "").slice(0, 80)})</span>` : "")}</td></tr>`
    : `<tr><td style="padding:4px 14px 4px 0;color:#686872;vertical-align:top">Instagram</td><td><span style="color:#686872">not given yet.</span> Likely full name: <b>${fl.full ? fl.full.replace(/[&<>]/g, "") : "unknown"}</b><br>${fl.links.map(([t, u]) => `<a href="${u}">${t}</a>`).join(" · ")}${fl.handles && fl.handles.length ? `<br><span style="color:#686872">Try handles:</span> ${fl.handles.map(h => `<a href="https://instagram.com/${h}">@${h}</a>`).join(" ")}` : ""}</td></tr>`;
  const esc = v => String(v || "").replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
  const when = new Date(lead.ts).toLocaleString("en-AU", { timeZone: (env.TIMEZONE || "Australia/Melbourne"), dateStyle: "medium", timeStyle: "short" });
  const html = `<div style="font-family:-apple-system,Segoe UI,sans-serif;font-size:15px;color:#27272C;line-height:1.5">
<p style="margin:0 0 14px"><b>${esc(lead.name) || "Someone"}</b> just opted in on <b>${esc(lead.page)}</b>.</p>
<table style="border-collapse:collapse">
<tr><td style="padding:4px 14px 4px 0;color:#686872">Email</td><td><a href="mailto:${esc(lead.email)}">${esc(lead.email)}</a></td></tr>
${lead.phone ? `<tr><td style="padding:4px 14px 4px 0;color:#686872">Phone</td><td>${esc(lead.phone)}</td></tr>` : ""}
${igRow}
<tr><td style="padding:4px 14px 4px 0;color:#686872">Page</td><td>${esc(lead.page)} (variant ${esc(lead.variant || "-")})</td></tr>
<tr><td style="padding:4px 14px 4px 0;color:#686872">Group</td><td>${esc(lead.group) || "-"} ${lead.synced ? "✓ synced" : "✗ not synced: " + esc(lead.sync_error)}</td></tr>
<tr><td style="padding:4px 14px 4px 0;color:#686872">When</td><td>${when}</td></tr>
</table>
<p style="margin:18px 0 0;font-size:12px;color:#686872"><a href="${esc(env.API_BASE || "")}/admin#leads" style="color:#686872">Open leads</a></p></div>`;
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + env.RESEND_API_KEY },
      body: JSON.stringify({ from: env.NOTIFY_FROM || `${env.BRAND_NAME || "Saad Pages"} <onboarding@resend.dev>`, to: env.NOTIFY_TO.split(",").map(s => s.trim()), reply_to: lead.email, subject: `${subjectPrefix || "New lead"}: ${lead.name || lead.email} (${lead.page})${lead.ig && lead.ig.followers_count != null ? ` · ${Number(lead.ig.followers_count).toLocaleString("en-AU")} IG followers` : ""}`, html }),
    });
    if (!r.ok) await env.DB.put("notify:last_error", `${r.status} ${(await r.text()).slice(0, 200)}`);
    else await env.DB.put("notify:last_ok", lead.ts);
  } catch (e) { await env.DB.put("notify:last_error", String(e)); }
}

// ---------- PostHog stats ----------
async function posthogStats(env) {
  if (!env.POSTHOG_PERSONAL_KEY || !env.POSTHOG_PROJECT_ID) return { ok: false, error: "PostHog not configured" };
  const cached = await env.DB.get("cache:stats", "json");
  if (cached && Date.now() - cached.t < 60e3) return cached.data;
  const pagesAll = await listPages(env);
  const since = pagesAll.filter(p => p.stats_since).map(p => `(properties.page = '${p.slug.replace(/'/g, "")}' AND timestamp < toDateTime('${p.stats_since.slice(0, 19).replace("T", " ")}'))`);
  const excl = since.length ? ` AND NOT (${since.join(" OR ")})` : "";
  const q = `SELECT properties.page AS page, properties.variant AS variant,
    uniqIf(distinct_id, event = '$pageview') AS visitors,
    uniqIf(distinct_id, event IN ('lead_submitted','form_completed')) AS leads,
    uniqIf(distinct_id, event = 'cta_click') AS clickers,
    uniqIf(distinct_id, event IN ('lead_submitted','form_completed') AND properties.backfill IS NULL) AS tracked
    FROM events WHERE timestamp > now() - INTERVAL 30 DAY AND event IN ('$pageview','lead_submitted','form_completed','cta_click')${excl}
    GROUP BY page, variant`;
  const r = await fetch(`${env.POSTHOG_API_HOST || "https://us.posthog.com"}/api/projects/${env.POSTHOG_PROJECT_ID}/query/`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + env.POSTHOG_PERSONAL_KEY },
    body: JSON.stringify({ query: { kind: "HogQLQuery", query: q } }),
  });
  if (!r.ok) return { ok: false, error: "PostHog " + r.status };
  const data = await r.json();
  const stats = {};
  // tracked = leads made while the page was counting visitors (imported history, flagged backfill, is left out of the rate).
  for (const [page, variant, v, l, c, t] of data.results || []) {
    if (!page) continue;
    const s = (stats[page] = stats[page] || { visitors: 0, leads: 0, clicks: 0, tracked: 0, a: { v: 0, l: 0 }, b: { v: 0, l: 0 } });
    s.visitors += v; s.leads += l; s.clicks += c || 0; s.tracked += t == null ? l : t;
    if (variant === "a" || variant === "b") { s[variant].v += v; s[variant].l += l; }
  }
  const out = { ok: true, stats };
  await env.DB.put("cache:stats", JSON.stringify({ t: Date.now(), data: out }), { expirationTtl: 300 });
  return out;
}

// ---------- health check ----------
async function doh(name, type) {
  try {
    const d = await fetch(`https://dns.google/resolve?name=${name}&type=${type}`).then(r => r.json());
    return (d.Answer || []).map(a => a.data);
  } catch { return []; }
}
async function runHealth(env) {
  const checks = [];
  const add = (name, ok, detail = "") => checks.push({ name, ok: !!ok, detail });
  const pages = (await listPages(env)).filter(p => p.status === "live" && p.domain && p.type !== "thanks" && p.type !== "external");
  // Note: a Worker fetching its own zone bypasses routes, so "what a visitor sees" is verified by the external weekly monitor.
  for (const p of pages) {
    try {
      const h = render(p, env);
      add("page renders: /" + p.slug + "/", h.includes("window.SOS") && (p.type === "custom" || p.type === "builder" || h.includes('id="optin"')), p.domain + "/" + p.slug + "/");
    } catch (e) { add("page renders: /" + p.slug + "/", false, String(e).slice(0, 120)); }
  }
  {
    const prov = emailProvider(env);
    if (prov === "none") add("Email provider", true, "none configured (leads stored, not synced)");
    else if (prov === "webhook") add("Email provider (webhook)", !!env.EMAIL_WEBHOOK_URL, env.EMAIL_WEBHOOK_URL ? "configured" : "EMAIL_WEBHOOK_URL missing");
    else { const lists = await listLists(env, true); add(`Email provider (${PROVIDER_NAMES[prov] || prov}) API`, lists.length > 0, lists.length ? lists.length + " lists/groups visible" : "no lists returned: check EMAIL_API_KEY"); }
  }
  const ph = await posthogStats(env);
  add("PostHog stats", ph.ok, ph.ok ? "ok" : ph.error);
  // Domains come from settings: HOME_BY_HOST / ROUTED_PAGES list every host the pages live on; ROOT_DOMAIN is the apex (for nameserver and mail checks).
  const hosts = [...new Set([...(env.HOME_BY_HOST || "").split(",").map(x => x.split("=")[0].trim()), ...(env.ROUTED_PAGES || "").split(",").map(x => x.replace(/\/.*$/, "").trim())].filter(Boolean))];
  const root = env.ROOT_DOMAIN || (hosts[0] ? hosts[0].split(".").slice(-2).join(".") : "");
  if (root) {
    const ns = await doh(root, "NS");
    add("Nameservers on Cloudflare", ns.some(n => /cloudflare/.test(n)), ns.join(", "));
    const mx = await doh(root, "MX");
    add("Mail (MX) records present", mx.length > 0, mx.length + " MX records");
  }
  for (const h of hosts) {
    const a = await doh(h, "A");
    add(h + " proxied via Cloudflare", a.some(ip => /^(104\.|172\.6)/.test(ip)), a.join(", ") || "no A record");
  }
  for (const h of (env.LEADPAGES_CHECK_HOSTS || "").split(",").map(x => x.trim()).filter(Boolean)) {
    const c = await doh(h, "CNAME");
    add(h + " no longer points at Leadpages", !c.some(x => /leadpages/.test(x)), c.length ? c.join(", ") + " (delete this DNS record once Leadpages is cancelled)" : "no CNAME");
  }
  const leadsCount = Number((await env.DB.get("leads:count")) || 0);
  const backup = await env.DB.get("backup:last", "json");
  const result = { ts: new Date().toISOString(), ok: checks.every(c => c.ok), checks, pages_live: pages.length, leads_total: leadsCount, last_backup: backup };
  await env.DB.put("health:latest", JSON.stringify(result));
  const histKey = "health:" + result.ts;
  await env.DB.put(histKey, JSON.stringify(result), { expirationTtl: 30 * 86400 });
  return result;
}


// ---------- Daily ledger: permanent per-page history (PostHog views/leads + Clarity behaviour) ----------
// Click map for one page: PostHog heatmap clicks (sent by pages with heatmaps on), split into phone and desktop widths.
// x and y come back in page pixels at the visitor's own screen width, so the admin scales them to its preview width.
async function posthogHeatmap(env, p, device, days) {
  if (!env.POSTHOG_PERSONAL_KEY || !env.POSTHOG_PROJECT_ID) return { ok: false, error: "PostHog not configured" };
  const base = p.type === "external" ? String(p.url || "") : `https://${p.domain || ""}/${p.slug}/`;
  if (!/^https:\/\/[^\s']+$/.test(base)) return { ok: false, error: "This page has no live address yet." };
  const lit = x => x.replace(/[\\%_']/g, m => "\\" + m);
  // A page that is a domain's home page (HOME_BY_HOST) is also visited at https://host/ with no slug.
  const homes = (env.HOME_BY_HOST || "").split(",").map(x => x.trim().split("=")).filter(x => x.length === 2 && x[1].trim() === p.slug).map(x => x[0].trim()).filter(h => /^[a-z0-9.-]+$/i.test(h));
  const urlCond = [`current_url LIKE '${lit(base)}%'`, ...homes.flatMap(h => [`current_url = 'https://${h}/'`, `current_url LIKE 'https://${lit(h)}/?%'`, `current_url LIKE 'https://${lit(h)}/#%'`])].join(" OR ");
  // PostHog stores x, y and viewport_width divided by scale_factor (16), so multiply all three back to pixels.
  const widths = device === "mobile" ? "viewport_width * scale_factor < 768" : "viewport_width * scale_factor >= 1024";
  const d = Math.max(1, Math.min(90, Number(days) || 30));
  const q = `SELECT round(x * scale_factor) AS px, round(y * scale_factor) AS py, viewport_width * scale_factor AS vw, type, pointer_target_fixed AS fixed, count() AS n
    FROM heatmaps WHERE timestamp > now() - INTERVAL ${d} DAY AND (${urlCond}) AND ${widths} AND type IN ('click','rageclick')
    GROUP BY px, py, vw, type, fixed ORDER BY n DESC LIMIT 5000`;
  const r = await fetch(`${env.POSTHOG_API_HOST || "https://us.posthog.com"}/api/projects/${env.POSTHOG_PROJECT_ID}/query/`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + env.POSTHOG_PERSONAL_KEY }, body: JSON.stringify({ query: { kind: "HogQLQuery", query: q } }) });
  if (!r.ok) return { ok: false, error: "PostHog " + r.status + " " + (await r.text()).slice(0, 200) };
  const rows = ((await r.json()).results || []).map(([x, y, vw, type, fixed, n]) => ({ x, y, vw, rage: type === "rageclick", fixed: !!fixed, n }));
  return { ok: true, url: base, device, days: d, clicks: rows.filter(r => !r.rage).reduce((a, r) => a + r.n, 0), rage: rows.filter(r => r.rage).reduce((a, r) => a + r.n, 0), points: rows };
}
// Clarity keeps recordings 30 days and PostHog's free tier rolls off too, so every day we write one small record
// per day to KV (ledger:YYYY-MM-DD). Nothing in it ever expires.
const melbDate = (d = new Date(), env) => { try { const f = new Intl.DateTimeFormat("en-CA", { timeZone: (env && env.TIMEZONE) || "Australia/Melbourne", year: "numeric", month: "2-digit", day: "2-digit" }); return f.format(d); } catch (e) { return d.toISOString().slice(0, 10); } };
async function posthogDay(env, day) {
  if (!env.POSTHOG_PERSONAL_KEY || !env.POSTHOG_PROJECT_ID) return null;
  const q = `SELECT properties.page AS page, properties.variant AS variant,
    countIf(event = '$pageview') AS views, uniqIf(distinct_id, event = '$pageview') AS visitors, uniqIf(distinct_id, event IN ('lead_submitted','form_completed')) AS leads
    FROM events WHERE timestamp >= toDateTime('${day} 00:00:00', '${(env.TIMEZONE || "Australia/Melbourne").replace(/'/g, "")}') AND timestamp < toDateTime('${day} 00:00:00', '${(env.TIMEZONE || "Australia/Melbourne").replace(/'/g, "")}') + INTERVAL 1 DAY AND event IN ('$pageview','lead_submitted','form_completed') GROUP BY page, variant`;
  const r = await fetch(`${env.POSTHOG_API_HOST || "https://us.posthog.com"}/api/projects/${env.POSTHOG_PROJECT_ID}/query/`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + env.POSTHOG_PERSONAL_KEY }, body: JSON.stringify({ query: { kind: "HogQLQuery", query: q } }) });
  if (!r.ok) return { _error: "PostHog " + r.status + " " + (await r.text()).slice(0, 300) };
  const out = {};
  for (const [page, variant, views, visitors, leads] of (await r.json()).results || []) {
    if (!page) continue;
    const s = (out[page] = out[page] || { views: 0, visitors: 0, leads: 0, a: { v: 0, l: 0 }, b: { v: 0, l: 0 } });
    s.views += views; s.visitors += visitors; s.leads += leads;
    if (variant === "a" || variant === "b") { s[variant].v += visitors; s[variant].l += leads; }
  }
  return out;
}
async function clarityDay(env) {
  if (!env.CLARITY_API_TOKEN) return null;
  try {
    const r = await fetch("https://www.clarity.ms/export-data/api/v1/project-live-insights?numOfDays=1&dimension1=URL", { headers: { Authorization: "Bearer " + env.CLARITY_API_TOKEN, Accept: "application/json" } });
    if (!r.ok) return { error: "Clarity " + r.status + " " + (await r.text()).slice(0, 120) };
    const data = await r.json();
    const byUrl = {};
    for (const m of Array.isArray(data) ? data : []) {
      for (const row of m.information || []) {
        const u = row.URL || row.Url || row.url || "_all"; let slug = "_all";
        try { const path = new URL(u).pathname.replace(/^\/|\/$/g, ""); slug = path || "home"; } catch (e) {}
        const t = (byUrl[slug] = byUrl[slug] || {});
        const num = v => (v == null || v === "" ? null : Number(v));
        if (m.metricName === "Traffic") { t.sessions = num(row.totalSessionCount); t.bots = num(row.totalBotSessionCount); t.users = num(row.distinctUserCount); t.pages_per_session = num(row.PagesPerSessionPercentage); }
        else if (m.metricName === "ScrollDepth") t.scroll_depth = num(row.AverageScrollDepth);
        else if (m.metricName === "EngagementTime") { t.total_time = num(row.totalTime); t.active_time = num(row.activeTime); }
        else if (m.metricName === "RageClickCount") t.rage_clicks = num(row.subTotal ?? row.sessionsCount);
        else if (m.metricName === "DeadClickCount") t.dead_clicks = num(row.subTotal ?? row.sessionsCount);
        else if (m.metricName === "QuickbackClick") t.quickbacks = num(row.subTotal ?? row.sessionsCount);
        else if (m.metricName === "ExcessiveScroll") t.excessive_scroll = num(row.subTotal ?? row.sessionsCount);
        else if (m.metricName === "ScriptErrorCount") t.script_errors = num(row.subTotal ?? row.sessionsCount);
        else if (m.metricName === "ErrorClickCount") t.error_clicks = num(row.subTotal ?? row.sessionsCount);
      }
    }
    return { pages: byUrl, raw: data };
  } catch (e) { return { error: String(e) }; }
}
async function writeLedger(env, day, { force = false, withClarity = true } = {}) {
  const key = "ledger:" + day;
  const existing = await env.DB.get(key, "json");
  if (existing && !force && (!withClarity || existing.clarity)) return existing;
  let posthog = await posthogDay(env, day); let posthog_error;
  if (posthog && posthog._error) { posthog_error = posthog._error; posthog = null; }
  const clarity = withClarity ? await clarityDay(env) : (existing && existing.clarity) || null;
  const rec = { day, written: new Date().toISOString(), posthog: posthog || (existing && existing.posthog) || {}, clarity: clarity && !clarity.error ? { pages: clarity.pages } : (existing && existing.clarity) || null, clarity_error: clarity && clarity.error ? clarity.error : undefined, posthog_error };
  await env.DB.put(key, JSON.stringify(rec));
  return rec;
}
async function ledgerTick(env) {
  // Runs with the 6-hourly cron. Once per day (Melbourne), after midnight, record yesterday. Clarity's export is "last N days"
  // ending now, so the 1-day pull at the first run after midnight is yesterday's traffic.
  const y = melbDate(new Date(Date.now() - 86400e3), env);
  const last = await env.DB.get("ledger:last");
  if (last === y) return;
  await writeLedger(env, y);
  await env.DB.put("ledger:last", y);
}
async function readLedger(env, from, to) {
  const list = await env.DB.list({ prefix: "ledger:", limit: 1000 });
  const keys = list.keys.map(k => k.name).filter(k => k !== "ledger:last" && (!from || k.slice(7) >= from) && (!to || k.slice(7) <= to)).sort();
  return (await Promise.all(keys.map(k => env.DB.get(k, "json")))).filter(Boolean);
}


// ---------- People: one profile per email, built from every opt-in (Saad Pages + Leadpages), MailerLite and PostHog ----------
async function kvKeys(env, prefix) {
  let keys = [], cursor;
  do { const l = await env.DB.list({ prefix, limit: 1000, cursor }); keys = keys.concat(l.keys.map(k => k.name)); cursor = l.list_complete ? null : l.cursor; } while (cursor);
  return keys;
}
async function kvAll(env, prefix) {
  let keys = [], cursor; 
  do { const l = await env.DB.list({ prefix, limit: 1000, cursor }); keys = keys.concat(l.keys.map(k => k.name)); cursor = l.list_complete ? null : l.cursor; } while (cursor);
  return (await Promise.all(keys.map(k => env.DB.get(k, "json")))).filter(Boolean);
}
async function peopleIndex(env, fresh = false) {
  const cached = !fresh && await env.DB.get("cache:people", "json");
  if (cached && Date.now() - cached.t < 24 * 3600e3) return cached.rows;
  const [live, bin, lp] = await Promise.all([kvAll(env, "lead:"), kvAll(env, "trash:lead:"), kvAll(env, "lplead:")]);
  const slim = (l, origin, binned) => ({ id: l.id, ts: l.ts, email: String(l.email || "").toLowerCase().trim(), name: l.name || "", phone: l.phone || "", instagram: l.instagram || "", ig: l.ig && l.ig.followers_count != null ? { followers_count: l.ig.followers_count, name: l.ig.name } : undefined, page: l.page || "", source: origin === "leadpages" ? (l.source_name || "") : (l.source || ""), campaign: l.campaign || "", variant: l.variant || "", group: l.group || "", synced: l.synced, origin, app: l.app || undefined, bin: binned || undefined });
  const rows = [...live.map(l => slim(l, l.app ? String(l.app).toLowerCase() : "saad-pages")), ...bin.map(l => slim(l, l.app ? String(l.app).toLowerCase() : "saad-pages", true)), ...lp.map(l => slim(l, "leadpages"))].sort((a, b) => String(b.ts).localeCompare(String(a.ts)));
  await env.DB.put("cache:people", JSON.stringify({ t: Date.now(), rows }), { expirationTtl: 86400 });
  return rows;
}
function peopleSummary(rows) {
  const by = {};
  for (const r of rows) {
    if (!r.email) continue;
    const p = (by[r.email] = by[r.email] || { email: r.email, names: [], phone: "", instagram: "", ig: undefined, first: r.ts, last: r.ts, optins: 0, pages: [], sources: [], origins: new Set() });
    p.optins++; if (r.ts < p.first) p.first = r.ts; if (r.ts > p.last) p.last = r.ts;
    if (r.name && !p.names.includes(r.name)) p.names.push(r.name);
    if (r.phone && !p.phone) p.phone = r.phone; if (r.instagram && !p.instagram) { p.instagram = r.instagram; p.ig = r.ig; }
    if (r.page && !p.pages.includes(r.page)) p.pages.push(r.page); if (r.source && !p.sources.includes(r.source)) p.sources.push(r.source);
    p.origins.add(r.origin);
  }
  return Object.values(by).map(p => { const local = p.email.split("@")[0]; const real = p.names.filter(n => n.toLowerCase() !== local.toLowerCase() && /\s/.test(n.trim())); const single = p.names.filter(n => n.toLowerCase() !== local.toLowerCase()); return { ...p, name: real[0] || single[0] || p.names[0] || "", origins: [...p.origins] }; }).sort((a, b) => b.optins - a.optins || String(b.last).localeCompare(String(a.last)));
}
async function mailerliteSubscriber(env, email) {
  if (emailProvider(env) !== "mailerlite" || !emailKey(env)) return null;
  try {
    const r = await fetch("https://connect.mailerlite.com/api/subscribers/" + encodeURIComponent(email), { headers: { Accept: "application/json", Authorization: "Bearer " + emailKey(env) } });
    if (r.status === 404) return { found: false };
    if (!r.ok) return { error: "MailerLite " + r.status };
    const d = (await r.json()).data || {};
    return { found: true, status: d.status, subscribed_at: d.subscribed_at, fields: d.fields || {}, groups: (d.groups || []).map(g => g.name), sent: d.sent, opens: d.opens_count, clicks: d.clicks_count, open_rate: d.open_rate, click_rate: d.click_rate, location: [d.fields && d.fields.city, d.fields && d.fields.country].filter(Boolean).join(", "), last_opened: d.opened_at, last_clicked: d.clicked_at, url: "https://dashboard.mailerlite.com/subscribers/" + d.id };
  } catch (e) { return { error: String(e) }; }
}
async function posthogPerson(env, email) {
  if (!env.POSTHOG_PERSONAL_KEY || !env.POSTHOG_PROJECT_ID) return null;
  const e = email.replace(/'/g, "");
  const q = `SELECT timestamp, event, properties.page, properties.variant, properties.$referring_domain, properties.$device_type, properties.$geoip_city_name, properties.$geoip_country_name
    FROM events WHERE timestamp > toDateTime('2026-10-01 00:00:00') AND event IN ('$pageview','lead_submitted') AND distinct_id = '${e}' ORDER BY timestamp DESC LIMIT 300`;
  try {
    const r = await fetch(`${env.POSTHOG_API_HOST || "https://us.posthog.com"}/api/projects/${env.POSTHOG_PROJECT_ID}/query/`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + env.POSTHOG_PERSONAL_KEY }, body: JSON.stringify({ query: { kind: "HogQLQuery", query: q } }) });
    if (!r.ok) return { error: "PostHog " + r.status };
    const rows = ((await r.json()).results || []).map(([ts, event, page, variant, ref, device, city, country]) => ({ ts, event, page, variant, ref, device, city, country }));
    const pages = {}; for (const x of rows) if (x.event === "$pageview" && x.page) pages[x.page] = (pages[x.page] || 0) + 1;
    return { events: rows, pages, first: rows.length ? rows[rows.length - 1].ts : null, last: rows.length ? rows[0].ts : null, device: rows.find(x => x.device)?.device, location: [rows.find(x => x.city)?.city, rows.find(x => x.country)?.country].filter(Boolean).join(", ") };
  } catch (e) { return { error: String(e) }; }
}

// ---------- router ----------
export default {
  async scheduled(event, env, ctx) { ctx.waitUntil(Promise.all([runHealth(env), ledgerTick(env).catch(() => {}), peopleIndex(env, true).catch(() => {})])); },
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const path = url.pathname;

    // Public lead endpoint (CORS so pages on any of Saad's domains can post here)
    const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" };
    if (path === "/api/lead" && req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (path === "/api/lead" && req.method === "POST") {
      let d; try { d = await req.json(); } catch { return json({ ok: false, error: "Bad request" }, 400); }
      if (d.website) return json({ ok: true }, 200, CORS); // honeypot
      const email = String(d.email || "").trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ ok: false, error: "Invalid email" }, 400, CORS);
      const page = await getPage(env, String(d.page || ""));
      const lead = {
        id: crypto.randomUUID(), ts: new Date().toISOString(),
        email, name: String(d.name || "").trim().slice(0, 120), phone: String(d.phone || "").trim().slice(0, 40),
        page: d.page || "", variant: d.variant || "", group_id: page?.mailerlite_group_id || "", group: page?.mailerlite_group || "",
        source: String(d.source || "direct").slice(0, 60).toLowerCase(), medium: String(d.medium || "").slice(0, 60), campaign: String(d.campaign || "").slice(0, 120),
        fbclid: !!d.fbclid,
      };
      if (lead.fbclid && (lead.source === "direct" || /facebook|instagram|l\.instagram|lm\.facebook/.test(lead.source))) { lead.source = lead.source === "direct" ? "meta-ad" : lead.source; }
      const ml = await syncLead(env, lead);
      lead.synced = ml.ok; lead.sync_error = ml.ok ? "" : ml.error;
      await env.DB.put(`lead:${lead.ts}:${lead.id}`, JSON.stringify(lead));
      ctx.waitUntil(env.DB.delete("cache:people"));
      const count = Number((await env.DB.get("leads:count")) || 0) + 1;
      await env.DB.put("leads:count", String(count));
      // Lead is stored either way; a MailerLite hiccup shouldn't lose the visitor.
      ctx.waitUntil(notifyLead(env, lead));
      return json({ ok: true, synced: ml.ok, id: lead.id }, 200, CORS);
    }

    // Images stored in KV (uploaded from the admin)
    const im = path.match(/^\/i\/([a-z0-9-]+\.[a-z0-9]+)$/);
    if (im && req.method === "GET") {
      const obj = await env.DB.getWithMetadata("img:" + im[1], "arrayBuffer");
      if (!obj.value) return new Response("Not found", { status: 404 });
      const ih = { "Content-Type": obj.metadata?.type || "image/jpeg", "Cache-Control": "public, max-age=31536000, immutable", "Accept-Ranges": "bytes" };
      // Videos: phones (Safari) only play a file that answers byte-range requests.
      const rg = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("Range") || ""), size = obj.value.byteLength;
      if (rg && (rg[1] || rg[2])) {
        let start = rg[1] ? Number(rg[1]) : Math.max(0, size - Number(rg[2])), end = rg[1] && rg[2] ? Math.min(Number(rg[2]), size - 1) : size - 1;
        if (start >= size || start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
        return new Response(obj.value.slice(start, end + 1), { status: 206, headers: { ...ih, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) } });
      }
      return new Response(obj.value, { headers: ih });
    }

    // Health endpoint for the external monitor (token protected, no session needed)
    if (path === "/health") {
      if (!env.HEALTH_TOKEN || url.searchParams.get("token") !== env.HEALTH_TOKEN) return json({ ok: false, error: "Forbidden" }, 403);
      const fresh = url.searchParams.get("run") === "1";
      const r = fresh ? await runHealth(env) : (await env.DB.get("health:latest", "json")) || (await runHealth(env));
      return json(r);
    }

    // One-off import of Leadpages history (token-protected so it can be posted from the Leadpages tab in the browser).
    // Body: { leads: [[when "dd/mm/yyyy, hh:mm:ss", email, name, source_name], ...], stats: { slug: {views, visitors, conversions, rate, name} }, map: { "source name": slug } }
    if (path === "/api/import/leadpages" && req.method === "POST") {
      if (!((env.HEALTH_TOKEN && url.searchParams.get("token") === env.HEALTH_TOKEN) || (await checkSession(req, env)))) return json({ ok: false, error: "Forbidden" }, 403);
      const b = await req.json().catch(() => null); if (!b) return json({ ok: false, error: "Bad JSON" }, 400);
      const map = b.map || {};
      const slugFor = name => { const n = String(name || "").trim(); if (map[n]) return map[n]; const k = Object.keys(map).find(x => x.replace(/^[^\p{L}\p{N}]+/u, "").toLowerCase() === n.replace(/^[^\p{L}\p{N}]+/u, "").toLowerCase()); return k ? map[k] : ""; };
      let n = 0;
      for (const [i, row] of (b.leads || []).entries()) {
        const [when, email, name, source] = row; if (!email) continue;
        const m = /^(\d{2})\/(\d{2})\/(\d{4}),?\s*(\d{2}):(\d{2}):(\d{2})/.exec(when || "");
        const ts = m ? new Date(Date.UTC(+m[3], +m[2] - 1, +m[1], +m[4] - 11, +m[5], +m[6])).toISOString() : new Date().toISOString(); // Leadpages shows Melbourne time
        const id = "lp-" + ts.slice(0, 19).replace(/[-:T]/g, "") + "-" + i;
        await env.DB.put("lplead:" + ts + ":" + id, JSON.stringify({ id, ts, email: String(email).trim().toLowerCase(), name: name || "", page: slugFor(source), source_name: source || "", origin: "leadpages" }));
        n++;
      }
      let ps = 0;
      for (const [slug, st] of Object.entries(b.stats || {})) {
        const p = await getPage(env, slug); if (!p) continue;
        p.lp_history = { views: +st.views || 0, visitors: +st.visitors || 0, conversions: +st.conversions || 0, rate: st.rate || "", name: st.name || "", imported: new Date().toISOString() };
        await env.DB.put("page:" + slug, JSON.stringify(p)); ps++;
      }
      let ab = 0;
      for (const [slug, variants] of Object.entries(b.ab || {})) {
        const p = await getPage(env, slug); if (!p) continue;
        p.lp_ab_history = variants; await env.DB.put("page:" + slug, JSON.stringify(p)); ab++;
      }
      return json({ ok: true, leads: n, pages: ps, ab }, 200, { "Access-Control-Allow-Origin": "*" });
    }
    if (path === "/api/import/leadpages" && req.method === "OPTIONS") return new Response(null, { headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "Content-Type" } });
    if (path === "/admin/builder.js") return new Response(builderJs, { headers: { "Content-Type": "application/javascript; charset=utf-8", "Cache-Control": "no-cache" } });

    if (path === "/api/lead/instagram" && req.method === "OPTIONS") return new Response(null, { status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" } });
    if (path === "/api/lead/instagram" && req.method === "POST") {
      const C = { "Access-Control-Allow-Origin": "*" };
      let d; try { d = await req.json(); } catch { return json({ ok: false }, 400, C); }
      const handle = String(d.instagram || "").trim().replace(/^@/, "").slice(0, 40);
      if (!/^[A-Za-z0-9._]{1,30}$/.test(handle)) return json({ ok: false, error: "Invalid handle" }, 400, C);
      const key = d.lead ? await findLeadKey(env, String(d.lead).slice(0, 60)) : null;
      if (!key) return json({ ok: true, stored: false }, 200, C);
      const lead = await env.DB.get(key, "json");
      lead.instagram = handle;
      lead.ig = await igLookup(env, handle);
      await env.DB.put(key, JSON.stringify(lead));
      ctx.waitUntil(notifyLead(env, lead, "Lead added Instagram"));
      return json({ ok: true, stored: true }, 200, C);
    }

    // Admin UI
    if (path === "/admin" || path === "/admin/") {
      await ensureSeed(env);
      return html(adminHtml, 200, { "X-Robots-Tag": "noindex" });
    }

    // Auth
    if (path === "/api/login" && req.method === "POST") {
      const { email, password } = await req.json().catch(() => ({}));
      const ok = email && password && email.toLowerCase() === (env.ADMIN_EMAIL || "").toLowerCase() && password === env.ADMIN_PASSWORD;
      if (!ok) return json({ ok: false, error: "Wrong email or password" }, 401);
      const tok = await makeSession(env, email.toLowerCase());
      return json({ ok: true }, 200, { "Set-Cookie": `sos_session=${tok}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=1209600` });
    }
    if (path === "/api/logout") return json({ ok: true }, 200, { "Set-Cookie": "sos_session=; Path=/; Max-Age=0" });

    if (path.startsWith("/api/")) {
      const user = await checkSession(req, env);
      if (!user) return json({ ok: false, error: "Not signed in" }, 401);

      if (path === "/api/prefs") {
        if (req.method === "POST") { const b = await req.json().catch(() => ({})); const cur = (await env.DB.get("cfg:prefs", "json")) || {}; Object.assign(cur, b); await env.DB.put("cfg:prefs", JSON.stringify(cur)); return json({ ok: true, prefs: cur }); }
        return json({ ok: true, prefs: (await env.DB.get("cfg:prefs", "json")) || {} });
      }
      if (path === "/api/me") return json({ ok: true, email: user, brand: env.BRAND_NAME || "Saad Pages", email_provider: emailProvider(env), email_provider_name: PROVIDER_NAMES[emailProvider(env)] || emailProvider(env), timezone: env.TIMEZONE || "Australia/Melbourne", posthog: !!env.POSTHOG_KEY, clarity: env.CLARITY_ID || "", mailerlite: !!emailKey(env) || emailProvider(env) === "webhook" || emailProvider(env) === "none", notify: !!(env.RESEND_API_KEY && env.NOTIFY_TO), notify_to: env.NOTIFY_TO || "", notify_error: await env.DB.get("notify:last_error"), host: url.host });
      if (path === "/api/notify/test" && req.method === "POST") {
        await env.DB.delete("notify:last_error");
        await notifyLead(env, { ts: new Date().toISOString(), email: user, name: "Test lead", phone: "", page: "test", variant: "a", group: "(test)", synced: true });
        const err = await env.DB.get("notify:last_error");
        return json({ ok: !err, error: err || "" });
      }

      if (path === "/api/pages" && req.method === "GET") {
        // List view only needs metadata. Full HTML/CSS/builder JSON (several MB across all pages) comes from /api/pages/<slug>.
        const HEAVY = new Set(["html", "css", "gjs", "cards"]);
        const pages = (await listPages(env)).map(p => { const o = {}; for (const k in p) if (!HEAVY.has(k)) o[k] = p[k]; o._light = true;
          const m = typeof p.html === "string" && p.html.length < 1500 && /http-equiv="refresh"[^>]*url=([^"]+)"/.exec(p.html);
          if (m) o.redirect_to = m[1]; return o; });
        return json({ ok: true, pages });
      }

      if (path === "/api/pages" && req.method === "POST") {
        const p = await req.json().catch(() => null);
        if (!p || !slugOk(p.slug || "") || RESERVED.has(p.slug)) return json({ ok: false, error: "Slug must be lowercase letters, numbers and hyphens" }, 400);
        if (p._light) return json({ ok: false, error: "Refusing to save a list-view copy of the page (it has no HTML). Open the page and save from there." }, 400);
        const existing = await getPage(env, p.slug);
        if (existing && p._create) return json({ ok: false, error: "That slug already exists" }, 409);
        if (existing && p._loaded_at && existing.updated_at && existing.updated_at > p._loaded_at && !p._force)
          return json({ ok: false, stale: true, error: "This page was changed since you opened it (" + new Date(existing.updated_at).toLocaleString("en-AU", { timeZone: (env.TIMEZONE || "Australia/Melbourne") }) + "). Reload to get the latest version, or save again to overwrite." }, 409);
        delete p._create; delete p._loaded_at; delete p._force; delete p._link_from;
        p.created_at = existing?.created_at || new Date().toISOString();
        return json({ ok: true, page: await savePage(env, p) });
      }

      const m = path.match(/^\/api\/pages\/([a-z0-9-]+)$/);
      if (m && req.method === "DELETE") { await deletePage(env, m[1]); return json({ ok: true }); }
      if (m && req.method === "GET") { const p = await getPage(env, m[1]); return p ? json({ ok: true, page: p }) : json({ ok: false }, 404); }

      if (path === "/api/preview" && req.method === "POST") {
        const p = await req.json().catch(() => ({}));
        return html(render({ ...p, ab_test: false }, { ...env, POSTHOG_KEY: "" }));
      }

      if (path === "/api/upload" && req.method === "POST") {
        const form = await req.formData();
        const f = form.get("file");
        if (!f || typeof f === "string") return json({ ok: false, error: "No file" }, 400);
        const isVideo = f.type === "video/mp4";
        if (f.size > (isVideo ? 20 : 8) * 1024 * 1024) return json({ ok: false, error: isVideo ? "Max 20 MB for a video" : "Max 8 MB" }, 400);
        const ext = ({ "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/svg+xml": "svg", "video/mp4": "mp4" })[f.type];
        if (!ext) return json({ ok: false, error: "Use JPG, PNG, WebP, GIF, SVG or an MP4 video" }, 400);
        const id = crypto.randomUUID().slice(0, 8) + "." + ext;
        await env.DB.put("img:" + id, await f.arrayBuffer(), { metadata: { type: f.type, name: f.name, size: f.size, ts: new Date().toISOString() } });
        const abs = (env.API_BASE || url.origin) + "/i/" + id;
        return json({ ok: true, url: "/i/" + id, id, absolute: abs, data: [{ src: abs, name: f.name, type: isVideo ? "video" : "image" }] });
      }
      if (path === "/api/images") {
        const list = await env.DB.list({ prefix: "img:" });
        return json({ ok: true, images: list.keys.map(k => ({ id: k.name.slice(4), url: "/i/" + k.name.slice(4), ...(k.metadata || {}) })) });
      }
      const rm = path.match(/^\/api\/pages\/([a-z0-9-]+)\/reset-stats$/);
      if (rm && req.method === "POST") {
        const pg = await getPage(env, rm[1]); if (!pg) return json({ ok: false }, 404);
        pg.stats_since = new Date().toISOString();
        await env.DB.put("page:" + pg.slug, JSON.stringify(pg));
        await env.DB.delete("cache:stats");
        return json({ ok: true, stats_since: pg.stats_since });
      }
      if (path === "/api/find") return json({ ok: true, ...findLinks(url.searchParams.get("name") || "", url.searchParams.get("email") || "") });
      if (path === "/api/ledger") return json({ ok: true, days: await readLedger(env, url.searchParams.get("from") || "", url.searchParams.get("to") || "") });
      if (path === "/api/ledger.csv") {
        const days = await readLedger(env, url.searchParams.get("from") || "", url.searchParams.get("to") || "");
        const rows = ["day,page,views,visitors,leads,visitors_a,leads_a,visitors_b,leads_b,clarity_sessions,clarity_users,scroll_depth,active_time,total_time,rage_clicks,dead_clicks,quickbacks"];
        for (const d of days) { const slugs = new Set([...Object.keys(d.posthog || {}), ...Object.keys((d.clarity && d.clarity.pages) || {})]); for (const sl of slugs) { const p = (d.posthog || {})[sl] || {}, c = ((d.clarity && d.clarity.pages) || {})[sl] || {}; rows.push([d.day, sl, p.views, p.visitors, p.leads, p.a && p.a.v, p.a && p.a.l, p.b && p.b.v, p.b && p.b.l, c.sessions, c.users, c.scroll_depth, c.active_time, c.total_time, c.rage_clicks, c.dead_clicks, c.quickbacks].map(v => v == null ? "" : v).join(",")); } }
        return new Response(rows.join("\n"), { headers: { "Content-Type": "text/csv", "Content-Disposition": "attachment; filename=page-history.csv" } });
      }
      if (path === "/api/ledger/backfill" && req.method === "POST") {
        // One-off: write PostHog history for every day since `from` (no Clarity, which only exports the last 3 days).
        const from = url.searchParams.get("from") || "2026-09-01"; const to = melbDate(new Date(Date.now() - 86400e3), env);
        let n = 0; for (let d = new Date(from + "T00:00:00Z"); d.toISOString().slice(0, 10) <= to; d.setUTCDate(d.getUTCDate() + 1)) { await writeLedger(env, d.toISOString().slice(0, 10), { force: true, withClarity: false }); n++; }
        return json({ ok: true, days: n });
      }
      if (path === "/api/ledger/run" && req.method === "POST") { const day = url.searchParams.get("day") || melbDate(new Date(Date.now() - 86400e3), env); return json({ ok: true, rec: await writeLedger(env, day, { force: true }) }); }
      if (path === "/api/lists") return json({ ok: true, provider: emailProvider(env), lists: await listLists(env, url.searchParams.get("fresh") === "1") });
      if (path === "/api/stats") return json(await posthogStats(env));
      if (path === "/api/heatmap") {
        const hp = await getPage(env, url.searchParams.get("page") || "");
        if (!hp) return json({ ok: false, error: "No such page" }, 404);
        return json(await posthogHeatmap(env, hp, url.searchParams.get("device") === "mobile" ? "mobile" : "desktop", url.searchParams.get("days")));
      }
      if (path === "/api/health") return json(url.searchParams.get("run") === "1" ? await runHealth(env) : (await env.DB.get("health:latest", "json")) || { ok: null, checks: [] });
      if (path === "/api/snapshots") {
        const snaps = await env.DB.list({ prefix: "snap:" });
        return json({ ok: true, snapshots: snaps.keys.map(k => k.name.slice(5)).sort().reverse(), last: await env.DB.get("backup:last", "json") });
      }
      const sm = path.match(/^\/api\/snapshots\/(.+)$/);
      if (sm) { const b = await env.DB.get("snap:" + decodeURIComponent(sm[1])); return b ? new Response(b, { headers: { "Content-Type": "application/json", "Content-Disposition": "attachment; filename=sos-pages-snapshot.json" } }) : json({ ok: false }, 404); }
      if (path === "/api/export") {
        const pages = await listPages(env);
        return new Response(JSON.stringify({ exported_at: new Date().toISOString(), pages }, null, 2), { headers: { "Content-Type": "application/json", "Content-Disposition": "attachment; filename=sos-pages-export.json" } });
      }
      const hm = path.match(/^\/api\/history\/([a-z0-9-]+)$/);
      if (hm) {
        const list = await env.DB.list({ prefix: `hist:${hm[1]}:` });
        const keys = list.keys.map(k => k.name).sort().reverse();
        const versions = await Promise.all(keys.map(k => env.DB.get(k, "json")));
        return json({ ok: true, versions: versions.filter(Boolean).map(v => ({ updated_at: v.updated_at, headline: v.headline, status: v.status, page: v })) });
      }

      if (path === "/api/leads") {
        // Keys are lead:<ISO time>:<id>, so the newest 200 are the last 200 names once every page of the list is read.
        const keys = (await kvKeys(env, "lead:")).sort().reverse().slice(0, 200);
        const leads = await Promise.all(keys.map(k => env.DB.get(k, "json")));
        return json({ ok: true, leads: leads.filter(Boolean), total: Number((await env.DB.get("leads:count")) || 0) });
      }

      const ld = path.match(/^\/api\/leads\/([^/]+)\/(trash|restore)$/);
      if (ld && req.method === "POST") {
        const id = decodeURIComponent(ld[1]);
        const from = ld[2] === "trash" ? "lead:" : "trash:lead:", to = ld[2] === "trash" ? "trash:lead:" : "lead:";
        const list = await env.DB.list({ prefix: from, limit: 1000 });
        const key = list.keys.map(k => k.name).find(k => k.endsWith(":" + id));
        if (!key) return json({ ok: false, error: "Not found" }, 404);
        const l = await env.DB.get(key, "json");
        l.trashed_at = ld[2] === "trash" ? new Date().toISOString() : undefined;
        await env.DB.put(to + key.slice(from.length), JSON.stringify(l));
        await env.DB.delete(key); await env.DB.delete("cache:people");
        return json({ ok: true });
      }
      if (path === "/api/leads/stats") {
        // Counts come from key names (lead:<ISO time>:<id>), so they stay exact however many leads there are.
        // A Worker may make about 1,000 KV reads per request, so the page and source breakdowns read the newest 900 leads
        // of the last 30 days and scale up to the 30-day total.
        const allKeys = await kvKeys(env, "lead:"), now = Date.now(), day = 864e5;
        const keyTs = k => Date.parse(k.slice(5, 29));
        const tzDay = ts => new Date(new Date(ts).toLocaleString("en-US", { timeZone: (env.TIMEZONE || "Australia/Melbourne") })).toDateString();
        const today = tzDay(now);
        const k30 = allKeys.filter(k => now - keyTs(k) < 30 * day);
        const k7 = k30.filter(k => now - keyTs(k) < 7 * day), k1 = k7.filter(k => tzDay(keyTs(k)) === today);
        const sample = (await Promise.all(k30.sort().reverse().slice(0, 900).map(k => env.DB.get(k, "json")))).filter(Boolean);
        const scale = sample.length ? k30.length / sample.length : 1;
        const count = (arr, key) => { const m = {}; arr.forEach(l => { const k = (l[key] || "unknown").toString(); m[k] = (m[k] || 0) + 1; }); return Object.entries(m).map(([k, n]) => [k, Math.round(n * scale)]).sort((a, b) => b[1] - a[1]); };
        const firstTs = allKeys.length ? Math.min(...allKeys.map(keyTs).filter(Number.isFinite)) : now;
        const daysTracked = Math.max(1, Math.ceil((now - firstTs) / day));
        // last 14 days series
        const series = []; for (let n = 13; n >= 0; n--) { const dstr = tzDay(now - n * day); series.push({ day: dstr.slice(0, 10), n: k30.filter(k => tzDay(keyTs(k)) === dstr).length }); }
        return json({ ok: true, total: allKeys.length, today: k1.length, week: k7.length, month: k30.length, per_day_30: +(k30.length / Math.min(30, daysTracked)).toFixed(2), days_tracked: daysTracked,
          by_page: count(sample, "page"), by_source: count(sample, "source"), by_campaign: count(sample.filter(l => l.campaign), "campaign"), by_variant: count(sample, "variant"), series });
      }
      if (path === "/api/leads/leadpages") {
        const list = await env.DB.list({ prefix: "lplead:", limit: 1000 });
        let keys = list.keys.map(k => k.name); let cursor = list.cursor;
        while (!list.list_complete && cursor) { const more = await env.DB.list({ prefix: "lplead:", limit: 1000, cursor }); keys = keys.concat(more.keys.map(k => k.name)); if (more.list_complete) break; cursor = more.cursor; }
        keys.sort().reverse();
        const leads = (await Promise.all(keys.map(k => env.DB.get(k, "json")))).filter(Boolean);
        const by_page = {}; leads.forEach(l => { const k = l.page || l.source_name || "?"; by_page[k] = (by_page[k] || 0) + 1; });
        return json({ ok: true, total: leads.length, leads: url.searchParams.get("summary") ? [] : leads, by_page: Object.entries(by_page).sort((a, b) => b[1] - a[1]), first: leads.length ? leads[leads.length - 1].ts : null, last: leads.length ? leads[0].ts : null });
      }
      if (path === "/api/people") { const rows = await peopleIndex(env, url.searchParams.get("fresh") === "1"); return json({ ok: true, people: peopleSummary(rows), total_optins: rows.length }); }
      if (path === "/api/person") {
        const email = String(url.searchParams.get("email") || "").toLowerCase().trim(); if (!email) return json({ ok: false, error: "email required" }, 400);
        const only = url.searchParams.get("only") || "";
        if (only === "ml" || only === "ph") {
          // Cached 10 min per person so reopening a profile is instant.
          const ck = `cache:person:${only}:${email}`; const hit = url.searchParams.get("fresh") ? null : await env.DB.get(ck, "json");
          if (hit) return json({ ok: true, ...hit, cached: true });
          const out = only === "ml" ? { mailerlite: await mailerliteSubscriber(env, email) } : { posthog: await posthogPerson(env, email) };
          if (!(out.mailerlite && out.mailerlite.error) && !(out.posthog && out.posthog.error)) ctx.waitUntil(env.DB.put(ck, JSON.stringify(out), { expirationTtl: 600 }));
          return json({ ok: true, ...out });
        }
        const rows = (await peopleIndex(env)).filter(r => r.email === email);
        const summary = peopleSummary(rows)[0] || { email, name: "", names: [], optins: 0, pages: [], sources: [], origins: [] };
        if (only === "optins") return json({ ok: true, person: summary, optins: rows, find: findLinks(summary.name, email) });
        const [ml, ph] = await Promise.all([mailerliteSubscriber(env, email), posthogPerson(env, email)]);
        return json({ ok: true, person: summary, optins: rows, mailerlite: ml, posthog: ph, find: findLinks(summary.name, email) });
      }
      if (path === "/api/leads/trash") {
        const list = await env.DB.list({ prefix: "trash:lead:", limit: 500 });
        const leads = await Promise.all(list.keys.map(k => k.name).sort().reverse().map(k => env.DB.get(k, "json")));
        return json({ ok: true, leads: leads.filter(Boolean) });
      }
      if (path === "/api/leads.csv") {
        const list = await env.DB.list({ prefix: "lead:", limit: 1000 });
        const leads = (await Promise.all(list.keys.map(k => env.DB.get(k.name, "json")))).filter(Boolean);
        const row = l => [l.ts, l.email, l.name, l.phone, l.page, l.variant, l.group, l.synced ? "yes" : "no"].map(v => `"${String(v || "").replace(/"/g, '""')}"`).join(",");
        return new Response(["time,email,name,phone,page,variant,group,synced", ...leads.map(row)].join("\n"), { headers: { "Content-Type": "text/csv", "Content-Disposition": "attachment; filename=leads.csv" } });
      }

      return json({ ok: false, error: "Not found" }, 404);
    }

    // Favicons: served per host from our own images (never from Leadpages)
    if (/^\/(favicon\.(ico|png)|apple-touch-icon(-precomposed)?\.png)$/.test(path) && req.method === "GET") {
      const ic = iconsFor(url.hostname, env);
      const id = (path.startsWith("/apple") ? ic.apple : ic.icon).replace(/^\/i\//, "");
      const obj = await env.DB.getWithMetadata("img:" + id, "arrayBuffer");
      if (!obj || !obj.value) return new Response("Not found", { status: 404 });
      return new Response(obj.value, { headers: { "Content-Type": obj.metadata?.type || "image/png", "Cache-Control": "public, max-age=86400" } });
    }
    // Public pages: /slug/ (trailing slash enforced for clean URLs)
    if (path === "/") {
      // Root of each domain: HOME_BY_HOST = "pages.example.com=home,offers.example.com=offer"; falls back to a page with slug "home".
      const map = Object.fromEntries((env.HOME_BY_HOST || "").split(",").map(x => x.trim().split("=")).filter(x => x.length === 2));
      const home = await getPage(env, map[url.hostname] || "home");
      if (home && home.status === "live") return html(brandIcons(render(home, env), url.hostname, env), 200, { "Cache-Control": "public, max-age=60" });
      return html(`<!doctype html><title>${String(env.BRAND_NAME || "Saad Pages").replace(/[&<>]/g, "")}</title>`, 200);
    }
    // Old Leadpages URLs used underscores and capitals (/lp_female_2, /Blood_02): send them to the hyphenated slug.
    const legacy = path.match(/^\/([A-Za-z0-9_-]+)\/?$/);
    if (legacy && req.method === "GET" && /[A-Z_]/.test(legacy[1])) {
      const slug = legacy[1].toLowerCase().replace(/_/g, "-");
      if (await getPage(env, slug)) return Response.redirect(url.origin + "/" + slug + "/" + url.search, 301);
    }
    const pm = path.match(/^\/([a-z0-9-]+)\/?$/);
    if (pm && req.method === "GET") {
      if (!path.endsWith("/")) return Response.redirect(url.origin + path + "/" + url.search, 301);
      // Per-host slug aliases, e.g. SLUG_ALIASES = "offers.example.com:blood=blood-analysis" (offers.../blood/ is a different page from pages.../blood/)
      const aliases = Object.fromEntries((env.SLUG_ALIASES || "").split(",").map(x => x.trim()).filter(Boolean).map(x => { const [host, pair] = x.split(":"); const [from, to] = (pair || "").split("="); return [host + "/" + from, to]; }));
      const p = await getPage(env, aliases[url.hostname + "/" + pm[1]] || pm[1]);
      if (p && p.status !== "live" && url.searchParams.has("preview") && (await checkSession(req, env))) {
        // Signed-in admin can preview a draft at /<slug>/?preview
        const banner = `<div style="position:fixed;top:0;left:0;right:0;z-index:2147483647;background:#B8924A;color:#16130B;font:600 13px/1 DM Sans,Arial,sans-serif;text-align:center;padding:8px;letter-spacing:.06em">DRAFT PREVIEW · not public</div>`;
        const prev = render(p, env).replace(/<body([^>]*)>/i, `<body$1>${banner}`);
        return html(url.searchParams.get("thumb") === "1" ? thumbMode(prev) : prev, 200, { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" });
      }
      // An app page lives somewhere else (its own Worker or site) and is listed here for its numbers: send visitors to it.
      if (p && p.type === "external" && p.status === "live" && /^https:\/\//.test(p.url || "")) return Response.redirect(p.url, 302);
      if (!p || p.status !== "live") return (await leadpagesFallback(req, env)) || html("<!doctype html><title>Not found</title><p style='font-family:sans-serif;padding:40px'>Page not found.</p>", 404);
      if (url.searchParams.get("thumb") === "1") return html(thumbMode(brandIcons(render(p, env), url.hostname, env)), 200, { "Cache-Control": "public, max-age=300" });
      return html(brandIcons(render(p, env), url.hostname, env), 200, { "Cache-Control": "public, max-age=60" });
    }
    return (await leadpagesFallback(req, env)) || new Response("Not found", { status: 404 });
  },
};

// Per-host favicon config: FAVICON_BY_HOST = "pages.example.com=/i/icon.png|/i/apple.png,offers...=/i/a.png|/i/b.png"; first entry is the default.
function iconsFor(host, env) {
  const entries = (env.FAVICON_BY_HOST || "").split(",").map(x => x.trim()).filter(Boolean).map(x => { const [h, v] = x.split("="); const [icon, apple] = (v || "").split("|"); return [h, { icon, apple: apple || icon }]; });
  const map = Object.fromEntries(entries);
  return map[host] || entries[0]?.[1] || { icon: "", apple: "" };
}
// Thumbnail mode (?thumb=1): used by the admin map previews. Media is replaced by a quiet placeholder so nothing can autoplay or make sound.
function thumbMode(htmlStr) {
  if (typeof htmlStr !== "string") return htmlStr;
  const css = `<style id="sos-thumb">iframe,video,audio{visibility:hidden!important}iframe[src*="spotlightr"],iframe[src*="youtube"],iframe[src*="vimeo"],video{background:#1a1a1a!important}</style>`;
  const js = `<script>document.addEventListener("DOMContentLoaded",function(){document.querySelectorAll("iframe").forEach(function(f){f.removeAttribute("src");f.removeAttribute("allow");});document.querySelectorAll("video,audio").forEach(function(v){try{v.pause();v.muted=true;v.removeAttribute("autoplay");v.src="";}catch(e){}});});</script>`;
  // Admin previews and the click map load pages with ?thumb=1: keep them out of every count (Meta pixel and Clarity become no-ops; PostHog drops them in before_send).
  const quiet = `<script>window.fbq=function(){};window.fbq.loaded=!0;window.clarity=function(){};</script>`;
  htmlStr = /<head[^>]*>/i.test(htmlStr) ? htmlStr.replace(/<head[^>]*>/i, m => m + quiet) : quiet + htmlStr;
  let out = htmlStr.replace(/<iframe\b([^>]*)\ssrc=/gi, "<iframe$1 data-thumb-src=").replace(/\sautoplay(=["'][^"']*["'])?/gi, " ");
  return out.includes("</head>") ? out.replace("</head>", css + js + "</head>") : css + js + out;
}
function brandIcons(htmlStr, host, env) {
  const ic = iconsFor(host, env);
  if (!ic.icon || typeof htmlStr !== "string") return htmlStr;
  const base = env.API_BASE || "";
  const stripped = htmlStr.replace(/<link\b[^>]*rel=["'][^"']*(?:icon|apple-touch-icon)[^"']*["'][^>]*>\s*/gi, "");
  const tags = `<link rel="icon" href="${base}${ic.icon}" type="image/png"><link rel="apple-touch-icon" href="${base}${ic.apple}">`;
  return stripped.includes("</head>") ? stripped.replace("</head>", tags + "</head>") : tags + stripped;
}

// Safety net during the Leadpages migration: on a host listed in LEADPAGES_FALLBACK_HOSTS, anything SOS Pages
// doesn't have is fetched from Leadpages' servers (via the proxied DNS record LEADPAGES_ORIGIN, a CNAME to
// custom-proxy.leadpages.net) with the original Host header, so old links keep working until every page is moved.
async function leadpagesFallback(req, env) {
  try {
    const url = new URL(req.url);
    const hosts = (env.LEADPAGES_FALLBACK_HOSTS || "").split(",").map(s => s.trim()).filter(Boolean);
    if (req.method !== "GET" || !hosts.includes(url.hostname) || !env.LEADPAGES_ORIGIN) return null;
    const r = await fetch(url.toString(), { headers: { "User-Agent": req.headers.get("User-Agent") || "", "Accept": req.headers.get("Accept") || "*/*" }, redirect: "manual", cf: { resolveOverride: env.LEADPAGES_ORIGIN } });
    if (r.status === 404) return null;
    const h = new Headers(r.headers); h.set("X-SOS-Source", "leadpages-fallback"); h.delete("Cache-Control");
    return new Response(r.body, { status: r.status, headers: h });
  } catch { return null; }
}
