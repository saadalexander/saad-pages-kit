// Page templates. Each takes the page record and site env and returns full HTML.

export const CSS = `
:root{--bg:#FFFFFF;--ink:#27272C;--muted:#686872;--panel:#F4F4F2;--line:#E3E3E0;--accent:#D2402F;--dark:#151B1F}
*{box-sizing:border-box}
html,body{margin:0;background:var(--bg);color:var(--ink);font-family:"DM Sans",system-ui,sans-serif;-webkit-font-smoothing:antialiased}
.wrap{max-width:1100px;margin:0 auto;padding:48px 20px}
.hero{display:grid;grid-template-columns:1.2fr 1fr;grid-template-areas:"copy side" "fan side";gap:0 56px;align-items:start}
.copy{grid-area:copy}.side{grid-area:side}.fanblock{grid-area:fan}
h1{font-family:Poppins,sans-serif;font-weight:700;font-size:clamp(32px,4.2vw,50px);line-height:1.08;letter-spacing:-.01em;margin:0 0 20px;text-transform:uppercase}
.sub{font-size:17px;line-height:1.55;margin:0 0 28px;max-width:54ch}
.label{font-size:11px;letter-spacing:.18em;text-transform:uppercase;color:var(--muted);margin:0 0 6px}
.included{font-weight:700;margin:0 0 4px}
.tags{color:var(--muted);font-size:14px;margin:0 0 28px}
.heroimg{width:100%;height:auto;border-radius:12px;display:block;margin-bottom:24px}
.cards{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}
.card{background:var(--dark);color:#fff;border-radius:10px;padding:14px 12px;min-height:120px;display:flex;flex-direction:column;justify-content:flex-end}
.card.start{background:var(--accent)}
.card small{font-size:10px;letter-spacing:.14em;text-transform:uppercase;opacity:.8;margin-bottom:6px}
.card strong{font-family:Poppins,sans-serif;font-size:14px;line-height:1.2}
.formcard{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:28px}
.side{position:sticky;top:24px}
.formcard h2{font-family:Poppins,sans-serif;font-size:22px;margin:0 0 18px;text-transform:uppercase}
.formcard input{width:100%;padding:14px;border:1px solid var(--line);border-radius:8px;background:#fff;font:inherit;font-size:16px;margin-bottom:10px}
.formcard input:focus{outline:2px solid var(--dark);outline-offset:1px}
.formcard button{width:100%;padding:16px;border:0;border-radius:8px;background:var(--accent);color:#fff;font:inherit;font-weight:700;font-size:16px;letter-spacing:.06em;text-transform:uppercase;cursor:pointer}
.formcard button[disabled]{opacity:.6;cursor:wait}
.fine{font-size:12px;color:var(--muted);margin:12px 0 0;text-align:center}
.err{color:var(--accent);font-size:13px;margin:-4px 0 10px}
.hp{position:absolute;left:-9999px;opacity:0;height:0;width:0}
.thanks{max-width:620px;margin:80px auto;text-align:center}
.thanks p{font-size:18px;line-height:1.5}
.card{position:relative;cursor:default;transition:transform .15s}
.card:hover{transform:translateY(-2px)}
.card .snip{font-size:12px;line-height:1.4;opacity:.92;margin-top:8px;font-weight:400}
.card .peek{font-size:10px;letter-spacing:.12em;text-transform:uppercase;opacity:.65;margin-top:8px}
.formcard button{transition:transform .12s,box-shadow .12s;font-size:19px;padding:19px;box-shadow:0 6px 18px rgba(210,64,47,.28);animation:sosglow 2.6s ease-in-out infinite}
@keyframes sosglow{0%,100%{box-shadow:0 6px 18px rgba(210,64,47,.28)}50%{box-shadow:0 8px 30px rgba(210,64,47,.55),0 0 0 6px rgba(210,64,47,.10)}}
@media (prefers-reduced-motion:reduce){.formcard button{animation:none}}
.formcard button:hover{transform:translateY(-1px);box-shadow:0 10px 24px rgba(210,64,47,.34)}
.formcard input::placeholder{color:#8a8a90}
.opt{font-size:11px;color:var(--muted);margin:-6px 0 10px 2px}
.proof{display:flex;align-items:center;gap:10px;margin:0 0 18px;font-size:14px;color:var(--ink)}
.proof .dot{width:8px;height:8px;border-radius:99px;background:#2F6B45;box-shadow:0 0 0 3px #E4EFE7}
.side{display:flex;flex-direction:column}
.figure{margin:18px 0 0;display:flex;gap:16px;align-items:flex-end}
.figure img{width:56%;max-width:260px;height:auto;display:block;flex:none;filter:drop-shadow(0 18px 24px rgba(0,0,0,.14))}
.figure .who{padding-bottom:24px}
.who strong{display:block;font-family:Poppins,sans-serif;font-size:15px;text-transform:uppercase;margin-bottom:2px}
.who em{display:block;font-style:normal;font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:var(--muted);margin-bottom:6px}
.who span{font-size:13px;color:var(--muted);line-height:1.45;display:block}
/* fanned card stack */
.fanwrap{max-width:600px;margin:8px 0 0}
.stage{position:relative;overflow:visible}
.fan{position:relative;height:300px;transform-origin:50% 100%;animation:fanSway 11s ease-in-out infinite;will-change:transform}
.fan.paused,.fan.paused .fcard>div{animation-play-state:paused}
@keyframes fanSway{0%,100%{transform:rotate(-.6deg)}50%{transform:rotate(.6deg)}}
.fcard{position:absolute;left:50%;bottom:40px;width:150px;height:192px;margin-left:-75px;transform-origin:50% 150%;transform:rotate(var(--r));transition:transform .9s cubic-bezier(.4,0,.2,1)}
.fcard>div{width:100%;height:100%;animation:fanFloat 7s ease-in-out infinite;animation-delay:var(--d);will-change:transform}
@keyframes fanFloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-4px)}}
.paper,.course{width:100%;height:100%;border:1px solid #e2ddd1;border-radius:9px;overflow:hidden;position:relative;box-shadow:0 12px 26px rgba(34,32,28,.28);background:#fff}
.paper img{width:100%;height:100%;object-fit:cover;object-position:top;display:block}
.course{background:#191512;display:flex;flex-direction:column}
.thumb{width:100%;aspect-ratio:16/9;background:#000}
.thumb img{width:100%;height:100%;object-fit:cover;display:block}
.cmeta{flex:1;padding:9px 10px;display:flex;flex-direction:column;justify-content:center;gap:3px}
.ckick{font:700 9px/1 Poppins,sans-serif;color:#dcb45f;letter-spacing:.06em}
.cttl{font:700 10px/1.15 Poppins,sans-serif;color:#fff}
.ov{position:absolute;inset:0;background:linear-gradient(180deg,rgba(20,18,14,.10),rgba(20,18,14,.40));transition:opacity .6s}
.fcard.featured{z-index:20}
.fcard.featured .course{box-shadow:0 16px 34px rgba(34,32,28,.4)}
.fcard.featured .ov{background:linear-gradient(180deg,transparent 60%,rgba(20,18,14,.3))}
.stage:hover .fan,.stage:hover .fcard>div{animation-play-state:paused}
.stage:hover .ov{opacity:0}
.stage:hover .fcard:not(.featured){transform:rotate(calc(var(--r) * 1.45))}
@media (prefers-reduced-motion:reduce){.fan,.fcard>div{animation:none}.fcard{transition:none}}
@media (max-width:640px){.fan{height:240px;transform:scale(.8);transform-origin:50% 100%}}
.sticky{display:none}
@media (max-width:820px){
  .wrap{padding:24px 16px 96px}.hero{grid-template-columns:1fr;grid-template-areas:"copy" "side" "fan";gap:22px}.side{position:static}.cards{grid-template-columns:repeat(2,1fr)}
  h1{font-size:clamp(28px,8vw,36px)}.sub{font-size:16px;margin-bottom:14px}.tags{margin-bottom:0}
  .figure{margin-top:14px}
  .card{min-height:0}
  .sticky{display:flex;position:fixed;left:0;right:0;bottom:0;background:#fff;border-top:1px solid var(--line);padding:10px 16px;gap:10px;align-items:center;z-index:9;box-shadow:0 -6px 20px rgba(0,0,0,.06)}
  .sticky span{font-size:13px;line-height:1.3;color:var(--muted)}
  .sticky a{flex:none;background:var(--accent);color:#fff;text-decoration:none;font-weight:700;padding:14px 18px;border-radius:8px;font-size:14px;letter-spacing:.04em;text-transform:uppercase}
}
`;

