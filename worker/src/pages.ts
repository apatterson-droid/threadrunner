/**
 * Public pages Slack Marketplace requires: landing (with Add to Slack),
 * post-install success, privacy policy, support. Copy is a first draft —
 * have it reviewed before submitting.
 */
const css = `
  :root { color-scheme: light dark; --fg:#1d1c1d; --muted:#616061; --bg:#fff; --card:#f8f8f8; --accent:#4a154b; }
  @media (prefers-color-scheme: dark) { :root { --fg:#e8e8e8; --muted:#a0a0a0; --bg:#17181a; --card:#222428; --accent:#c99bd1; } }
  body { font: 16px/1.6 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: var(--fg); background: var(--bg); margin: 0; }
  main { max-width: 720px; margin: 0 auto; padding: 48px 24px 80px; }
  h1 { font-size: 2.2rem; line-height: 1.2; margin: 0 0 12px; }
  h2 { margin-top: 40px; font-size: 1.25rem; }
  p, li { color: var(--fg); } .muted { color: var(--muted); }
  .card { background: var(--card); border-radius: 12px; padding: 16px 20px; margin: 24px 0; }
  code { background: var(--card); padding: 2px 6px; border-radius: 4px; font-size: .9em; }
  pre { background: var(--card); padding: 12px 16px; border-radius: 8px; overflow-x: auto; }
  a { color: var(--accent); }
  nav { display: flex; gap: 20px; font-size: .9rem; margin-top: 56px; }
`;

function page(title: string, body: string) {
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title><style>${css}</style></head><body><main>${body}
<nav><a href="/">Home</a><a href="/privacy">Privacy</a><a href="/support">Support</a></nav></main></body></html>`,
    { headers: { "content-type": "text/html; charset=utf-8" } },
  );
}

const addToSlack = `<a href="/install"><img alt="Add to Slack" height="40" width="139"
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
