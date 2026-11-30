/**
 * `npm run pair` — link this computer to your Slack user.
 * Prints a code; you DM Threadrunner "connect <code>"; the credential is saved
 * locally (never shown in Slack).
 */
import { writeFileSync, chmodSync } from "node:fs";
import { credentialsPath, relayBase } from "./config.js";

const base = relayBase();
const start = await fetch(`${base}/pair/start`, { method: "POST" });
if (!start.ok) {
  console.error(`Couldn't reach ${base} (HTTP ${start.status}).`);
  process.exit(1);
}
const { deviceCode, userCode, expiresIn } = (await start.json()) as {
  deviceCode: string;
  userCode: string;
  expiresIn: number;
};

console.log(`\nIn Slack, DM Threadrunner:\n\n    connect ${userCode}\n\nWaiting (expires in ${Math.round(expiresIn / 60)} min)…`);

const deadline = Date.now() + expiresIn * 1000;
while (Date.now() < deadline) {
  await new Promise((r) => setTimeout(r, 2000));
  const res = await fetch(`${base}/pair/poll`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ deviceCode }),
  }).catch(() => null);
  if (!res?.ok) continue;
  const r = (await res.json()) as { status: string; token?: string; teamId?: string; userId?: string };
  if (r.status === "expired") break;
  if (r.status === "ok") {
    const path = credentialsPath();
    writeFileSync(path, JSON.stringify({ relayUrl: base, token: r.token, teamId: r.teamId, userId: r.userId }, null, 2));
    chmodSync(path, 0o600);
    console.log(`\nPaired as <@${r.userId}>. Credential saved to ${path}.\nNow run: npm start`);
    process.exit(0);
  }
}
console.error("\nCode expired. Run `npm run pair` again.");
process.exit(1);