const FONTS = `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Poppins:wght@700&family=DM+Sans:wght@400;500;700&display=swap" rel="stylesheet">`;

export const esc = (s = "") => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// Runs before paint: picks variant, swaps headline.
const AB_JS = `(function(){var S=window.SOS||{};var key="sos_ab_"+S.slug;var v="a";try{var q=new URLSearchParams(location.search).get("v");if(S.ab){if(q==="a"||q==="b"){v=q;localStorage.setItem(key,q)}else{v=localStorage.getItem(key);if(v!=="a"&&v!=="b"){v=Math.random()<0.5?"a":"b";localStorage.setItem(key,v)}}}}catch(e){v="a"}S.variant=v;document.addEventListener("DOMContentLoaded",function(){var h=document.getElementById("headline");if(h&&v==="b"&&S.headlineB)h.textContent=S.headlineB;var b=document.querySelector("#optin button");if(b&&v==="b"&&S.buttonB)b.textContent=S.buttonB})})();`;

// Posts to our own /api/lead, which forwards to MailerLite and logs the lead.
const FORM_JS = `(function(){var f=document.getElementById("optin");if(!f)return;var S=window.SOS||{};function err(m){var e=f.querySelector(".err");if(!e){e=document.createElement("p");e.className="err";f.insertBefore(e,f.querySelector("button"))}e.textContent=m}f.addEventListener("submit",function(ev){ev.preventDefault();var em=f.querySelector('[name="email"]');if(!em||!/^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$/.test(em.value.trim())){err("Please enter a valid email address.");return}var b=f.querySelector("button");b.disabled=true;b.textContent="One sec...";var d={};new FormData(f).forEach(function(v,k){d[k]=v});d.page=S.slug;d.variant=S.variant;try{var u=new URLSearchParams(location.search);var src=u.get("utm_source")||"";var med=u.get("utm_medium")||"";var cmp=u.get("utm_campaign")||"";if(!src){try{src=sessionStorage.getItem("sos_src")||""}catch(e){}}if(!src&&document.referrer){var h=new URL(document.referrer).hostname.replace(/^www\\./,"");if(h!==location.hostname)src=h}if(!src)src="direct";try{sessionStorage.setItem("sos_src",src)}catch(e){}d.source=src;d.medium=med;d.campaign=cmp;d.fbclid=u.has("fbclid")?"1":""}catch(e){}fetch((S.api||"")+"/api/lead",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(d)}).then(function(r){return r.json()}).then(function(j){if(!j.ok){b.disabled=false;b.textContent=S.button;err(j.error||"Something went wrong. Try again.");return}try{if(window.posthog){posthog.identify(em.value.trim(),{email:em.value.trim()});posthog.capture("lead_submitted",{page:S.slug,variant:S.variant})}}catch(e){}try{if(window.fbq)fbq("track","Lead",{content_name:S.slug})}catch(e){}try{if(window.clarity){clarity("event","lead_submitted");clarity("set","lead","yes")}}catch(e){}try{localStorage.setItem("sos_lead",j.id||"")}catch(e){}setTimeout(function(){location.href=S.thanks+(S.thanks.indexOf("?")>-1?"&":"?")+"lead="+encodeURIComponent(j.id||"")},200)}).catch(function(){b.disabled=false;b.textContent=S.button;err("Network error. Try again.")})})})();`;

