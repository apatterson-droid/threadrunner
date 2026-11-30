import { DurableObject } from "cloudflare:workers";
import { decrypt, encrypt } from "./crypto";
import type { Env } from "./index";

interface Install {
  teamId: string;
  teamName: string;
  enterpriseId: string | null;
  botUserId: string;
  botTokenEnc: string; // AES-GCM, see crypto.ts
  scopes: string;
  installedBy: string;
  installedAt: number;
}

/** One per Slack workspace: its encrypted bot token and which users have paired a bridge. */
export class Team extends DurableObject<Env> {
  async saveInstall(i: Omit<Install, "botTokenEnc" | "installedAt"> & { botToken: string }) {
    const { botToken, ...rest } = i;
    const install: Install = {
      ...rest,
      botTokenEnc: await encrypt(this.env.TOKEN_ENC_KEY, botToken),
      installedAt: Date.now(),
    };
    await this.ctx.storage.put("install", install);
  }

  async info(): Promise<{ botUserId: string; teamName: string } | null> {
    const i = await this.ctx.storage.get<Install>("install");
    return i ? { botUserId: i.botUserId, teamName: i.teamName } : null;
  }

  /** Decrypted only inside the Worker, only for an outgoing Slack call. */
  async botToken(): Promise<string | null> {
    const i = await this.ctx.storage.get<Install>("install");
    return i ? decrypt(this.env.TOKEN_ENC_KEY, i.botTokenEnc) : null;
  }

  async addMember(userId: string) {
    const members = (await this.ctx.storage.get<string[]>("members")) ?? [];
    if (!members.includes(userId)) await this.ctx.storage.put("members", [...members, userId]);
  }

  /** app_uninstalled / tokens_revoked: forget the token, return paired users so their bridges can be cut off. */
  async uninstall(): Promise<string[]> {
    const members = (await this.ctx.storage.get<string[]>("members")) ?? [];
    await this.ctx.storage.deleteAll();
    return members;
  }
}
