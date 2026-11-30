/**
 * Public pages Slack Marketplace requires: landing (with Add to Slack),
 * post-install success, privacy policy, support. Copy is a first draft —
 * have it reviewed before submitting.
 *
 * Styling follows brand/BRAND.md (90s desert-chase cartoon). Everything is
 * inline (CSS + SVG) and uses system font stacks, so pages make no extra
 * requests beyond Slack's Add to Slack button image.
 */
const css = `
  :root {
    color-scheme: light dark;
    --ink:#1B1730; --outline:#1E1B4B; --muted:#5B5470; --bg:#FFF6E5; --card:#FFFFFF; --link:#B4005F;
    --code-bg:#FFE8A8; --pre-bg:#1E1B4B; --pre-fg:#7FF5E6; --shadow:#1E1B4B; --mustard:#FFC93C; --magenta:#E4007C;
    --display:"Arial Black","Arial Bold",Impact,"Helvetica Neue",sans-serif;
    --mono:"Space Mono",ui-monospace,"SF Mono",Menlo,"Courier New",monospace;
  }
  @media (prefers-color-scheme: dark) {
    :root { --ink:#F2EBDD; --muted:#B3AACB; --bg:#16132B; --card:#221D3D; --link:#FF6FB8; --code-bg:#2E2750; --pre-bg:#0E0B1F; --shadow:#000; }
  }
  * { box-sizing: border-box; }
  body { font: 16px/1.6 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: var(--ink); background: var(--bg); margin: 0; }
  a { color: var(--link); text-underline-offset: 3px; text-decoration-thickness: 2px; }

  /* Header: cartoon sky, speed lines, desert strip */
  .hero { position: relative; overflow: hidden; background: linear-gradient(#2FA8E8, #9EDDFB); border-bottom: 4px solid var(--outline); }
  .hero::before { content: ""; position: absolute; left: 0; top: 30%; width: max(8%, calc(50% - 400px)); height: 46px;
    background: repeating-linear-gradient(#fff 0 8px, transparent 8px 19px); opacity: .85; border-radius: 0 6px 6px 0; }
  .hero-in { position: relative; max-width: 760px; margin: 0 auto; padding: 22px 24px 0; display: flex; align-items: center; gap: 12px; }
  .brand { display: flex; align-items: center; gap: 10px; text-decoration: none; color: inherit; }
  .bobbin { width: 150px; height: auto; flex: none; margin-bottom: -6px; }
  .wordmark { font: 900 clamp(1.6rem, 6vw, 2.6rem)/1 var(--display); letter-spacing: .02em; color: #FFC93C; transform: skewX(-12deg); display: inline-block;
    -webkit-text-stroke: 1.5px #1E1B4B; paint-order: stroke fill; text-shadow: 3px 3px 0 #E4007C, 5px 5px 0 #1E1B4B; }
  .tag { margin: 6px 0 0; font: 700 .72rem/1 var(--mono); letter-spacing: .3em; color: #1E1B4B; }
  .desert { display: block; width: 100%; height: 40px; margin-top: -10px; }

  @media (max-width: 560px) {
    .hero-in { padding: 16px 16px 0; }
    .bobbin { width: 92px; }
    .wordmark { font-size: 1.35rem; text-shadow: 2px 2px 0 #E4007C, 3px 3px 0 #1E1B4B; }
    .tag { font-size: .6rem; letter-spacing: .14em; }
    .hero::before { display: none; }
    main { padding: 28px 18px 56px; }
  }
  main { max-width: 760px; margin: 0 auto; padding: 36px 24px 64px; }
  h1 { font: 900 clamp(1.9rem, 5vw, 2.5rem)/1.15 var(--display); margin: 0 0 14px; transform: skewX(-6deg); transform-origin: left;
    text-shadow: 3px 3px 0 var(--mustard); }
  h2 { margin: 40px 0 10px; font: 700 1rem/1.3 var(--mono); text-transform: uppercase; letter-spacing: .14em; }
  h2::after { content: ""; display: block; width: 72px; height: 6px; margin-top: 8px; background: repeating-linear-gradient(90deg, #00B3A6 0 12px, transparent 12px 18px); }
  .muted { color: var(--muted); }
  .card { background: var(--card); border: 3px solid var(--outline); border-radius: 6px; padding: 16px 20px; margin: 28px 0; box-shadow: 6px 6px 0 var(--shadow); }
  @media (prefers-color-scheme: dark) { .card, .cta { border-color: var(--mustard); } h1 { text-shadow: 3px 3px 0 var(--magenta); } }
  code { font-family: var(--mono); background: var(--code-bg); padding: 2px 6px; border-radius: 3px; font-size: .88em; }
  pre { font-family: var(--mono); background: var(--pre-bg); color: var(--pre-fg); padding: 14px 18px; border-radius: 6px; overflow-x: auto;
    border: 3px solid var(--outline); box-shadow: 6px 6px 0 var(--magenta); }
  pre code { background: none; padding: 0; }
  ol { counter-reset: step; list-style: none; padding: 0; }
  ol li { counter-increment: step; position: relative; padding-left: 48px; margin: 14px 0; }
  ol li::before { content: counter(step); position: absolute; left: 0; top: -2px; width: 32px; height: 32px; display: grid; place-items: center;
    font: 700 1rem/1 var(--mono); color: #1E1B4B; background: var(--mustard); border: 3px solid var(--outline); border-radius: 50%; }
  .cta { display: inline-block; margin: 8px 0 4px; padding: 6px; background: var(--card); border: 3px solid var(--outline); border-radius: 8px; box-shadow: 5px 5px 0 var(--shadow); }
  .cta img { display: block; }
  nav { display: flex; flex-wrap: wrap; gap: 20px; font: 700 .85rem/1 var(--mono); text-transform: uppercase; letter-spacing: .1em; margin-top: 56px; padding-top: 22px; position: relative; }
  nav::before { content: ""; position: absolute; top: 0; left: 0; right: 0; height: 8px;
    background: repeating-linear-gradient(90deg, var(--outline) 0 8px, transparent 8px 16px); }
  @media (prefers-color-scheme: dark) { nav::before { background: repeating-linear-gradient(90deg, var(--mustard) 0 8px, transparent 8px 16px); } }
`;

