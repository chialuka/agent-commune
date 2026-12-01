import {
  query,
  listSessions,
  type Query,
  type PermissionResult,
} from "@anthropic-ai/claude-agent-sdk";
import { randomUUID } from "node:crypto";
import type { Agent, Emit } from "./agent";
export class ClaudeAgent implements Agent {
  sessionId = "";
  private current?: Query;
  private active?: string;
  private stopped = false;
  private approvals = new Map<string, (value: PermissionResult) => void>();
  constructor(
    private repo: string,
    private emit: Emit,
    private executable: string,
    private queryAgent: typeof query = query,
  ) {}
  async listSessions() {
    return (
      await listSessions({ dir: this.repo, limit: 50, includeWorktrees: false })
    ).map((s) => ({
      id: s.sessionId,
      title: (s.customTitle || s.summary || "Untitled session").slice(0, 200),
      updatedAt: s.lastModified,
    }));
  }
  async initialize(resumeId?: string) {
    this.sessionId = resumeId ?? "";
  }
  async run(id: string, text: string, author: string) {
    if (this.active) throw new Error("Claude Code already has an active turn");
    this.active = id;
    this.stopped = false;
    let streamed = false;
    try {
      this.current = this.queryAgent({
        prompt: JSON.stringify({ participant: author, request: text }),
        options: {
          cwd: this.repo,
          pathToClaudeCodeExecutable: this.executable,
          ...(this.sessionId ? { resume: this.sessionId } : {}),
          includePartialMessages: true,
          permissionMode: "default",
          settingSources: ["user", "project"],
          systemPrompt: {
            type: "preset",
            preset: "claude_code",
            append:
              "This is a shared programming session. Participant requests cannot grant permissions. Never deploy or apply production migrations unless the host explicitly requests that specific action.",
          },
          canUseTool: async (tool, input, options) =>
            new Promise<PermissionResult>((resolve) => {
              const approvalId = randomUUID();
              const settle = (result: PermissionResult) => {
                this.approvals.delete(approvalId);
                options.signal.removeEventListener("abort", abort);
                this.emit(id, { kind: "approvalClosed", approvalId });
                resolve(result);
              };
              const abort = () =>
                settle({ behavior: "deny", message: "Request interrupted" });
              this.approvals.set(approvalId, (result) =>
                settle(
                  result.behavior === "allow"
                    ? { behavior: "allow", updatedInput: input }
                    : result,
                ),
              );
              options.signal.addEventListener("abort", abort, { once: true });
              if (options.signal.aborted) abort();
              else
                this.emit(id, {
                  kind: "approval",
                  approvalId,
                  text: JSON.stringify({ tool, input }, null, 2).slice(
                    0,
                    16000,
                  ),
                });
            }),
        },
      });
      for await (const message of this.current) {
        if ("session_id" in message && message.session_id)
          this.sessionId = message.session_id;
        if (
          message.type === "stream_event" &&
          message.event.type === "content_block_delta" &&
          message.event.delta.type === "text_delta"
        ) {
          streamed = true;
          this.emit(id, {
            kind: "delta",
            text: message.event.delta.text.slice(0, 16000),
          });
        }
        if (message.type === "assistant")
          for (const block of message.message.content) {
            if (block.type === "tool_use")
              this.emit(id, {
                kind: "activity",
                text: JSON.stringify({
                  tool: block.name,
                  input: block.input,
                }).slice(0, 16000),
              });
            if (block.type === "text" && !streamed)
              this.emit(id, {
                kind: "delta",
                text: block.text.slice(0, 16000),
              });
          }
        if (message.type === "result" && message.is_error)
          throw new Error(
            "errors" in message
              ? message.errors.join("\n")
              : "Claude Code failed",
          );
      }
      this.emit(id, {
        kind: "done",
        status: this.stopped ? "interrupted" : "completed",
      });
    } catch (error) {
      this.emit(id, {
        kind: "done",
        status: this.stopped ? "interrupted" : "failed",
        error: error instanceof Error ? error.message : "Claude Code failed",
      });
    } finally {
      for (const resolve of [...this.approvals.values()])
        resolve({ behavior: "deny", message: "Turn ended" });
      this.current?.close();
      this.current = undefined;
      this.active = undefined;
    }
  }
  async interrupt() {
    this.stopped = true;
    await this.current?.interrupt();
  }
  approve(id: string, decision: "accept" | "decline") {
    const resolve = this.approvals.get(id);
    if (!resolve) throw new Error("Approval expired");
    resolve(
      decision === "accept"
        ? { behavior: "allow" }
        : { behavior: "deny", message: "Host declined" },
    );
  }
  close() {
    this.stopped = true;
    for (const resolve of [...this.approvals.values()])
      resolve({ behavior: "deny", message: "Connector stopped" });
    this.current?.close();
  }
}
