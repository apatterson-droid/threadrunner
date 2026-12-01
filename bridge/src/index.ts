/**
 * Threadrunner bridge: connects out to the relay, receives your Slack
 * messages, and runs each Slack thread as its own resumable Claude Code
 * session on this machine. Slack calls go back through the relay.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { query, type SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { Slack, chunkMarkdown } from "./slack.js";
import { Approvals, type ActionEvent } from "./approvals.js";
import { RelayConnection } from "./relay.js";
import { loadConfig } from "./config.js";

const config = loadConfig();
const relay = new RelayConnection(config.relayWs, config.token, onEvent);
const slack = new Slack((method, args) => relay.slack(method, args));
const approvals = new Approvals(slack, () => relay.hello?.userId ?? "", config.approvalTimeoutMs);

// ---------- thread → session store ----------

interface ThreadSession {
  sessionId: string;
  cwd: string;
  updatedAt: number;
}

const sessions: Record<string, ThreadSession> = existsSync(config.sessionsFile)
  ? JSON.parse(readFileSync(config.sessionsFile, "utf8"))
  : {};

function saveSessions() {
  writeFileSync(config.sessionsFile, JSON.stringify(sessions, null, 2));
}

// ---------- relay events ----------

interface MessageEvent {
  kind: "message";
  id: string;
  channel: string;
  channelType: string;
  user: string;
  text: string;
  ts: string;
  threadTs: string;
  taskId?: string; // sent from ChatGPT: report the final answer back to the relay
}

type RelayEvent = MessageEvent | ActionEvent;

const seen = new Set<string>();
const queues = new Map<string, Promise<void>>(); // one run at a time per thread
const running = new Map<string, AbortController>();
function threadKey(e: MessageEvent) {
  return `${e.channel}:${e.threadTs}`;
}

async function handle(e: MessageEvent) {
  const key = threadKey(e);
  const text = e.text.trim(); // relay already stripped the @mention
  const cmd = text.toLowerCase();

  if (cmd === "stop" && !e.taskId) {
    const ctl = running.get(key);
    if (ctl) ctl.abort();
    await slack.react(e.channel, e.ts, ctl ? "octagonal_sign" : "shrug");
    return;
  }
  if ((cmd === "reset" || cmd === "new") && !e.taskId) {
    delete sessions[key];
    saveSessions();
    await slack.react(e.channel, e.ts, "broom");
    return;
  }
  if (!text) return;

  // Queue behind any run already going in this thread.
  const prev = queues.get(key) ?? Promise.resolve();
  const next = prev.then(() => runClaude(e, key, text)).catch((err) => console.error(err));
  queues.set(key, next);
  next.finally(() => queues.get(key) === next && queues.delete(key));
}

async function runClaude(e: MessageEvent, key: string, text: string) {
  const existing = sessions[key];
  const cwd = existing?.cwd ?? resolve(config.channelCwds[e.channel] ?? config.defaultCwd);

  let prompt = text;
  // First time Claude sees a thread someone else started: give it the backstory.
  if (!existing && e.threadTs !== e.ts) {
    const history = await slack.threadMessages(e.channel, e.threadTs).catch(() => []);
    const lines = history
      .filter((m) => m.ts !== e.ts)
      .map((m) => `<@${m.user ?? m.bot_id}>: ${m.text}`);
    if (lines.length) {
      prompt = `Earlier messages in this Slack thread:\n${lines.join("\n")}\n\nNew message from <@${e.user}>:\n${text}`;
    }
  }

  await slack.react(e.channel, e.ts, "eyes");
  const statusTs = await slack.post(e.channel, e.threadTs, "_Working…_");
  const status = new StatusLine(e.channel, statusTs);

  const abort = new AbortController();
  running.set(key, abort);

  let finalText = "";
  let ok = false;
  try {
    const q = query({
      prompt,
      options: {
        cwd,
        resume: existing?.sessionId,
        abortController: abort,
        permissionMode: config.permissionMode,
        allowedTools: config.allowedTools,
        model: config.model,
        settingSources: ["user", "project", "local"],
        systemPrompt: {
          type: "preset",
          preset: "claude_code",
          append:
            "You are being driven from a Slack thread. The user reads your final message in Slack, " +
            "so keep it concise, lead with the answer, and use standard Markdown. " +
            "Tool calls that need permission are sent to the user as Approve/Deny buttons in Slack; " +
            "if one is denied, don't retry it — explain or take another approach.",
        },
        canUseTool: approvals.forThread(e.channel, e.threadTs, (line) => status.note(line)),
      },
    });

    for await (const msg of q) {
      if (msg.session_id && sessions[key]?.sessionId !== msg.session_id) {
        sessions[key] = { sessionId: msg.session_id, cwd, updatedAt: Date.now() };
        saveSessions();
      }
      describe(msg, status);
      if (msg.type === "result") {
        ok = msg.subtype === "success" && !msg.is_error;
        finalText =
          msg.subtype === "success"
            ? msg.result
            : `Run ended: \`${msg.subtype}\``;
      }
    }
  } catch (err: any) {
    finalText = abort.signal.aborted ? "_Stopped._" : `Error: ${err?.message ?? err}`;
  } finally {
    running.delete(key);
    if (sessions[key]) {
      sessions[key].updatedAt = Date.now();
      saveSessions();
    }
  }

  await status.flush();
  const chunks = chunkMarkdown(finalText || "_(no output)_");
  await slack.update(e.channel, statusTs, chunks[0]);
  for (const c of chunks.slice(1)) await slack.post(e.channel, e.threadTs, c);

  await slack.react(e.channel, e.ts, "eyes", false);
  await slack.react(e.channel, e.ts, ok ? "white_check_mark" : "x");

  if (e.taskId) {
    await relay.send({ type: "task_result", taskId: e.taskId, ok, text: finalText }).catch((err) => console.error("task_result failed", err));
  }
}

/** Turn SDK messages into short progress lines in the placeholder message. */
function describe(msg: SDKMessage, status: StatusLine) {
  if (msg.type !== "assistant") return;
  for (const block of msg.message.content) {
    if (block.type !== "tool_use") continue;
    const input = block.input as Record<string, any>;
    const detail =
      input.command ?? input.file_path ?? input.pattern ?? input.url ?? input.description ?? "";
    const short = String(detail).split("\n")[0].slice(0, 80);
    status.note(`🔧 \`${block.name}\`${short ? ` ${short.replaceAll("`", "'")}` : ""}`);
  }
}

