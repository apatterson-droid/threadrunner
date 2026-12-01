/**
 * The bridge's single connection to the Threadrunner relay: receives events,
 * acks them, and makes Slack calls through the relay (the bridge never holds
 * a workspace token). Reconnects with backoff; Slack calls made while
 * disconnected wait for the next connection.
 */
import WebSocket from "ws";

export interface Hello {
  teamId: string;
  userId: string;
  botUserId?: string;
  teamName?: string;
}

type Handler = (event: any) => void;

export class RelayConnection {
  private ws: WebSocket | null = null;
  private open = false;
  private waiters: (() => void)[] = [];
  private calls = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
  private nextId = 1;
  hello: Hello | null = null;
  private helloWaiters: ((h: Hello) => void)[] = [];

  constructor(
    private url: string,
    private token: string,
    private onEvent: Handler,
  ) {}

  start(attempt = 0) {
    const ws = new WebSocket(this.url, { headers: { authorization: `Bearer ${this.token}` } });
    this.ws = ws;
    let pinger: NodeJS.Timeout;

    ws.on("open", () => {
      attempt = 0;
      this.open = true;
      pinger = setInterval(() => ws.send(JSON.stringify({ type: "ping" })), 30_000);
      for (const w of this.waiters.splice(0)) w();
    });

    ws.on("message", (data) => {
      const msg = JSON.parse(data.toString());
      if (msg.type === "goodbye") {
        console.error(
          msg.reason === "replaced"
            ? "This bridge was replaced by a newer pairing."
            : "Access revoked (Threadrunner was uninstalled from the workspace). Run `npm run pair` after reinstalling.",
        );
        process.exit(1);
      } else if (msg.type === "hello") {
        this.hello = msg;
        for (const w of this.helloWaiters.splice(0)) w(msg);
      } else if (msg.type === "event") {
        ws.send(JSON.stringify({ type: "ack", id: msg.event.id }));
        this.onEvent(msg.event);
      } else if (msg.type === "slack_result") {
        const call = this.calls.get(msg.reqId);
        if (!call) return;
        this.calls.delete(msg.reqId);
        if (msg.ok) call.resolve(msg.data);
        else {
          const err: any = new Error(`slack: ${msg.error}`);
          err.retryAfter = msg.retryAfter;
          call.reject(err);
        }
      }
    });

    let fatal = false;
    ws.on("unexpected-response", (_req, res) => {
      console.error(`relay refused connection: HTTP ${res.statusCode}`);
      if (res.statusCode === 401) {
        console.error("Credential rejected (re-paired elsewhere or app uninstalled). Run `npm run pair`.");
        fatal = true;
      }
    });
    ws.on("error", (err) => console.error("ws error:", err.message));
    ws.on("close", (code) => {
      clearInterval(pinger);
      this.open = false;
      for (const [, c] of this.calls) c.reject(new Error("relay disconnected"));
      this.calls.clear();
      if (fatal || code === 4001 || code === 4003) {
        console.error(code === 4001 ? "This bridge was replaced by a newer pairing." : code === 4003 ? "Access revoked (app uninstalled)." : "");
        process.exit(1);
      }
      const delay = Math.min(30_000, 1000 * 2 ** attempt);
      console.log(`disconnected; retrying in ${delay / 1000}s`);
      setTimeout(() => this.start(attempt + 1), delay);
    });
  }

  waitForHello(): Promise<Hello> {
    return this.hello ? Promise.resolve(this.hello) : new Promise((r) => this.helloWaiters.push(r));
  }

  private waitOpen(timeoutMs: number): Promise<void> {
    if (this.open) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error("relay not connected")), timeoutMs);
      this.waiters.push(() => {
        clearTimeout(t);
        resolve();
      });
    });
  }

  /** Fire-and-forget message to the relay, sent once connected (waits up to 2 minutes). */
  async send(msg: Record<string, unknown>): Promise<void> {
    await this.waitOpen(120_000);
    this.ws!.send(JSON.stringify(msg));
  }

  /** Slack Web API call proxied through the relay. Retries rate limits and short disconnects. */
  async slack<T = any>(method: string, args: Record<string, unknown>, attempt = 0): Promise<T> {
    await this.waitOpen(120_000);
    const reqId = this.nextId++;
    const p = new Promise<T>((resolve, reject) => this.calls.set(reqId, { resolve, reject }));
    this.ws!.send(JSON.stringify({ type: "slack", reqId, method, args }));
    try {
      return await p;
    } catch (err: any) {
      if (attempt < 3 && (err.retryAfter || err.message === "relay disconnected")) {
        await new Promise((r) => setTimeout(r, (err.retryAfter ?? 1) * 1000));
        return this.slack(method, args, attempt + 1);
      }
      throw err;
    }
  }
}
