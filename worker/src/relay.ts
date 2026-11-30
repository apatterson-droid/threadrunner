import { DurableObject } from "cloudflare:workers";
import { safeEqual, sha256 } from "./crypto";
import { slackApi, type RelayEvent } from "./slack";
import type { Env } from "./index";

/**
 * One per paired user (name = "<teamId>:<userId>"): a durable queue of that
 * user's Slack events, the WebSocket to their bridge, and a narrow Slack proxy
 * so the bridge never holds the workspace bot token.
 */
interface Owner {
  teamId: string;
  userId: string;
  tokenHash: string;
}

// The only Slack calls a bridge may make, each limited to channels this user has messaged the bot in.
const ALLOWED_METHODS = new Set([
  "chat.postMessage",
  "chat.update",
  "chat.postEphemeral",
  "reactions.add",
  "reactions.remove",
  "conversations.replies",
]);

export class Relay extends DurableObject<Env> {
  async pair(teamId: string, userId: string, tokenHash: string) {
    // Re-pairing replaces the old credential and drops any connected bridge.
    this.goodbye("replaced", 4001);
    await this.ctx.storage.put("owner", { teamId, userId, tokenHash } satisfies Owner);
  }

  async isPaired(): Promise<boolean> {
    return !!(await this.ctx.storage.get<Owner>("owner"));
  }

  async revoke() {
    this.goodbye("revoked", 4003);
    await this.ctx.storage.deleteAll();
  }

  async enqueue(evt: RelayEvent): Promise<"queued" | "dup"> {
    const key = `evt:${evt.id}`;
    if ((await this.ctx.storage.get(key)) || (await this.ctx.storage.get(`done:${evt.id}`))) return "dup";
    if (evt.kind === "message") await this.allowChannel(evt.channel);
    await this.ctx.storage.put(key, evt);
    this.broadcast({ type: "event", event: evt });
    return "queued";
  }

  async status() {
    const pending = await this.ctx.storage.list({ prefix: "evt:" });
    return { paired: await this.isPaired(), bridgesConnected: this.ctx.getWebSockets().length, pending: pending.size };
  }

  async fetch(req: Request): Promise<Response> {
    if (req.headers.get("upgrade") !== "websocket") return new Response("expected websocket", { status: 426 });

    const owner = await this.ctx.storage.get<Owner>("owner");
    const secret = req.headers.get("x-bridge-secret") ?? "";
    if (!owner || !safeEqual(await sha256(secret), owner.tokenHash)) {
      return new Response("unauthorized", { status: 401 });
    }

    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    const team = this.env.TEAM.get(this.env.TEAM.idFromName(owner.teamId));
    const info = await team.info();
    server.send(JSON.stringify({ type: "hello", teamId: owner.teamId, userId: owner.userId, botUserId: info?.botUserId, teamName: info?.teamName }));

    const pending = await this.ctx.storage.list<RelayEvent>({ prefix: "evt:" });
    for (const event of [...pending.values()].sort((a, b) => a.receivedAt - b.receivedAt)) {
      server.send(JSON.stringify({ type: "event", event }));
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    let msg: any;
    try {
      msg = JSON.parse(typeof message === "string" ? message : new TextDecoder().decode(message));
    } catch {
      return;
    }
    if (msg.type === "ack" && typeof msg.id === "string") {
      await this.ctx.storage.delete(`evt:${msg.id}`);
      await this.ctx.storage.put(`done:${msg.id}`, Date.now());
      await this.scheduleCleanup();
    } else if (msg.type === "ping") {
      ws.send(JSON.stringify({ type: "pong" }));
    } else if (msg.type === "slack") {
      const reply = await this.proxySlack(msg.method, msg.args ?? {});
      ws.send(JSON.stringify({ type: "slack_result", reqId: msg.reqId, ...reply }));
    }
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string) {
    try {
      ws.close(code, reason); // complete the close handshake; throws for reserved codes like 1006
    } catch {
      /* already closed */
    }
  }

  private async proxySlack(method: string, args: Record<string, unknown>) {
    const owner = await this.ctx.storage.get<Owner>("owner");
    if (!owner) return { ok: false, error: "not_paired" };
    if (!ALLOWED_METHODS.has(method)) return { ok: false, error: "method_not_allowed" };

    const channel = String(args.channel ?? "");
    const channels = (await this.ctx.storage.get<string[]>("channels")) ?? [];
    if (!channels.includes(channel)) return { ok: false, error: "channel_not_allowed" };
    if (method === "chat.postEphemeral" && args.user !== owner.userId) {
      return { ok: false, error: "ephemeral_only_to_owner" };
    }

    const team = this.env.TEAM.get(this.env.TEAM.idFromName(owner.teamId));
    const token = await team.botToken();
    if (!token) return { ok: false, error: "workspace_not_installed" };
    try {
      return { ok: true, data: await slackApi(this.env, token, method, args) };
    } catch (err: any) {
      return { ok: false, error: err.message, retryAfter: err.retryAfter };
    }
  }

  private async allowChannel(channel: string) {
    const channels = (await this.ctx.storage.get<string[]>("channels")) ?? [];
    if (!channels.includes(channel)) await this.ctx.storage.put("channels", [...channels, channel].slice(-500));
  }

  /** Forget acked ids after an hour; Slack never retries that late. */
  async alarm() {
    const cutoff = Date.now() - 60 * 60 * 1000;
    const done = await this.ctx.storage.list<number>({ prefix: "done:" });
    const stale = [...done].filter(([, t]) => t < cutoff).map(([k]) => k);
    if (stale.length) await this.ctx.storage.delete(stale);
    if (done.size > stale.length) await this.scheduleCleanup();
  }

  private async scheduleCleanup() {
    if ((await this.ctx.storage.getAlarm()) == null) await this.ctx.storage.setAlarm(Date.now() + 60 * 60 * 1000);
  }

  /** Tell bridges why before closing: a close frame alone isn't always delivered promptly. */
  private goodbye(reason: "replaced" | "revoked", code: number) {
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(JSON.stringify({ type: "goodbye", reason }));
        ws.close(code, reason);
      } catch {
        /* already closing */
      }
    }
  }

  private broadcast(msg: unknown) {
    const data = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(data);
      } catch {
        /* closing; event stays queued for replay */
      }
    }
  }
}