/** Throttled "Working…" message showing the last few tool calls. */
class StatusLine {
  private lines: string[] = [];
  private timer: NodeJS.Timeout | null = null;
  private pending: Promise<void> = Promise.resolve();

  constructor(private channel: string, private ts: string) {}

  note(line: string) {
    this.lines.push(line);
    if (!this.timer) this.timer = setTimeout(() => this.push(), 1500);
  }

  private push() {
    this.timer = null;
    const body = ["_Working…_", ...this.lines.slice(-6)].join("\n");
    this.pending = this.pending.then(() => slack.update(this.channel, this.ts, body).catch(() => {}));
  }

  async flush() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    await this.pending;
  }
}

// ---------- relay connection ----------

function onEvent(e: RelayEvent) {
  if (seen.has(e.id)) return;
  seen.add(e.id);
  if (e.kind === "action") {
    approvals.onAction(e).catch((err) => console.error("action failed", err));
    return;
  }
  console.log(`message ${e.id} in ${e.channel}`);
  handle(e).catch((err) => console.error("handle failed", err));
}

relay.start();
const hello = await relay.waitForHello();
console.log(
  `Connected as <@${hello.userId}> in ${hello.teamName ?? hello.teamId}; default cwd ${config.defaultCwd}; mode ${config.permissionMode}`,
);
