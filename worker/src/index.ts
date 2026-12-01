/**
 * Threadrunner relay — multi-workspace Slack app → per-user Claude Code bridges.
 *
 *   /install, /oauth/callback   Slack OAuth v2 install (any workspace)
 *   /slack/events               Events API webhook
 *   /slack/interactive          Approve/Deny button clicks
 *   /pair/start, /pair/poll     Device-code pairing for a user's bridge
 *   /bridge                     The bridge's WebSocket (Bearer token from pairing)
 *   /mcp                        ChatGPT connector (MCP, OAuth via /authorize; see mcp.ts)
 *   /, /chatgpt, /privacy, /support  Public pages
 */
import { OAuthProvider } from "@cloudflare/workers-oauth-provider";
import { b64url, fromB64url, hmacHex, randomToken, safeEqual, sha256 } from "./crypto";
import { chatgpt, errorPage, installed, landing, privacy, support } from "./pages";
import { mcpApi, pollLink, revokeLinks, startLink } from "./mcp";
import {
  BOT_SCOPES,
  oauthAccess,
  slackApi,
  toActionEvent,
  toMessageEvent,
  verifySlackSignature,
  type MessageEvent,
} from "./slack";
import type { Relay } from "./relay";
import type { Team } from "./team";
import type { Pairing } from "./pairing";

export { Relay } from "./relay";
export { Team } from "./team";
export { Pairing } from "./pairing";

export interface Env {
  RELAY: DurableObjectNamespace<Relay>;
  TEAM: DurableObjectNamespace<Team>;
  PAIRING: DurableObjectNamespace<Pairing>;
  SLACK_SIGNING_SECRET: string;
  SLACK_CLIENT_ID: string;
  SLACK_CLIENT_SECRET: string;
  TOKEN_ENC_KEY: string;
  SUPPORT_EMAIL: string;
  OAUTH_KV: KVNamespace; // ChatGPT connector clients, grants and tokens
  SLACK_API_BASE?: string; // tests point this at a mock
}

const PUBLIC_ORIGIN = "https://threadrunner.sparehr.com";

const CONNECT_RE = /^connect\s+([A-Za-z0-9]{4}-?[A-Za-z0-9]{4})$/i;
const DISCONNECT_GPT_RE = /^disconnect\s+chatgpt$/i;

