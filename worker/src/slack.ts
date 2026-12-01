import { hmacHex, safeEqual } from "./crypto";
import type { Env } from "./index";

const MAX_SKEW_SECONDS = 60 * 5;

export const BOT_SCOPES = [
  "app_mentions:read",
  "im:history",
  "chat:write",
  "reactions:write",
  "channels:history",
  "groups:history",
];

export async function verifySlackSignature(
  headers: Headers,
  rawBody: string,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<boolean> {
  const ts = headers.get("x-slack-request-timestamp");
  const sig = headers.get("x-slack-signature");
  if (!ts || !sig || !secret) return false;
  if (Math.abs(nowSeconds - Number(ts)) > MAX_SKEW_SECONDS) return false;
  return safeEqual("v0=" + (await hmacHex(secret, `v0:${ts}:${rawBody}`)), sig);
}

export function slackApiBase(env: Env) {
  return env.SLACK_API_BASE || "https://slack.com/api";
}

export async function slackApi<T = any>(env: Env, token: string | null, method: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${slackApiBase(env)}/${method}`, {
    method: "POST",
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      "content-type": "application/json; charset=utf-8",
    },
    body: JSON.stringify(body),
  });
  if (res.status === 429) {
    const err: any = new Error("ratelimited");
    err.retryAfter = Number(res.headers.get("retry-after") ?? "1");
    throw err;
  }
  const json = (await res.json()) as any;
  if (!json.ok) throw new Error(json.error ?? `http_${res.status}`);
  return json;
}

/** oauth.v2.access takes form-encoded client credentials, not a bearer token. */
export async function oauthAccess(env: Env, code: string, redirectUri: string) {
  const res = await fetch(`${slackApiBase(env)}/oauth.v2.access`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      redirect_uri: redirectUri,
      client_id: env.SLACK_CLIENT_ID,
      client_secret: env.SLACK_CLIENT_SECRET,
    }),
  });
  const json = (await res.json()) as any;
  if (!json.ok) throw new Error(json.error ?? "oauth_failed");
  return json as {
    access_token: string;
    bot_user_id: string;
    scope: string;
    team: { id: string; name: string };
    enterprise: { id: string } | null;
    authed_user: { id: string };
  };
}

// ---------- events the bridge receives ----------

export interface MessageEvent {
  kind: "message";
  id: string; // Slack event_id
  receivedAt: number;
  teamId: string;
  channel: string;
  channelType: string;
  user: string;
  text: string; // bot mention already stripped
  ts: string;
  threadTs: string;
  taskId?: string; // set when the message came from ChatGPT; the bridge reports the result back
}

export interface ActionEvent {
  kind: "action";
  id: string;
  receivedAt: number;
  teamId: string;
  actionId: string; // cc_approve | cc_always | cc_deny
  value: string; // approval id
  user: string;
  channel: string;
  messageTs: string;
}

export type RelayEvent = MessageEvent | ActionEvent;

/** Keep only human messages addressed to the bot; drop edits, joins, bot echoes. */
export function toMessageEvent(body: any, botUserId: string): MessageEvent | null {
  const e = body.event;
  if (!e) return null;
  if (e.bot_id || e.subtype) return null;
  if (!e.user || typeof e.text !== "string") return null;
  if (e.user === botUserId) return null;

  const isMention = e.type === "app_mention";
  const isDm = e.type === "message" && e.channel_type === "im";
  if (!isMention && !isDm) return null;

  return {
    kind: "message",
    id: body.event_id,
    receivedAt: Date.now(),
    teamId: body.team_id,
    channel: e.channel,
    channelType: e.channel_type ?? (isMention ? "channel" : "im"),
    user: e.user,
    text: e.text.replaceAll(`<@${botUserId}>`, "").trim(),
    ts: e.ts,
    threadTs: e.thread_ts ?? e.ts,
  };
}

/**
 * Approval buttons carry `<ownerUserId>|<approvalId>` so a click is routed to the
 * bridge that asked. Only the owner may answer.
 */
export function toActionEvent(payload: any): { owner: string; event: ActionEvent } | null {
  if (payload.type !== "block_actions") return null;
  const action = payload.actions?.[0];
  if (!action || !String(action.action_id).startsWith("cc_")) return null;
  const [owner, approvalId] = String(action.value ?? "").split("|");
  if (!owner || !approvalId) return null;
  return {
    owner,
    event: {
      kind: "action",
      id: `act:${approvalId}:${payload.user.id}:${action.action_ts}`,
      receivedAt: Date.now(),
      teamId: payload.team?.id ?? payload.user?.team_id,
      actionId: action.action_id,
      value: approvalId,
      user: payload.user.id,
      channel: payload.channel?.id ?? payload.container?.channel_id,
      messageTs: payload.message?.ts ?? payload.container?.message_ts,
    },
  };
}
