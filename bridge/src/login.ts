// Opens the sign-in for the Claude Code bundled with the Agent SDK (the one the bridge runs).
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const pkg = `@anthropic-ai/claude-agent-sdk-${process.platform}-${process.arch}`;
let bin: string | undefined;
try {
  bin = join(dirname(require.resolve(`${pkg}/package.json`)), process.platform === "win32" ? "claude.exe" : "claude");
} catch {}

if (!bin || !existsSync(bin)) {
  console.error(`Couldn't find ${pkg}. Run \`npm install\` first, or set ANTHROPIC_API_KEY in .env instead.`);
  process.exit(1);
}
process.exit(spawnSync(bin, ["/login"], { stdio: "inherit" }).status ?? 1);