// Microsoft Clarity (session recordings, heatmaps, scroll depth, rage clicks). One project across all pages; each page is tagged with its slug and A/B variant.
export function clarityTag(env) {
  if (!env.CLARITY_ID) return "";
  return `<script>(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})(window,document,"clarity","script",${JSON.stringify(env.CLARITY_ID)});(function(){var S=window.SOS||{};try{clarity("set","page",S.slug||location.pathname);if(S.variant)clarity("set","variant",S.variant)}catch(e){}})();</script>`;
}

export function metaPixel(env) {
  if (!env.META_PIXEL_ID) return "";
  const id = env.META_PIXEL_ID;
  return `<!-- Meta Pixel Code --><script>!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${id}');fbq('track','PageView');</script><noscript><img height="1" width="1" style="display:none" src="https://www.facebook.com/tr?id=${id}&ev=PageView&noscript=1"/></noscript><!-- End Meta Pixel Code -->`;
}

export function posthogSnippet(env, slug) {
  if (!env.POSTHOG_KEY) return "";
  return `<script>!function(t,e){var o,n,p,r;e.__SV||(window.posthog=e,e._i=[],e.init=function(i,s,a){function g(t,e){var o=e.split(".");2==o.length&&(t=t[o[0]],e=o[1]),t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}}(p=t.createElement("script")).type="text/javascript",p.crossOrigin="anonymous",p.async=!0,p.src=s.api_host.replace(".i.posthog.com","-assets.i.posthog.com")+"/static/array.js",(r=t.getElementsByTagName("script")[0]).parentNode.insertBefore(p,r);var u=e;for(void 0!==a?u=e[a]=[]:a="posthog",u.people=u.people||[],u.toString=function(t){var e="posthog";return"posthog"!==a&&(e+="."+a),t||(e+=" (stub)"),e},u.people.toString=function(){return u.toString(1)+".people (stub)"},o="init capture register register_once unregister identify alias reset group getFeatureFlag getFeatureFlagPayload isFeatureEnabled onFeatureFlags setPersonProperties".split(" "),n=0;n<o.length;n++)g(u,o[n]);e._i.push([i,s,a])},e.__SV=1)}(document,window.posthog||[]);
posthog.init(${JSON.stringify(env.POSTHOG_KEY)},{api_host:${JSON.stringify(env.POSTHOG_HOST || "https://us.i.posthog.com")},capture_pageview:false,enable_heatmaps:true,persistence:"localStorage+cookie",before_send:function(e){return /[?&]thumb=1/.test(location.search)?null:e}});
(function(){var S=window.SOS||{};posthog.register({page:S.slug,variant:S.variant});posthog.capture("$pageview",{page:S.slug,variant:S.variant});
function ls(k,v){try{if(v===undefined)return JSON.parse(localStorage.getItem(k)||"null");localStorage.setItem(k,JSON.stringify(v))}catch(e){}}
document.addEventListener("click",function(e){var a=e.target&&e.target.closest&&e.target.closest("a,button");if(!a)return;var h=a.getAttribute("href")||"",t=(a.innerText||a.value||"").replace(/\\s+/g," ").trim().slice(0,80);
if(!t&&!h)return;if(/^#?$/.test(h)&&a.tagName==="A"&&!a.className)return;
posthog.capture("cta_click",{page:S.slug,variant:S.variant,text:t,href:h.slice(0,200)});ls("sos_cta",{page:S.slug,variant:S.variant,t:Date.now()})},true);
try{var r=document.referrer||"",FH=${JSON.stringify(env.FORMS_HOSTS || "")}.split(",").filter(Boolean);if(FH.some(function(x){return r.indexOf(x)>-1})&&!sessionStorage.getItem("sos_fc_"+S.slug)){sessionStorage.setItem("sos_fc_"+S.slug,"1");var c=ls("sos_cta")||{};var src=(c.t&&Date.now()-c.t<864e5&&c.page)||"";
try{if(!src&&window.parent!==window&&window.parent.SOS)src=window.parent.SOS.slug}catch(x){}
posthog.capture("form_completed",{page:src||"unknown",variant:c.variant,thanks_page:S.slug,form:r.slice(0,200)},{send_instantly:true})}}catch(e){}
try{if(window.Cal){Cal("on",{action:"bookingSuccessful",callback:function(){posthog.capture("call_booked",{page:S.slug})}})}}catch(e){}
})();</script>`;
}

