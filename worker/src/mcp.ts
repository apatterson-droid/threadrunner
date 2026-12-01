/**
 * ChatGPT connector: an MCP server at /mcp, behind OAuth (workers-oauth-provider).
 *
 * Linking: ChatGPT sends the user to /authorize, which shows a one-time code.
 * The user DMs "connect <code>" to Threadrunner in Slack; that proves which
 * Slack user they are, and the page completes the OAuth grant with
 * { teamId, userId } as its props.
 *
 * Tasks: each run_task posts the prompt into the user's DM with Threadrunner
 * and queues it for their bridge, which runs Claude Code exactly as for a Slack
 * message (approvals arrive in that DM thread) and reports the final answer back.
 */
import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import type { AuthRequest, OAuthHelpers } from "@cloudflare/workers-oauth-provider";
import { z } from "zod";
import type { Env } from "./index";
import type { Relay, Task } from "./relay";
import { linkPage } from "./pages";

export interface GptProps {
  teamId: string;
  userId: string;
  [key: string]: unknown;
}

const relayFor = (env: Env, p: { teamId: string; userId: string }) => env.RELAY.get(env.RELAY.idFromName(`${p.teamId}:${p.userId}`));
const pairing = (env: Env) => env.PAIRING.get(env.PAIRING.idFromName("global"));
const helpers = (env: Env) => (env as Env & { OAUTH_PROVIDER: OAuthHelpers }).OAUTH_PROVIDER;

// ChatGPT gives up on a tool call after about a minute; stay well under that.
const MAX_WAIT_S = 45;

/** apiHandler for /mcp: only reached with a valid access token, so ctx.props is the grant. */
export const mcpApi = {
  fetch(req: Request, env: Env, ctx: ExecutionContext) {
    const props = (ctx as ExecutionContext & { props: GptProps }).props;
    return createMcpHandler(() => buildServer(env, props), { route: "/mcp", authContext: { props } })(req, env, ctx);
  },
};