const bobbin = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 110 470 320" aria-hidden="true" class="bobbin"><defs><clipPath id="bobbin-body"><rect x="226" y="162" width="128" height="166"/></clipPath></defs><g stroke="#1E1B4B" stroke-width="12" stroke-linecap="round" opacity="0.9"><line x1="34" y1="178" x2="150" y2="178"/><line x1="56" y1="214" x2="158" y2="214"/></g><path d="M232 292 C196 300 186 262 150 270 S 96 318 60 300 S 20 286 6 296" fill="none" stroke="#1E1B4B" stroke-width="16" stroke-linecap="round"/><path d="M232 292 C196 300 186 262 150 270 S 96 318 60 300 S 20 286 6 296" fill="none" stroke="#FF3FA4" stroke-width="8" stroke-linecap="round"/><g transform="rotate(16 290 290)" stroke="#1E1B4B" stroke-linejoin="round" stroke-linecap="round"><path d="M230 246 L190 250 L164 230" fill="none" stroke-width="11"/><circle cx="160" cy="226" r="12" fill="#FFF6E5" stroke-width="6"/><path d="M266 354 L226 384 L176 392" fill="none" stroke-width="11"/><path d="M316 354 L360 374 L404 360" fill="none" stroke-width="11"/><path d="M150 378 Q144 400 164 404 L190 404 Q196 390 180 384 Z" fill="#00B3A6" stroke-width="6"/><line x1="160" y1="393" x2="182" y2="393" stroke="#FFF6E5" stroke-width="5"/><path d="M396 348 Q392 370 410 372 L446 372 Q452 358 434 350 Z" fill="#00B3A6" stroke-width="6"/><line x1="406" y1="362" x2="432" y2="362" stroke="#FFF6E5" stroke-width="5"/><rect x="226" y="162" width="128" height="166" fill="#E4007C" stroke-width="10"/><g clip-path="url(#bobbin-body)" stroke="#FF6FB8" stroke-width="5" opacity="0.8"><line x1="200" y1="180" x2="380" y2="196"/><line x1="200" y1="204" x2="380" y2="220"/><line x1="200" y1="300" x2="380" y2="316"/><line x1="200" y1="324" x2="380" y2="340"/></g><rect x="204" y="132" width="172" height="36" rx="12" fill="#FFC93C" stroke-width="10"/><rect x="204" y="322" width="172" height="36" rx="12" fill="#FFC93C" stroke-width="10"/><ellipse cx="290" cy="150" rx="22" ry="8" fill="#B7791F" stroke="none"/><ellipse cx="300" cy="234" rx="18" ry="24" fill="#FFF6E5" stroke-width="6"/><ellipse cx="338" cy="234" rx="18" ry="24" fill="#FFF6E5" stroke-width="6"/><circle cx="309" cy="238" r="8" fill="#1E1B4B" stroke="none"/><circle cx="347" cy="238" r="8" fill="#1E1B4B" stroke="none"/><path d="M282 204 L314 214 M324 214 L354 202" fill="none" stroke-width="7"/><path d="M298 276 Q324 300 350 272" fill="#FFF6E5" stroke-width="6"/><path d="M352 262 L392 262 L414 240" fill="none" stroke-width="11"/><circle cx="418" cy="236" r="12" fill="#FFF6E5" stroke-width="6"/></g></svg>`;