const FIELD = {
  name: '<input type="text" name="name" placeholder="Name" autocomplete="name" required>',
  email: '<input type="email" name="email" placeholder="Email address" autocomplete="email" required>',
  phone: '<input type="tel" name="phone" placeholder="Phone number" autocomplete="tel">',
};

const absUrl = (u, env) => (u && u.startsWith("/i/") ? (env.API_BASE || "") + u : u || "");

function renderFan(p, env) {
  if (!p.fan || !p.fan.length) return "";
  const n = p.fan.length, step = 80 / (n - 1 || 1);
  return `<div class="fanwrap"><div class="stage"><div class="fan" id="fan">${p.fan.map((c, i) => {
    const r = Math.round(-40 + i * step), d = (Math.min(i, n - 1 - i) * 0.4).toFixed(1);
    const z = Math.min(i, n - 1 - i) + 1, featured = c.featured ? " featured" : "";
    const inner = c.type === "course"
      ? `<div class="course"><div class="thumb"><img src="${esc(absUrl(c.url, env))}" alt="" loading="lazy" decoding="async" width="300" height="170"></div><div class="cmeta"><span class="ckick">${esc(c.kick || "")}</span><span class="cttl">${esc(c.title || "")}</span></div><div class="ov"></div></div>`
      : `<div class="paper"><img src="${esc(absUrl(c.url, env))}" alt="" loading="lazy" decoding="async" width="300" height="384"${c.pos ? ` style="object-position:${esc(c.pos)}"` : ""}><div class="ov"></div></div>`;
    return `<div class="fcard${featured}" style="--r:${c.featured ? 0 : r}deg;--d:${d}s;z-index:${c.featured ? 20 : z}"><div>${inner}</div></div>`;
  }).join("")}</div></div></div>
<script>(function(){var f=document.getElementById("fan");if(!f||!("IntersectionObserver" in window))return;new IntersectionObserver(function(e){f.classList.toggle("paused",!e[0].isIntersecting)},{threshold:0}).observe(f)})();</script>`;
}