function buildServer(env: Env, props: GptProps) {
  const server = new McpServer({ name: "threadrunner", version: "1.0.0" });
  const relay = () => relayFor(env, props);

  server.registerTool(
    "run_task",
    {
      title: "Run a task with Claude Code",
      description:
        "Send a task to Claude Code running on the user's own computer through Threadrunner. " +
        "It works in the user's configured project folder and can read and edit code and run commands there. " +
        "Anything that needs permission is sent to the user as Approve/Deny buttons in their Slack DM with Threadrunner. " +
        "Waits up to wait_seconds for the answer; if the task is still running, call get_task with the returned task_id. " +
        "Pass thread_id from an earlier result to continue the same Claude Code session.",
      inputSchema: z.object({
        prompt: z.string().min(1).max(20_000).describe("What Claude Code should do, in plain language."),
        thread_id: z.string().optional().describe("thread_id from an earlier task, to continue that conversation."),
        wait_seconds: z.number().int().min(0).max(MAX_WAIT_S).optional().describe(`How long to wait for the answer (default ${MAX_WAIT_S}).`),
      }),
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    },
    async ({ prompt, thread_id, wait_seconds }) => {
      const res = await relay().submitTask(prompt, thread_id);
      if (!res.ok) return errorResult(res.error);
      const task = await waitFor(relay, res.task.id, wait_seconds ?? MAX_WAIT_S);
      const note = res.bridgeConnected
        ? undefined
        : "The user's computer isn't connected right now. The task is queued and starts when their Threadrunner bridge comes back online.";
      return taskResult(task ?? res.task, note);
    },
  );

  server.registerTool(
    "get_task",
    {
      title: "Get a task's result",
      description: "Check on a task started with run_task, waiting up to wait_seconds for it to finish.",
      inputSchema: z.object({
        task_id: z.string().describe("task_id returned by run_task."),
        wait_seconds: z.number().int().min(0).max(MAX_WAIT_S).optional().describe(`How long to wait (default ${MAX_WAIT_S}).`),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ task_id, wait_seconds }) => {
      const task = await waitFor(relay, task_id, wait_seconds ?? MAX_WAIT_S);
      return task ? taskResult(task) : errorResult("No task with that id (tasks are kept for 7 days).");
    },
  );

  server.registerTool(
    "status",
    {
      title: "Threadrunner status",
      description: "Whether the user's computer is connected to Threadrunner and how many messages are waiting for it.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => {
      const s = await relay().status();
      const text = !s.paired
        ? "Not paired with a computer. In the bridge folder run `npm run pair`, then DM the code to Threadrunner."
        : s.bridgesConnected
          ? `Connected. ${s.pending} message(s) waiting.`
          : `Paired, but the computer is offline. ${s.pending} message(s) will run when it reconnects.`;
      return { content: [{ type: "text" as const, text }], structuredContent: s };
    },
  );

  return server;
}

async function waitFor(relay: () => DurableObjectStub<Relay>, id: string, seconds: number): Promise<Task | null> {
  const deadline = Date.now() + seconds * 1000;
  for (;;) {
    const task = await relay().getTask(id);
    if (!task || task.status !== "running" || Date.now() >= deadline) return task;
    await new Promise((r) => setTimeout(r, Math.min(2000, deadline - Date.now())));
  }
}

function taskResult(task: Task, note?: string) {
  const structuredContent = { task_id: task.id, thread_id: task.threadTs, status: task.status, result: task.result ?? null };
  const text =
    task.status === "running"
      ? `Still running. Call get_task with task_id ${task.id} to wait for the answer.${note ? `\n\n${note}` : ""}`
      : `${task.status === "failed" ? "The task didn't finish cleanly.\n\n" : ""}${task.result || "(no output)"}\n\n(thread_id ${task.threadTs})`;
  return { content: [{ type: "text" as const, text }], structuredContent, isError: task.status === "failed" };
}

function errorResult(text: string) {
  return { content: [{ type: "text" as const, text }], isError: true };
}

// ---------- /authorize: link ChatGPT to a Slack user ----------

export async function startLink(req: Request, env: Env): Promise<Response> {
  const oauth = helpers(env);
  let authRequest: AuthRequest;
  try {
    authRequest = await oauth.parseAuthRequest(req);
  } catch (err: any) {
    return new Response(`Invalid authorization request: ${err?.message ?? err}`, { status: 400 });
  }
  const client = await oauth.lookupClient(authRequest.clientId);
  if (!client) return new Response("Unknown client", { status: 400 });
  const clientName = (client.clientName || "ChatGPT").slice(0, 60);
  const { deviceCode, userCode, expiresIn } = await pairing(env).start({ authRequest: JSON.stringify(authRequest), clientName });
  return linkPage({ deviceCode, userCode, expiresIn, clientName });
}

export async function pollLink(req: Request, env: Env): Promise<Response> {
  const { deviceCode } = (await req.json().catch(() => ({}))) as { deviceCode?: string };
  if (!deviceCode) return Response.json({ status: "expired" });
  const r = await pairing(env).pollLink(deviceCode);
  if (r.status !== "ok") return Response.json(r);

  if (r.channel) await relayFor(env, r).setDm(r.channel);
  const authRequest = JSON.parse(r.authRequest) as AuthRequest;
  const { redirectTo } = await helpers(env).completeAuthorization({
    request: authRequest,
    userId: grantUser(r.teamId, r.userId),
    metadata: {},
    scope: authRequest.scope,
    props: { teamId: r.teamId, userId: r.userId } satisfies GptProps,
  });
  return Response.json({ status: "ok", redirectTo });
}

/** Grant owner id; the provider forbids ":" in it. */
const grantUser = (teamId: string, userId: string) => `${teamId}-${userId}`;

/** "disconnect chatgpt" in a DM, or uninstall: revoke every ChatGPT grant for this Slack user. */
export async function revokeLinks(env: Env, teamId: string, userId: string): Promise<number> {
  const oauth = helpers(env);
  const owner = grantUser(teamId, userId);
  let n = 0;
  let cursor: string | undefined;
  do {
    const page = await oauth.listUserGrants(owner, { cursor });
    for (const g of page.items) {
      await oauth.revokeGrant(g.id, owner);
      n++;
    }
    cursor = page.cursor;
  } while (cursor);
  return n;
}
