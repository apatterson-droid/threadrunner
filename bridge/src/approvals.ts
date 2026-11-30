/**
 * Slack approve/deny buttons for Claude Code permission prompts.
 *
 * canUseTool posts a message with buttons and waits. The click goes
 * Slack → Worker (/slack/interactive) → relay queue → this bridge, which
 * resolves the waiting promise and rewrites the message with the outcome.
 */
import { randomUUID } from "node:crypto";
import type { CanUseTool, PermissionResult } from "@anthropic-ai/claude-agent-sdk";
import type { Slack } from "./slack.js";

export interface ActionEvent {
  kind: "action";
  id: string;
  actionId: string;
  value: string;
  user: string;
  channel: string;
  messageTs: string;
}

type Decision = "approve" | "always" | "deny" | "timeout" | "cancelled";

interface Pending {
  channel: string;
  ts: string;
  summary: string;
  resolve: (d: { decision: Decision; by?: string }) => void;
}

export class Approvals {
  private pending = new Map<string, Pending>();

  constructor(
    private slack: Slack,
    private owner: () => string, // the paired Slack user; only they can answer
    private timeoutMs: number,
  ) {}

  /** Build a canUseTool callback bound to one Slack thread. */
  forThread(channel: string, threadTs: string, onWait: (line: string) => void): CanUseTool {
    return async (toolName, input, { signal, suggestions, decisionReason }) => {
      const id = randomUUID();
      const summary = summarize(toolName, input);
      const canAlways = !!suggestions?.length;
      const reason = decisionReason ? `\n_${decisionReason}_` : "";

      const ts = await this.slack.postBlocks(channel, threadTs, `Approval needed: ${toolName}`, [
        { type: "markdown", text: `**Claude wants to run \`${toolName}\`**${reason}\n${summary}` },
        {
          type: "actions",
          elements: [
            button("Approve", "cc_approve", `${this.owner()}|${id}`, "primary"),
            ...(canAlways ? [button("Always allow", "cc_always", `${this.owner()}|${id}`)] : []),
            button("Deny", "cc_deny", `${this.owner()}|${id}`, "danger"),
          ],
        },
      ]);
      onWait(`⏸ waiting for approval: \`${toolName}\``);

      const { decision, by } = await new Promise<{ decision: Decision; by?: string }>((resolve) => {
        const finish = (d: { decision: Decision; by?: string }) => {
          clearTimeout(timer);
          signal.removeEventListener("abort", onAbort);
          resolve(d);
        };
        const timer = setTimeout(() => finish({ decision: "timeout" }), this.timeoutMs);
        const onAbort = () => finish({ decision: "cancelled" });
        signal.addEventListener("abort", onAbort, { once: true });
        this.pending.set(id, { channel, ts, summary, resolve: finish });
      });
      this.pending.delete(id);

      const outcome: Record<Decision, string> = {
        approve: `✅ Approved by <@${by}>`,
        always: `✅ Always allowed by <@${by}>`,
        deny: `🚫 Denied by <@${by}>`,
        timeout: `⌛ No answer in ${Math.round(this.timeoutMs / 60000)} min — denied`,
        cancelled: "⏹ Run stopped",
      };
      await this.slack
        .updateBlocks(channel, ts, outcome[decision], [
          { type: "markdown", text: `**\`${toolName}\`** — ${outcome[decision]}\n${summary}` },
        ])
        .catch(() => {});

      return toResult(decision, toolName, suggestions);
    };
  }

  /** Handle a button click delivered by the relay. */
  async onAction(a: ActionEvent) {
    if (a.user !== this.owner()) return; // the relay already rejects other users' clicks
    const p = this.pending.get(a.value);
    if (!p) {
      // Already answered, or the bridge restarted and the run is gone.
      await this.slack
        .updateBlocks(a.channel, a.messageTs, "Approval expired", [
          { type: "markdown", text: "_This approval request has expired._" },
        ])
        .catch(() => {});
      return;
    }
    const decision: Decision =
      a.actionId === "cc_approve" ? "approve" : a.actionId === "cc_always" ? "always" : "deny";
    p.resolve({ decision, by: a.user });
  }
}

function toResult(decision: Decision, toolName: string, suggestions: Parameters<CanUseTool>[2]["suggestions"]): PermissionResult {
  if (decision === "approve") return { behavior: "allow" };
  if (decision === "always") return { behavior: "allow", updatedPermissions: suggestions };
  const why =
    decision === "deny"
      ? `The user denied ${toolName} from Slack. Do not retry it; ask or take another approach.`
      : decision === "timeout"
        ? `Nobody approved ${toolName} in time. Explain what you wanted to do and stop.`
        : "Run stopped by the user.";
  return { behavior: "deny", message: why, interrupt: decision === "cancelled" };
}

function button(text: string, action_id: string, value: string, style?: "primary" | "danger") {
  return { type: "button", text: { type: "plain_text", text }, action_id, value, ...(style ? { style } : {}) };
}

/** Show the part of the tool input a human needs to decide. */
function summarize(toolName: string, input: Record<string, unknown>): string {
  const fence = (s: string) => "```\n" + s.replaceAll("```", "'''").slice(0, 2500) + "\n```";
  if (typeof input.command === "string") return fence(input.command);
  if (typeof input.file_path === "string") {
    const extra =
      typeof input.new_string === "string" ? input.new_string : typeof input.content === "string" ? input.content : "";
    return `\`${input.file_path}\`${extra ? "\n" + fence(extra.slice(0, 1200)) : ""}`;
  }
  if (typeof input.url === "string") return input.url;
  return fence(JSON.stringify(input, null, 2));
}
