import { DurableObject } from "cloudflare:workers";
import { safeEqual, sha256 } from "./crypto";
import { slackApi, type MessageEvent, type RelayEvent } from "./slack";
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

/** A task sent from ChatGPT. It runs as a thread in the owner's DM with Threadrunner. */
export interface Task {
  id: string;
  status: "running" | "done" | "failed";
  threadTs: string;
  createdAt: number;
  finishedAt?: number;
  result?: string;
}

const TASK_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_RESULT_CHARS = 100_000;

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
    if (evt.kind === "message") {
      await this.allowChannel(evt.channel);
      if (evt.channelType === "im") await this.ctx.storage.put("dm", evt.channel);
    }
    await this.ctx.storage.put(key, evt);
    this.broadcast({ type: "event", event: evt });
    return "queued";
  }

  async status() {
    const pending = await this.ctx.storage.list({ prefix: "evt:" });
    return { paired: await this.isPaired(), bridgesConnected: this.ctx.getWebSockets().length, pending: pending.size };
  }

  /** Remember the owner's DM with Threadrunner (where ChatGPT tasks run). */
  async setDm(channel: string) {
    await this.allowChannel(channel);
    await this.ctx.storage.put("dm", channel);
  }

  /**
   * Start a ChatGPT task: post the prompt into the owner's DM (a new thread, or
   * a reply in `threadTs` to continue one) and queue it for the bridge like a
   * Slack message. The bridge sends the final answer back as `task_result`.
   */
  async submitTask(prompt: string, threadTs?: string): Promise<{ ok: true; task: Task; bridgeConnected: boolean } | { ok: false; error: string }> {
    const owner = await this.ctx.storage.get<Owner>("owner");
    if (!owner) return { ok: false, error: "Threadrunner isn't paired with your computer. Run `npm run pair` in the bridge folder." };
    const dm = await this.ctx.storage.get<string>("dm");
    if (!dm) return { ok: false, error: "Send Threadrunner any direct message in Slack once, then try again." };
    if (threadTs && !(await this.ctx.storage.get(`thread:${threadTs}`))) {
      return { ok: false, error: "Unknown thread_id. Use a thread_id returned by an earlier task, or leave it out to start a new thread." };
    }
    const token = await this.env.TEAM.get(this.env.TEAM.idFromName(owner.teamId)).botToken();
    if (!token) return { ok: false, error: "Threadrunner is no longer installed in your Slack workspace." };

    const posted = await slackApi(this.env, token, "chat.postMessage", {
      channel: dm,
      ...(threadTs ? { thread_ts: threadTs } : {}),
      text: `*From ChatGPT:*\n${prompt}`,
      unfurl_links: false,
    });
    const ts: string = posted.ts;
    const thread = threadTs ?? ts;
    const task: Task = { id: crypto.randomUUID(), status: "running", threadTs: thread, createdAt: Date.now() };
    await this.ctx.storage.put(`task:${task.id}`, task);
    await this.ctx.storage.put(`thread:${thread}`, Date.now());

    const evt: MessageEvent = {
      kind: "message",
      id: `gpt:${task.id}`,
      receivedAt: Date.now(),
      teamId: owner.teamId,
      channel: dm,
      channelType: "im",
      user: owner.userId,
      text: prompt,
      ts,
      threadTs: thread,
      taskId: task.id,
    };
    await this.enqueue(evt);
    await this.scheduleCleanup();
    return { ok: true, task, bridgeConnected: this.ctx.getWebSockets().length > 0 };
  }

  async getTask(id: string): Promise<Task | null> {
    return (await this.ctx.storage.get<Task>(`task:${id}`)) ?? null;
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
    } else if (msg.type === "task_result" && typeof msg.taskId === "string") {
      const task = await this.ctx.storage.get<Task>(`task:${msg.taskId}`);
      if (task && task.status === "running") {
        task.status = msg.ok ? "done" : "failed";
        task.result = String(msg.text ?? "").slice(0, MAX_RESULT_CHARS);
        task.finishedAt = Date.now();
        await this.ctx.storage.put(`task:${task.id}`, task);
      }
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

    // ChatGPT tasks and their threads are kept for a week.
    const taskCutoff = Date.now() - TASK_TTL_MS;
    const tasks = await this.ctx.storage.list<Task>({ prefix: "task:" });
    const threads = await this.ctx.storage.list<number>({ prefix: "thread:" });
    const oldTasks = [...tasks].filter(([, t]) => t.createdAt < taskCutoff).map(([k]) => k);
    const oldThreads = [...threads].filter(([, t]) => t < taskCutoff).map(([k]) => k);
    if (oldTasks.length || oldThreads.length) await this.ctx.storage.delete([...oldTasks, ...oldThreads]);

    if (done.size > stale.length || tasks.size > oldTasks.length || threads.size > oldThreads.length) await this.scheduleCleanup();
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
