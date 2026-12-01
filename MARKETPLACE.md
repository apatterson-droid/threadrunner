# Slack Marketplace readiness — Threadrunner

Checked against Slack's "Submission guidelines and requirements" (docs.slack.dev, read 2026-11-29). Slack can change these, so re-read them before submitting.

## Gate: usage minimum
- [ ] **10+ active workspaces and 20+ monthly active users.** Active means used in the last 28 days, not counting sandboxes. Slack treats apps below this as unsuitable, so this is the one thing code can't fix. Recruit beta teams first.

## Install and auth
- [x] Multi-workspace OAuth v2 install (`/install` → `slack.com/oauth/v2/authorize`, which is a 302 as required).
- [x] OAuth `state` parameter: HMAC-signed, expiring, tied to a cookie.
- [x] Request signing verified on every event and interaction (no legacy verification tokens).
- [x] Bot tokens stored encrypted, never logged, never sent to bridges or browsers.
- [x] `app_uninstalled` / `tokens_revoked` delete workspace data and revoke bridges.
- [x] TLS 1.2+ (Cloudflare default).
- [x] **Public Distribution** activated (2026-11-30). Any workspace can install via the landing page.
- [ ] Add at least one more collaborator to the Slack app.

## Scopes (least privilege; Slack asks why each is needed)
| Scope | Why |
|---|---|
| `app_mentions:read` | Respond when @mentioned |
| `im:history` | Read DMs sent to Threadrunner |
| `chat:write` | Post and update replies |
| `reactions:write` | 👀 / ✅ / ❌ status on the user's message |
| `channels:history` | Read earlier messages in a public-channel thread the user @mentioned Threadrunner in, for context |
| `groups:history` | Same, for private channels Threadrunner was invited to |

- [ ] Decide whether thread backstory is worth the two `*:history` scopes. Slack flags broad history scopes. Dropping them means Threadrunner only sees messages addressed to it, which makes review simpler.

## Required pages
- [x] Landing page `/`: public, explains how it works, Add to Slack, privacy link.
- [x] Post-install success page (`/oauth/callback` → next steps).
- [x] Privacy policy `/privacy` (**draft**): covers what's collected, how it's used, retention, deletion requests and a contact.
- [x] Support page `/support` with a 2-business-day response commitment.
- [x] `SUPPORT_EMAIL` set to help@sparehr.com (2026-11-30). Make sure someone monitors it.
- [ ] Have the privacy policy reviewed. Add a terms of service if you'll offer one.
- [x] Custom domain: https://threadrunner.sparehr.com (2026-11-30). Slack app URLs point there; the workers.dev URL still works for older bridges.
- [x] Success page points at the public repo: `git clone https://github.com/apatterson-droid/threadrunner.git`.

## AI-specific requirements
- [x] AI disclaimer on the landing page and in the long description.
- [x] No Slack data used to train models (stated in the privacy policy).
- [ ] Security & Compliance section of the submission: say which model is used (Claude via Claude Code, run by the user under their own Anthropic account), that the relay keeps no message content after delivery, and where data lives (Cloudflare; the user's own machine).
- [ ] Confirm it works on Slack free plans (it should; nothing here needs a paid plan).
- [x] Does real work inside Slack (not an MCP-only app).

## Naming and branding
- [x] Name "Threadrunner" avoids the Claude and Slack trademarks. The app describes itself as working with Claude Code and says it isn't affiliated with Anthropic or Slack.
- [x] App icon (512×512+, original art): `brand/icon-1024.png`, uploaded to the Slack app (2026-11-30).
- [ ] Before using "Claude Code" in marketing copy, check Anthropic's brand and trademark guidelines.

## Before submitting
- [x] Bridge published: public repo https://github.com/apatterson-droid/threadrunner (MIT).
- [ ] Run it for a few weeks across 10+ teams; fix what they hit.
- [ ] Re-read the live guidelines; submit from the Slack app's **Submit to Slack Marketplace** page.
- [ ] After approval, resubmit for review before any substantial change (Slack's rule).

## Known gaps in the code
- The ChatGPT connector's `/authorize` page starts a pairing code on every visit, with no rate limit (same as `/pair/start`).
- No rate limit on `/pair/start`. Add a per-IP limit (Cloudflare rate-limiting binding) before broad launch.
- No admin view of which users have paired in a workspace.
- Approval prompts sent while the bridge restarts are lost. The user sees "expired" and asks again.