export function renderOptin(p, env) {
  const fan = renderFan(p, env);
  const cards = fan ? "" : (p.cards || []).map(c => `<div class="card${/^start/i.test(c.label || "") ? " start" : ""}"><small>${esc(c.label)}</small><strong>${esc(c.title)}</strong>${c.snippet ? `<div class="snip">${esc(c.snippet)}</div>` : ""}</div>`).join("");
  const fields = (p.form_fields || ["name", "email"]).map(f => f === "phone" ? FIELD.phone.replace('placeholder="Phone number"', 'placeholder="Phone (optional)"') : (FIELD[f] || "")).join("");
  const hero = p.hero_image ? `<img class="heroimg" src="${esc(absUrl(p.hero_image, env))}" alt="">` : "";
  // Auto-counting proof line: write {n} in the text, set the starting number and date; it grows by proof_per_day (default 1) each day.
  const proofText = (p.proof_line || "").replace(/\{n\}/g, () => {
    const start = +p.proof_count || 0, from = Date.parse(p.proof_count_from || "") || Date.now();
    const days = Math.max(0, Math.floor((Date.now() - from) / 864e5));
    return String(start + days * (+p.proof_per_day || 1));
  });
  const proof = proofText ? `<p class="proof"><span class="dot"></span>${esc(proofText)}</p>` : "";
  const who = p.photo ? `<div class="figure"><img src="${esc(absUrl(p.photo, env))}" alt="${esc(p.photo_name || "")}" loading="lazy"><div class="who"><strong>${esc(p.photo_name || "")}</strong>${p.photo_sub ? `<em>${esc(p.photo_sub)}</em>` : ""}<span>${esc(p.photo_title || "")}</span></div></div>` : "";
  const sticky = `<div class="sticky"><span>${esc(p.sticky_text || p.form_heading || "")}</span><a href="#optin" onclick="document.querySelector('#optin input').focus()">${esc(p.form_button || "Get access")}</a></div>`;
  return `<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(p.title || p.headline)}</title><meta name="description" content="${esc(p.meta_description || "")}">
${FONTS}<style>${CSS}${p.custom_css || ""}</style>
<script>window.SOS=${JSON.stringify({ slug: p.slug, ab: !!p.ab_test, headlineB: p.headline_b || "", buttonB: p.form_button_b || "", button: p.form_button || "Get access", thanks: p.thanks_url || "/thanks/", api: env.API_BASE || "" })};</script>
<script>${AB_JS}</script>${metaPixel(env)}${clarityTag(env)}${p.head_html || ""}</head>
<body><main class="wrap"><section class="hero"><div class="copy">
<h1 id="headline">${esc(p.headline)}</h1>
<p class="sub">${esc(p.subheadline)}</p>
${hero}
${p.included_line ? `<p class="label">${esc(p.included_label || "Included")}</p><p class="included">${esc(p.included_line)}</p>` : ""}
${p.included_tags ? `<p class="tags">${esc(p.included_tags)}</p>` : ""}
${p.body_html || ""}
</div>
<div class="fanblock">${fan || (cards ? `<div class="cards" aria-hidden="true">${cards}</div>` : "")}</div>
<div class="side"><div class="formcard"><h2>${esc(p.form_heading || "")}</h2>${proof}
<form id="optin" novalidate>${fields}<input type="text" name="website" value="" tabindex="-1" autocomplete="off" class="hp" aria-hidden="true">
<button type="submit">${esc(p.form_button || "Get access")}</button><p class="fine">${esc(p.form_fine || "Unsubscribe any time. No spam.")}</p></form></div>${who}</div>
</section></main>${sticky}
<script>${FORM_JS}</script>${posthogSnippet(env, p.slug)}</body></html>`;
}

