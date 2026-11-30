import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { PermissionMode } from "@anthropic-ai/claude-agent-sdk";

export const DEFAULT_RELAY = "https://threadrunner.adrian-266.workers.dev";

export function credentialsPath() {
  return resolve(process.env.CREDENTIALS_FILE ?? "credentials.json");
}

export function relayBase() {
  return (process.env.RELAY_URL ?? DEFAULT_RELAY).replace(/\/$/, "");
}

export function loadConfig() {
  const path = credentialsPath();
  const creds = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : {};
  const token = process.env.BRIDGE_TOKEN ?? creds.token;
  if (!token) {
    console.error("Not paired yet. Run `npm run pair` first.");
    process.exit(1);
  }
  const base = (process.env.RELAY_URL ?? creds.relayUrl ?? DEFAULT_RELAY).replace(/\/$/, "");

  const permissionMode = (process.env.PERMISSION_MODE ?? "acceptEdits") as PermissionMode;
  if (permissionMode === "bypassPermissions") {
    console.error("Refusing PERMISSION_MODE=bypassPermissions: every tool call should be approvable from Slack.");
    process.exit(1);
  }

  return {
    relayWs: base.replace(/^http/, "ws") + "/bridge",
    token,
    defaultCwd: resolve(process.env.DEFAULT_CWD ?? process.cwd()),
    channelCwds: JSON.parse(process.env.CHANNEL_CWDS || "{}") as Record<string, string>,
    permissionMode,
    allowedTools: process.env.ALLOWED_TOOLS?.split(",").map((s) => s.trim()).filter(Boolean),
    model: process.env.CLAUDE_MODEL || undefined,
    sessionsFile: resolve(process.env.SESSIONS_FILE ?? "sessions.json"),
    approvalTimeoutMs: Number(process.env.APPROVAL_TIMEOUT_MINUTES ?? "15") * 60_000,
  };
}