const app = {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    const route = `${req.method} ${url.pathname}`;

    switch (route) {
      case "GET /":
        return landing();
      case "GET /chatgpt":
        return chatgpt();
      case "GET /authorize":
        return startLink(req, env);
      case "POST /authorize/poll":
        return pollLink(req, env);
      case "GET /privacy":
        return privacy(env.SUPPORT_EMAIL);
      case "GET /support":
        return support(env.SUPPORT_EMAIL);
      case "GET /install":
        return startInstall(url, env);
      case "GET /oauth/callback":
        return finishInstall(req, url, env);
      case "POST /slack/events":
        return handleEvents(req, env, ctx);
      case "POST /slack/interactive":
        return handleInteractive(req, env, ctx);
      case "POST /pair/start":
        return Response.json(await pairing(env).start());
      case "POST /pair/poll": {
        const { deviceCode } = (await req.json().catch(() => ({}))) as { deviceCode?: string };
        if (!deviceCode) return new Response("deviceCode required", { status: 400 });
        return Response.json(await pairing(env).poll(deviceCode));
      }
      case "GET /bridge":
        return connectBridge(req, env);
      case "GET /health":
        return new Response("ok");
    }
    return new Response("not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;

// OAuth for the ChatGPT connector wraps everything: it serves /oauth/token,
// /oauth/register and the .well-known metadata, checks tokens on /mcp, and
// passes every other request to `app` unchanged.
export default new OAuthProvider<Env>({
  apiRoute: "/mcp",
  apiHandler: mcpApi,
  defaultHandler: app,
  authorizeEndpoint: "/authorize",
  tokenEndpoint: "/oauth/token",
  clientRegistrationEndpoint: "/oauth/register",
  resourceMetadata: { resource: `${PUBLIC_ORIGIN}/mcp`, authorization_servers: [PUBLIC_ORIGIN], resource_name: "Threadrunner" },
  refreshTokenIdleTTL: 30 * 24 * 60 * 60,
});

// ---------- stubs ----------

const team = (env: Env, teamId: string) => env.TEAM.get(env.TEAM.idFromName(teamId));
const relayFor = (env: Env, teamId: string, userId: string) => env.RELAY.get(env.RELAY.idFromName(`${teamId}:${userId}`));
const pairing = (env: Env) => env.PAIRING.get(env.PAIRING.idFromName("global"));

// ---------- OAuth install ----------

/** state = nonce.expiry.hmac, and the nonce is also pinned in a cookie (blocks forged callbacks). */
async function startInstall(url: URL, env: Env): Promise<Response> {
  const nonce = randomToken(16);
  const exp = Date.now() + 10 * 60 * 1000;
  const state = `${nonce}.${exp}.${await hmacHex(env.SLACK_CLIENT_SECRET, `${nonce}.${exp}`)}`;
  const authorize = new URL("https://slack.com/oauth/v2/authorize");
  authorize.searchParams.set("client_id", env.SLACK_CLIENT_ID);
  authorize.searchParams.set("scope", BOT_SCOPES.join(","));
  authorize.searchParams.set("redirect_uri", `${url.origin}/oauth/callback`);
  authorize.searchParams.set("state", state);
  return new Response(null, {
    status: 302,
    headers: {
      location: authorize.toString(),
      "set-cookie": `tr_state=${nonce}; Path=/oauth; Max-Age=600; HttpOnly; Secure; SameSite=Lax`,
    },
  });
}

async function finishInstall(req: Request, url: URL, env: Env): Promise<Response> {
  if (url.searchParams.get("error")) return errorPage("Install was cancelled.");
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state") ?? "";
  const cookieNonce = /(?:^|;\s*)tr_state=([^;]+)/.exec(req.headers.get("cookie") ?? "")?.[1];

  const [nonce, exp, mac] = state.split(".");
  const valid =
    !!code &&
    !!nonce &&
    !!cookieNonce &&
    safeEqual(nonce, cookieNonce) &&
    Number(exp) > Date.now() &&
    safeEqual(mac ?? "", await hmacHex(env.SLACK_CLIENT_SECRET, `${nonce}.${exp}`));
  if (!valid) return errorPage("This install link expired or didn't start here. Please start again.");

  let access;
  try {
    access = await oauthAccess(env, code!, `${url.origin}/oauth/callback`);
  } catch (err: any) {
    return errorPage(`Slack didn't accept the install (${err.message}).`, 502);
  }

  await team(env, access.team.id).saveInstall({
    teamId: access.team.id,
    teamName: access.team.name,
    enterpriseId: access.enterprise?.id ?? null,
    botUserId: access.bot_user_id,
    botToken: access.access_token,
    scopes: access.scope,
    installedBy: access.authed_user.id,
  });

  const res = installed(access.team.name);
  res.headers.append("set-cookie", "tr_state=; Path=/oauth; Max-Age=0; HttpOnly; Secure; SameSite=Lax");
  return res;
}

// ---------- Slack events ----------

async function handleEvents(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const raw = await req.text();
  if (!(await verifySlackSignature(req.headers, raw, env.SLACK_SIGNING_SECRET))) {
    return new Response("bad signature", { status: 401 });
  }
  const body = JSON.parse(raw);
  if (body.type === "url_verification") return Response.json({ challenge: body.challenge });
  if (body.type !== "event_callback") return new Response("ok");
  // We ack fast; a retry means Slack missed our 200. Relays also dedupe by event_id.
  if (req.headers.get("x-slack-retry-num")) return new Response("ok");

  const teamId: string = body.team_id;
  const type: string = body.event?.type;

  if (type === "app_uninstalled" || type === "tokens_revoked") {
    ctx.waitUntil(uninstall(env, teamId).catch((err) => console.error("uninstall failed", teamId, err)));
    return new Response("ok");
  }

  const info = await team(env, teamId).info();
  if (!info) return new Response("ok"); // not installed (or uninstalled)

  const evt = toMessageEvent(body, info.botUserId);
  if (!evt) return new Response("ok");

  if (DISCONNECT_GPT_RE.test(evt.text) && evt.channelType === "im") {
    ctx.waitUntil(
      revokeLinks(env, teamId, evt.user).then((n) =>
        reply(env, evt, n ? "Disconnected ChatGPT. It can no longer send tasks to your computer." : "ChatGPT wasn't connected."),
      ),
    );
    return new Response("ok");
  }

  const connect = CONNECT_RE.exec(evt.text);
  if (connect) {
    ctx.waitUntil(claimPairing(env, evt, connect[1]));
    return new Response("ok");
  }

  const relay = relayFor(env, teamId, evt.user);
  if (!(await relay.isPaired())) {
    ctx.waitUntil(
      reply(env, evt, "Threadrunner isn't connected to your computer yet. In the bridge folder run `npm run pair`, then DM me the code it shows."),
    );
    return new Response("ok");
  }
  await relay.enqueue(evt);
  return new Response("ok");
}

async function claimPairing(env: Env, evt: MessageEvent, code: string) {
  const what = await pairing(env).peek(code);
  if (what?.purpose === "gpt") return claimGptLink(env, evt, code, what.clientName ?? "ChatGPT");
  const secret = randomToken();
  const token = `tr.${b64url(new TextEncoder().encode(`${evt.teamId}:${evt.user}`))}.${secret}`;
  const ok = await pairing(env).claim(code, evt.teamId, evt.user, token);
  if (ok) {
    await relayFor(env, evt.teamId, evt.user).pair(evt.teamId, evt.user, await sha256(secret));
    await team(env, evt.teamId).addMember(evt.user);
  }
  await reply(
    env,
    evt,
    ok
      ? "✅ Paired. Your bridge will pick up its credential in a moment. Then message me here or @mention me in a thread."
      : "That code didn't match or has expired. Run `npm run pair` again for a fresh one.",
  );
}

/** "connect <code>" from the ChatGPT link page: ties the connector to this Slack user. */
async function claimGptLink(env: Env, evt: MessageEvent, code: string, clientName: string) {
  if (evt.channelType !== "im") {
    await reply(env, evt, "To link ChatGPT, send that code to me in a direct message, not in a channel.");
    return;
  }
  if (!(await relayFor(env, evt.teamId, evt.user).isPaired())) {
    await reply(env, evt, "Pair your computer first: in the bridge folder run `npm run pair` and DM me that code. Then link ChatGPT again.");
    return;
  }
  const ok = await pairing(env).claim(code, evt.teamId, evt.user, "", evt.channel);
  await reply(
    env,
    evt,
    ok
      ? `✅ Linked ${clientName}. Tasks it sends will appear here as threads, and approvals come here too. ` +
          "If you didn't start this, reply `disconnect chatgpt`."
      : "That code didn't match or has expired. Start the ChatGPT connection again for a fresh one.",
  );
}

/** Reply privately: a DM reply in DMs, an ephemeral message in channels. */
async function reply(env: Env, evt: MessageEvent, text: string) {
  const token = await team(env, evt.teamId).botToken();
  if (!token) return;
  if (evt.channelType === "im") {
    await slackApi(env, token, "chat.postMessage", { channel: evt.channel, text });
  } else {
    await slackApi(env, token, "chat.postEphemeral", { channel: evt.channel, user: evt.user, thread_ts: evt.threadTs, text });
  }
}

async function uninstall(env: Env, teamId: string) {
  const members = await team(env, teamId).uninstall();
  await Promise.all(members.map((u) => relayFor(env, teamId, u).revoke()));
  await Promise.all(members.map((u) => revokeLinks(env, teamId, u).catch((err) => console.error("revoke ChatGPT failed", err))));
}

// ---------- button clicks ----------

async function handleInteractive(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const raw = await req.text();
  if (!(await verifySlackSignature(req.headers, raw, env.SLACK_SIGNING_SECRET))) {
    return new Response("bad signature", { status: 401 });
  }
  const parsed = toActionEvent(JSON.parse(new URLSearchParams(raw).get("payload") ?? "{}"));
  if (!parsed) return new Response("");
  const { owner, event } = parsed;

  if (event.user !== owner) {
    ctx.waitUntil(
      team(env, event.teamId)
        .botToken()
        .then(
          (token) =>
            token &&
            slackApi(env, token, "chat.postEphemeral", {
              channel: event.channel,
              user: event.user,
              text: `Only <@${owner}> can answer this. It's their computer.`,
            }),
        ),
    );
    return new Response("");
  }
  await relayFor(env, event.teamId, owner).enqueue(event);
  return new Response(""); // empty 200: the bridge rewrites the message itself
}

// ---------- bridge connection ----------

/** Token format: tr.<b64url("teamId:userId")>.<secret>. The Relay checks sha256(secret). */
async function connectBridge(req: Request, env: Env): Promise<Response> {
  if (req.headers.get("upgrade") !== "websocket") return new Response("expected websocket", { status: 426 });
  const auth = req.headers.get("authorization") ?? "";
  const [prefix, who, secret] = auth.replace(/^Bearer /, "").split(".");
  if (prefix !== "tr" || !who || !secret) return new Response("unauthorized", { status: 401 });

  let teamId: string, userId: string;
  try {
    [teamId, userId] = new TextDecoder().decode(fromB64url(who)).split(":");
  } catch {
    return new Response("unauthorized", { status: 401 });
  }
  if (!teamId || !userId) return new Response("unauthorized", { status: 401 });

  const headers = new Headers(req.headers);
  headers.delete("authorization");
  headers.set("x-bridge-secret", secret);
  return relayFor(env, teamId, userId).fetch(new Request(req.url, { headers }));
}
