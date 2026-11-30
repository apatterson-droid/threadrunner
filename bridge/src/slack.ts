/** The Slack calls the bridge makes — all proxied through the relay, which holds the bot token. */
type Call = <T = any>(method: string, args: Record<string, unknown>) => Promise<T>;

export class Slack {
  constructor(private call: Call) {}

  /** Posts markdown using Slack's `markdown` block, with plain text as the notification fallback. */
  async post(channel: string, threadTs: string, markdown: string): Promise<string> {
    const r = await this.call("chat.postMessage", {
      channel,
      thread_ts: threadTs,
      text: fallback(markdown),
      blocks: [{ type: "markdown", text: markdown }],
      unfurl_links: false,
    });
    return r.ts;
  }

  async update(channel: string, ts: string, markdown: string) {
    await this.call("chat.update", {
      channel,
      ts,
      text: fallback(markdown),
      blocks: [{ type: "markdown", text: markdown }],
    });
  }

  async postBlocks(channel: string, threadTs: string, text: string, blocks: unknown[]): Promise<string> {
    const r = await this.call("chat.postMessage", { channel, thread_ts: threadTs, text, blocks });
    return r.ts;
  }

  async updateBlocks(channel: string, ts: string, text: string, blocks: unknown[]) {
    await this.call("chat.update", { channel, ts, text, blocks });
  }

  async ephemeral(channel: string, user: string, threadTs: string, text: string) {
    await this.call("chat.postEphemeral", { channel, user, thread_ts: threadTs, text });
  }

  async react(channel: string, ts: string, name: string, add = true) {
    try {
      await this.call(add ? "reactions.add" : "reactions.remove", { channel, timestamp: ts, name });
    } catch {
      /* already_reacted / no_reaction are fine */
    }
  }

  async threadMessages(channel: string, threadTs: string, limit = 30) {
    const r = await this.call<{ messages: { user?: string; bot_id?: string; text: string; ts: string }[] }>(
      "conversations.replies",
      { channel, ts: threadTs, limit },
    );
    return r.messages;
  }
}

function fallback(md: string) {
  return md.length > 300 ? md.slice(0, 297) + "…" : md;
}

/** Slack caps a markdown block at 12k chars; split on paragraph/line boundaries. */
export function chunkMarkdown(text: string, max = 11_000): string[] {
  if (text.length <= max) return [text];
  const out: string[] = [];
  let rest = text;
  while (rest.length > max) {
    let cut = rest.lastIndexOf("\n\n", max);
    if (cut < max / 2) cut = rest.lastIndexOf("\n", max);
    if (cut < max / 2) cut = max;
    let head = rest.slice(0, cut);
    rest = rest.slice(cut).replace(/^\n+/, "");
    // Don't leave a code fence open across a split.
    if ((head.match(/```/g) ?? []).length % 2 === 1) {
      head += "\n```";
      rest = "```\n" + rest;
    }
    out.push(head);
  }
  if (rest) out.push(rest);
  return out;
}
