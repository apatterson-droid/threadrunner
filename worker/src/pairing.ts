import { DurableObject } from "cloudflare:workers";
import { randomToken } from "./crypto";
import type { Env } from "./index";

/**
 * Device-code pairing, so a bridge credential never appears in Slack:
 *   1. bridge: POST /pair/start → { deviceCode, userCode }
 *   2. user DMs the bot "connect <userCode>" → bound to that Slack user
 *   3. bridge: POST /pair/poll { deviceCode } → { token } (once)
 *
 * The same codes link ChatGPT: the /authorize page starts a "gpt" pairing that
 * carries the pending OAuth request, and the user DMs the code to prove which
 * Slack user they are.
 */
export type PairPurpose = "bridge" | "gpt";

interface PendingPair {
  deviceCode: string;
  userCode: string;
  expiresAt: number;
  purpose?: PairPurpose; // missing = bridge (older entries)
  authRequest?: string; // gpt only: the OAuth request to complete, as JSON
  clientName?: string;
  claimed?: { teamId: string; userId: string; token: string; channel?: string };
}

const TTL_MS = 10 * 60 * 1000;
// No 0/O/1/I/L to keep codes easy to read and type.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

function userCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const chars = [...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join("");
  return `${chars.slice(0, 4)}-${chars.slice(4)}`;
}

function usrKey(code: string) {
  const normalized = code.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return `usr:${normalized.slice(0, 4)}-${normalized.slice(4, 8)}`;
}

export class Pairing extends DurableObject<Env> {
  async start(link?: { authRequest: string; clientName: string }): Promise<{ deviceCode: string; userCode: string; expiresIn: number }> {
    const p: PendingPair = {
      deviceCode: randomToken(),
      userCode: userCode(),
      expiresAt: Date.now() + TTL_MS,
      ...(link ? { purpose: "gpt" as const, ...link } : {}),
    };
    await this.ctx.storage.put(`dev:${p.deviceCode}`, p);
    await this.ctx.storage.put(`usr:${p.userCode}`, p.deviceCode);
    await this.scheduleSweep();
    return { deviceCode: p.deviceCode, userCode: p.userCode, expiresIn: TTL_MS / 1000 };
  }

  /** What a code is for, without using it up. */
  async peek(code: string): Promise<{ purpose: PairPurpose; clientName?: string } | null> {
    const deviceCode = await this.ctx.storage.get<string>(usrKey(code));
    const p = deviceCode ? await this.ctx.storage.get<PendingPair>(`dev:${deviceCode}`) : undefined;
    if (!p || p.claimed || p.expiresAt < Date.now()) return null;
    return { purpose: p.purpose ?? "bridge", clientName: p.clientName };
  }

  /** Called when a Slack user sends "connect XXXX-XXXX". `token` is minted by the caller (bridge codes only). */
  async claim(code: string, teamId: string, userId: string, token: string, channel?: string): Promise<boolean> {
    const key = usrKey(code);
    const deviceCode = await this.ctx.storage.get<string>(key);
    if (!deviceCode) return false;
    const p = await this.ctx.storage.get<PendingPair>(`dev:${deviceCode}`);
    if (!p || p.claimed || p.expiresAt < Date.now()) return false;
    p.claimed = { teamId, userId, token, channel };
    await this.ctx.storage.put(`dev:${deviceCode}`, p);
    await this.ctx.storage.delete(key); // one use
    return true;
  }

  async poll(deviceCode: string): Promise<{ status: "pending" | "expired" } | { status: "ok"; token: string; teamId: string; userId: string }> {
    const p = await this.ctx.storage.get<PendingPair>(`dev:${deviceCode}`);
    if (!p || p.expiresAt < Date.now() || p.purpose === "gpt") return { status: "expired" };
    if (!p.claimed) return { status: "pending" };
    await this.ctx.storage.delete(`dev:${deviceCode}`); // token handed out exactly once
    const { teamId, userId, token } = p.claimed;
    return { status: "ok", teamId, userId, token };
  }

  /** The /authorize page's poll for a ChatGPT link. Hands the result out once. */
  async pollLink(
    deviceCode: string,
  ): Promise<{ status: "pending" | "expired" } | { status: "ok"; teamId: string; userId: string; channel?: string; authRequest: string }> {
    const p = await this.ctx.storage.get<PendingPair>(`dev:${deviceCode}`);
    if (!p || p.expiresAt < Date.now() || p.purpose !== "gpt") return { status: "expired" };
    if (!p.claimed) return { status: "pending" };
    await this.ctx.storage.delete(`dev:${deviceCode}`);
    return { status: "ok", teamId: p.claimed.teamId, userId: p.claimed.userId, channel: p.claimed.channel, authRequest: p.authRequest ?? "{}" };
  }

  async alarm() {
    const now = Date.now();
    const all = await this.ctx.storage.list<PendingPair | string>();
    const stale: string[] = [];
    for (const [k, v] of all) {
      if (k.startsWith("dev:") && (v as PendingPair).expiresAt < now) {
        stale.push(k, `usr:${(v as PendingPair).userCode}`);
      }
    }
    if (stale.length) await this.ctx.storage.delete(stale);
    if (all.size > stale.length) await this.scheduleSweep();
  }

  private async scheduleSweep() {
    if ((await this.ctx.storage.getAlarm()) == null) await this.ctx.storage.setAlarm(Date.now() + TTL_MS);
  }
}