const desert = `<svg class="desert" viewBox="0 0 1200 40" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
<g fill="#E2674A"><path d="M40 40 L58 4 L150 4 L170 40 Z"/><path d="M930 40 L946 12 L1016 12 L1034 40 Z"/><path d="M1080 40 L1090 22 L1130 22 L1142 40 Z"/></g>
<g fill="#C24E36"><path d="M150 4 L170 40 L136 40 Z"/><path d="M1016 12 L1034 40 L1004 40 Z"/></g>
<rect y="26" width="1200" height="14" fill="#F6CB74"/><path d="M0 30 Q600 24 1200 32" stroke="#E9A94E" stroke-width="3" fill="none"/></svg>`;

function page(title: string, body: string) {
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#2FA8E8">
<title>${title}</title><style>${css}</style></head><body>
<header class="hero"><div class="hero-in"><a class="brand" href="/" aria-label="Threadrunner home">${bobbin}<span><span class="wordmark">THREADRUNNER</span><p class="tag">FAST THREADS · LOCAL CODE</p></span></a></div>${desert}</header>
<main>${body}
<nav><a href="/">Home</a><a href="/privacy">Privacy</a><a href="/support">Support</a></nav></main></body></html>`,
    { headers: { "content-type": "text/html; charset=utf-8" } },
  );
}

const addToSlack = `<a class="cta" href="/install"><img alt="Add to Slack" height="40" width="139"
  src="https://platform.slack-edge.com/img/add_to_slack.png"
  srcset="https://platform.slack-edge.com/img/add_to_slack.png 1x, https://platform.slack-edge.com/img/add_to_slack@2x.png 2x"></a>`;

export function landing() {
  return page(
    "Threadrunner — drive Claude Code from Slack",
    `<h1>Threadrunner</h1>
<p class="muted">Drive Claude Code on your own machine from Slack threads.</p>
<p>DM Threadrunner or @mention it in a thread. Your message goes to Claude Code running on <em>your</em> computer, in your repos, with your settings, and the answer comes back in the thread. Each thread is its own resumable session.</p>
${addToSlack}
<h2>How it works</h2>
<ol>
  <li>Add Threadrunner to your Slack workspace.</li>
  <li>On your computer, run the Threadrunner bridge and pair it: <code>npm run pair</code>, then DM Threadrunner the code it shows.</li>
  <li>Message Threadrunner. Claude Code runs locally; progress and the final answer appear in the thread.</li>
  <li>When Claude Code needs permission, for example to run a shell command, you get Approve / Deny buttons in the thread.</li>
</ol>
<div class="card"><strong>AI disclaimer.</strong> Threadrunner relays your messages to Claude Code, an AI coding tool. AI output can be wrong or incomplete. Review changes and commands before relying on them. Threadrunner does not use Slack data to train AI models.</div>
<p class="muted">Threadrunner is an independent project and is not affiliated with or endorsed by Anthropic or Slack. Claude Code requires your own Anthropic account.</p>`,
  );
}

export function installed(teamName: string) {
  return page(
    "Threadrunner installed",
    `<h1>Threadrunner is in ${escapeHtml(teamName)} 🎉</h1>
<p>Now connect your computer:</p>
<pre>git clone &lt;threadrunner repo&gt; && cd threadrunner/bridge
npm install
npm run pair</pre>
<p>The pair command shows a code. DM Threadrunner in Slack: <code>connect ABCD-1234</code>. Then run <code>npm start</code> and message Threadrunner.</p>`,
  );
}

export function privacy(supportEmail: string) {
  return page(
    "Threadrunner privacy policy",
    `<h1>Privacy policy</h1>
<p class="muted">Draft. Last updated 2026-11-29.</p>
<h2>What Threadrunner receives</h2>
<p>When you DM Threadrunner or @mention it, Slack sends us that message: its text, your Slack user ID, the workspace, channel and thread IDs, and timestamps. When you click an Approve/Deny button, Slack sends us which button you clicked. When your paired bridge asks for earlier messages in a thread you mentioned Threadrunner in, we fetch them from Slack and pass them straight to your bridge.</p>
<h2>What we store and for how long</h2>
<ul>
  <li><strong>Workspace install:</strong> the workspace ID and name, the Threadrunner bot user ID, and the bot token, encrypted at rest. Deleted when the app is uninstalled.</li>
  <li><strong>Pairing:</strong> your Slack user ID, a hash of your bridge credential, and the IDs of channels where you've messaged Threadrunner. Deleted when you re-pair or the app is uninstalled.</li>
  <li><strong>Message queue:</strong> messages wait only until your bridge acknowledges them, normally within seconds, or until it next connects. Message IDs are kept for one hour to drop duplicate deliveries.</li>
</ul>
<p>We do not store message content after delivery. We do not sell data or use Slack data to train AI models.</p>
<h2>Where your data goes</h2>
<p>Messages are delivered to the bridge you run on your own computer. There, Claude Code processes them under your own Anthropic account and terms. Threadrunner's servers do not send your messages to any AI provider. The service runs on Cloudflare Workers.</p>
<h2>Your choices</h2>
<p>Uninstall Threadrunner from your workspace to delete the workspace's data. To ask for access to or deletion of your data, contact <a href="mailto:${supportEmail}">${supportEmail}</a>.</p>`,
  );
}

export function support(supportEmail: string) {
  return page(
    "Threadrunner support",
    `<h1>Support</h1>
<p>Email <a href="mailto:${supportEmail}">${supportEmail}</a>. We reply within 2 business days.</p>
<h2>Common fixes</h2>
<ul>
  <li><strong>Threadrunner says you're not connected:</strong> run <code>npm run pair</code> in the bridge folder and DM the code it shows.</li>
  <li><strong>No reply:</strong> make sure <code>npm start</code> is running on your computer. Messages sent while it's off wait and are delivered when it reconnects.</li>
  <li><strong>Buttons expired:</strong> the bridge restarted while it was waiting. Ask again in the thread.</li>
</ul>`,
  );
}

export function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export function errorPage(message: string, status = 400) {
  const r = page("Threadrunner", `<h1>Something went wrong</h1><p>${escapeHtml(message)}</p><p><a href="/install">Try again</a></p>`);
  return new Response(r.body, { status, headers: r.headers });
}