const THANKS_CSS = `
.thanks{max-width:900px;margin:18px auto 30px;text-align:center}
.thanks h1{font-size:clamp(30px,4.6vw,48px);margin-bottom:14px;text-transform:none}
.thanks p.lead{font-size:clamp(17px,2.2vw,22px);line-height:1.45;margin:0 auto 26px;max-width:40ch}
.video{position:relative;width:100%;padding-bottom:56.25%;background:#000;border-radius:14px;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,.35)}
.video iframe,.video video{position:absolute;inset:0;width:100%;height:100%;border:0}
.igcap{max-width:520px;margin:14px auto 0;background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:20px 22px;text-align:left}
.igcap p{margin:0 0 10px;font-size:15px}
.igcap form{display:flex;gap:8px}
.igcap input{flex:1;padding:12px 14px;border:1px solid var(--line);border-radius:8px;font:inherit;font-size:16px}
.igcap button{padding:12px 18px;border:0;border-radius:8px;background:var(--dark);color:#fff;font:inherit;font-weight:700;cursor:pointer}
.igcap .done{color:#2F6B45;font-weight:700}
body.dark .igcap{background:rgba(255,255,255,.06);border-color:rgba(255,255,255,.15)}
.thanks .cta{display:inline-block;margin-top:18px;background:var(--accent);color:#fff;text-decoration:none;font-weight:700;padding:16px 28px;border-radius:8px;letter-spacing:.06em;text-transform:uppercase}
body.dark{background:#17120f;background-image:radial-gradient(120% 90% at 50% 0%,#4a2a1c 0%,#2a1711 45%,#17120f 100%);color:#fff}
body.dark .thanks p.lead,body.dark .fine{color:rgba(255,255,255,.85)}
body.dark .fine{opacity:.6}
.prog{width:min(620px,100%);height:26px;margin:0 auto 18px;background:rgba(0,0,0,.08);border:1px solid rgba(0,0,0,.12);border-radius:6px;overflow:hidden}
.prog-fill{width:78%;height:100%;background:repeating-linear-gradient(135deg,#4CAF50 0 14px,#43a047 14px 28px);display:flex;align-items:center;justify-content:center;color:#fff;font:600 12px/1 'DM Sans',Arial,sans-serif;letter-spacing:.06em;animation:progfill 1.2s ease-out}
@keyframes progfill{from{width:8%}to{width:78%}}
body.dark .prog{background:rgba(255,255,255,.14);border-color:rgba(255,255,255,.22)}
.thanks h1 u{text-underline-offset:6px;text-decoration-thickness:3px}
.thanks .next .cta{margin-top:14px}
.thanks .step{display:inline-block;margin:0 0 10px;font-size:15px;font-weight:600;color:var(--accent)}
.thanks h2{font-size:clamp(24px,3.4vw,36px);margin:0 0 10px;text-transform:none}
.thanks .book{margin-top:22px}
.thanks .book .lead{margin-bottom:18px}
.calbox{background:#fff;border:1px solid var(--line);border-radius:14px;padding:8px;box-shadow:0 18px 50px rgba(0,0,0,.08)}
.thanks .fine{font-size:14px;margin-top:12px}
.thanks .fine a{color:inherit;text-decoration:underline}
.notice{max-width:640px;margin:22px auto 0;text-align:left;background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:26px 28px}
.notice h2{font-size:22px;margin-bottom:12px}
.notice p{font-size:16px;line-height:1.6;margin:0 0 12px}
.notice p:last-child{margin:0}
.quotes{margin-top:22px}
.quotes h2{margin-bottom:22px}
.qgrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:16px;text-align:left}
.q{margin:0;background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:22px}
.q img{width:100%;border-radius:10px;margin-bottom:12px;display:block}
.q blockquote{margin:0 0 14px;font-size:16px;line-height:1.55}
.q figcaption{font-size:14px;display:flex;flex-direction:column;gap:2px}
.q figcaption span{opacity:.7}
body.dark .notice,body.dark .q{background:rgba(255,255,255,.06);border-color:rgba(255,255,255,.15)}
body.dark .calbox{border-color:rgba(255,255,255,.15)}
`;
export function renderThanks(p, env) {
  const video = p.video_embed ? `${p.video_label ? `<p class="step">${esc(p.video_label)}</p>` : ""}<div class="video">${p.video_embed}</div>` : "";
  const cta = p.cta_url ? `<a class="cta" href="${esc(p.cta_url)}">${esc(p.cta_text || "Continue")}</a>` : "";
  // Optional booking step (cal.com inline embed), e.g. cal_link "yourname/intro-call"
  const calLink = (p.cal_link || "").replace(/^https?:\/\/cal\.com\//, "").replace(/^\/+|\/+$/g, "");
  const cal = calLink ? `<section class="book" id="book">${p.cal_label ? `<p class="step">${esc(p.cal_label)}</p>` : ""}<h2>${esc(p.cal_heading || "Lock in your call")}</h2>${p.cal_sub ? `<p class="lead">${esc(p.cal_sub)}</p>` : ""}<div class="calbox"><div id="sos-cal" style="width:100%;min-height:620px;overflow:auto"></div></div><p class="fine">Calendar not loading? <a href="https://cal.com/${esc(calLink)}" target="_blank" rel="noopener">Open it in a new tab →</a></p></section>
<script>(function (C, A, L) { let p = function (a, ar) { a.q.push(ar); }; let d = C.document; C.Cal = C.Cal || function () { let cal = C.Cal; let ar = arguments; if (!cal.loaded) { cal.ns = {}; cal.q = cal.q || []; d.head.appendChild(d.createElement("script")).src = A; cal.loaded = true; } if (ar[0] === L) { const api = function () { p(api, arguments); }; const namespace = ar[1]; api.q = api.q || []; if(typeof namespace === "string"){cal.ns[namespace] = cal.ns[namespace] || api;p(cal.ns[namespace], ar);p(cal, ["initNamespace", namespace]);} else p(cal, ar); return;} p(cal, ar); }; })(window, "https://app.cal.com/embed/embed.js", "init");
Cal("init", "sos", {origin:"https://app.cal.com"});Cal.ns.sos("inline", { elementOrSelector:"#sos-cal", config: {"layout":"month_view"}, calLink: ${JSON.stringify(calLink)} });Cal.ns.sos("ui", {"styles":{"branding":{"brandColor":"#5F7468"}},"hideEventTypeDetails":false,"layout":"month_view"});</script>` : "";
  // Optional "next step" block (used instead of a calendar): label, heading, text, button
  const next = p.next_heading || p.next_cta_url ? `<section class="book next" id="next">${p.next_label ? `<p class="step">${esc(p.next_label)}</p>` : ""}${p.next_heading ? `<h2>${esc(p.next_heading)}</h2>` : ""}${p.next_text ? `<p class="lead">${esc(p.next_text)}</p>` : ""}${p.next_cta_url ? `<a class="cta" href="${esc(p.next_cta_url)}">${esc(p.next_cta_text || "Continue")}</a>` : ""}</section>` : "";
  // Optional "heads up" note (plain text, blank lines = paragraphs)
  const notice = p.notice_text ? `<section class="notice"><h2>${esc(p.notice_title || "Heads up")}</h2>${String(p.notice_text).split(/\n\s*\n/).map(t => `<p>${esc(t.trim())}</p>`).join("")}</section>` : "";
  // Optional testimonial stack: quotes [{quote,name,role,photo}]
  const quotes = Array.isArray(p.quotes) && p.quotes.length ? `<section class="quotes">${p.quotes_heading ? `<h2>${esc(p.quotes_heading)}</h2>` : ""}<div class="qgrid">${p.quotes.filter(q => q && q.quote).map(q => `<figure class="q">${q.photo ? `<img src="${esc(q.photo)}" alt="" loading="lazy">` : ""}<blockquote>${esc(q.quote)}</blockquote><figcaption><b>${esc(q.name || "")}</b>${q.role ? `<span>${esc(q.role)}</span>` : ""}</figcaption></figure>`).join("")}</div></section>` : "";
  const ig = p.ig_capture === false ? "" : `<div class="igcap" id="igcap"><p>${esc(p.ig_prompt || "Drop your Instagram and I'll check out what you're building 👇🏽")}</p><form id="igform"><input type="text" name="instagram" placeholder="@yourhandle" autocapitalize="none" autocorrect="off"><button type="submit">Send</button></form></div>
<script>(function(){var f=document.getElementById("igform");if(!f)return;var q=new URLSearchParams(location.search);var lead=q.get("lead")||"";try{lead=lead||localStorage.getItem("sos_lead")||""}catch(e){}f.addEventListener("submit",function(ev){ev.preventDefault();var h=f.instagram.value.trim().replace(/^@/,"").replace(/^https?:\\/\\/(www\\.)?instagram\\.com\\//,"").replace(/\\/.*$/,"");if(!h)return;fetch(${JSON.stringify((env.API_BASE || "") + "/api/lead/instagram")},{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({lead:lead,instagram:h})}).catch(function(){});document.getElementById("igcap").innerHTML='<p class="done">Got it. See you on the gram, @'+h.replace(/[<>&]/g,"")+'</p>'})})();</script>`;
  return `<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(p.title || "Check your inbox")}</title><meta name="robots" content="noindex">${FONTS}<style>${CSS}${THANKS_CSS}${p.custom_css || ""}</style><script>window.SOS={slug:${JSON.stringify(p.slug)},variant:"-"}</script>${metaPixel(env)}${clarityTag(env)}${p.head_html || ""}</head>
<body class="${p.theme === "dark" ? "dark" : ""}"><main class="wrap thanks">${p.progress_bar ? `<div class="prog" aria-label="Almost done"><div class="prog-fill"><span>${esc(p.progress_text || "Almost done...")}</span></div></div>` : ""}<h1>${esc(p.headline).replace(/^(Last step:)/i, "<u>$1</u>")}</h1>${p.subheadline ? `<p class="lead">${esc(p.subheadline)}</p>` : ""}${video}${ig}${cal}${next}${notice}${quotes}${p.body_html || ""}${cta}</main>${posthogSnippet(env, p.slug)}</body></html>`;
}

// Raw HTML pages: whatever Claude writes, served as-is, with the lead form + PostHog hooks available.
export function renderCustom(p, env) {
  let html = p.html || "<!doctype html><html><body></body></html>";
  const inject = `<script>window.SOS=${JSON.stringify({ slug: p.slug, ab: !!p.ab_test, headlineB: p.headline_b || "", buttonB: p.form_button_b || "", button: p.form_button || "Submit", thanks: p.thanks_url || "/thanks/", api: env.API_BASE || "" })};</script><script>${AB_JS}</script>${metaPixel(env)}${clarityTag(env)}`;
  const tail = `<script>${FORM_JS}</script>${posthogSnippet(env, p.slug)}`;
  html = html.includes("</head>") ? html.replace("</head>", inject + "</head>") : inject + html;
  html = html.includes("</body>") ? html.replace("</body>", tail + "</body>") : html + tail;
  return html;
}

// Visual (GrapesJS) pages: compiled HTML + CSS from the drag-and-drop editor, inside the standard shell.
export function renderBuilder(p, env) {
  const body = (p.html || "").replace(/src="\/i\//g, `src="${(env.API_BASE || "")}/i/`);
  return `<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(p.title || p.name || "")}</title><meta name="description" content="${esc(p.meta_description || "")}">
${FONTS}<style>${CSS}body{background:#fff}.gjs-body{min-height:100vh}${p.css || ""}${p.custom_css || ""}</style>
<script>window.SOS=${JSON.stringify({ slug: p.slug, ab: !!p.ab_test, headlineB: p.headline_b || "", buttonB: p.form_button_b || "", button: p.form_button || "Submit", thanks: p.thanks_url || "/thanks/", api: env.API_BASE || "" })};</script>
<script>${AB_JS}</script>${metaPixel(env)}${clarityTag(env)}${p.head_html || ""}</head>
<body><div class="gjs-body">${body}</div>
<script>${FORM_JS}</script>${posthogSnippet(env, p.slug)}</body></html>`;
}

export function render(p, env) {
  if (p.type === "builder") return renderBuilder(p, env);
  if (p.type === "thanks") return renderThanks(p, env);
  if (p.type === "custom") return renderCustom(p, env);
  return renderOptin(p, env);
}

export const SEED = [
  {
    slug: "guide", type: "optin", status: "draft", domain: "",
    name: "Example opt-in (edit me)",
    title: "The 5-Minute Guide", meta_description: "A free guide, delivered by email.",
    headline: "The 5-minute guide to your first result",
    headline_b: "Get your first result this week",
    subheadline: "One short lesson a day for five days. Practical, specific, free.",
    included_label: "Included", included_line: "5 lessons · 1 checklist · 1 template", included_tags: "lesson one · lesson two · lesson three",
    cards: [
      { label: "Day 1", title: "Start here", snippet: "The one thing to do first." },
      { label: "Day 2", title: "The common mistake", snippet: "Why most people stall, and the fix." },
    ],
    proof_line: "Join {n}+ people already inside", proof_count: 100,
    photo: "", photo_name: "Your name", photo_title: "One line about who you are and why they should listen.",
    sticky_text: "Five lessons. Free.",
    form_heading: "Send me day 1", form_button: "Send me day 1", form_button_b: "Start the 5 days",
    form_fields: ["name", "email"],
    mailerlite_group_id: "", mailerlite_group: "",
    thanks_url: "/thanks/", ab_test: false,
  },
  {
    slug: "thanks", type: "thanks", status: "draft", domain: "",
    name: "Thank you (default)", title: "Check your inbox",
    headline: "Day 1 is on its way",
    subheadline: "Check your inbox (and the promotions tab). If it isn't there in two minutes, reply to any of my emails and I'll sort it.",
  },
];
