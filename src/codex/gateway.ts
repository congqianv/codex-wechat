import { StdioJsonRpcClient } from "./json-rpc.js";
import type { CodexGateway } from "../types.js";

type ActiveTurn = {
  threadId: string;
  turnId?: string;
  assistantChunks: string[];
  resolve: () => void;
  reject: (error: Error) => void;
  done: Promise<void>;
};

export type CodexGatewayOptions = {
  command?: string;
  args?: string[];
  timeoutMs?: number;
  approvalPolicy?: "never" | "on-request" | "on-failure" | "untrusted";
  sandbox?: "read-only" | "workspace-write" | "danger-full-access";
};

export class CodexAppServerGateway implements CodexGateway {
  private readonly client: StdioJsonRpcClient;
  private readonly activeTurns = new Map<string, ActiveTurn>();
  private initialized = false;

  constructor(private readonly options: CodexGatewayOptions = {}) {
    this.client = new StdioJsonRpcClient(
      options.command ?? "codex",
      options.args ?? [],
      options.timeoutMs ?? 120_000,
    );
    this.client.setNotificationHandler(async (method, params) => {
      this.handleNotification(method, params);
    });
    this.client.setRequestHandler(async (method) => {
      if (method.toLowerCase().includes("approval")) {
        return { approved: false };
      }
      if (method.toLowerCase().includes("userinput")) {
        return { answers: [] };
      }
      return {};
    });
  }

  async startThread(params: { cwd: string; model?: string }): Promise<{ threadId: string }> {
    await this.ensureReady();
    const result = (await this.client.request("thread/start", {
      cwd: params.cwd,
      model: params.model ?? null,
      approvalPolicy: this.options.approvalPolicy ?? "never",
      sandbox: this.options.sandbox ?? "read-only",
    })) as Record<string, unknown>;
    const threadId = extractThreadId(result);
    if (!threadId) {
      throw new Error("thread/start did not return a thread id");
    }
    return { threadId };
  }

  async sendMessage(params: {
    threadId: string;
    text: string;
    cwd?: string;
  }): Promise<{ text: string }> {
    await this.ensureReady();
    const activeTurn = createActiveTurn(params.threadId);
    this.activeTurns.set(params.threadId, activeTurn);
    try {
      const started = (await this.client.request("turn/start", {
        threadId: params.threadId,
        cwd: params.cwd ?? null,
        input: [{ type: "text", text: params.text }],
      })) as Record<string, unknown>;
      activeTurn.turnId = extractTurnId(started);
      await activeTurn.done;
      const text = activeTurn.assistantChunks.join("").trim();
      if (!text) {
        throw new Error("No assistant output was returned");
      }
      return { text };
    } finally {
      this.activeTurns.delete(params.threadId);
    }
  }

  async interruptTurn(params: { threadId: string }): Promise<void> {
    await this.ensureReady();
    const activeTurn = this.activeTurns.get(params.threadId);
    if (!activeTurn?.turnId) {
      return;
    }
    await this.client.request("turn/interrupt", {
      threadId: params.threadId,
      turnId: activeTurn.turnId,
    });
  }

  private async ensureReady(): Promise<void> {
    if (this.initialized) {
      return;
    }
    await this.client.connect();
    await this.client.request("initialize", {
      protocolVersion: "1.0",
      clientInfo: { name: "wechat-codex-bridge", version: "0.1.0" },
      capabilities: { experimentalApi: true },
    });
    await this.client.notify("initialized", {});
    this.initialized = true;
  }

  private handleNotification(method: string, params: unknown): void {
    const record = asRecord(params);
    if (!record) {
      return;
    }
    const threadId = typeof record.threadId === "string" ? record.threadId : undefined;
    if (!threadId) {
      return;
    }
    const activeTurn = this.activeTurns.get(threadId);
    if (!activeTurn) {
      return;
    }

    if (method === "turn/started") {
      activeTurn.turnId = extractTurnId(record);
      return;
    }

    if (method === "item/agentMessage/delta") {
      if (typeof record.delta === "string" && record.delta.trim()) {
        activeTurn.assistantChunks.push(record.delta);
      }
      return;
    }

    if (method === "item/completed") {
      const completedText = extractAgentMessageText(record.item);
      if (completedText) {
        activeTurn.assistantChunks = [completedText];
      }
      return;
    }

    if (method === "turn/completed") {
      activeTurn.resolve();
      return;
    }

    if (method === "thread/status/changed" && extractStatusType(record.status) === "idle") {
      activeTurn.resolve();
      return;
    }

    if (method === "error" || method === "thread/error") {
      activeTurn.reject(new Error(extractErrorMessage(record) ?? "codex turn failed"));
    }
  }
}

function createActiveTurn(threadId: string): ActiveTurn {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const done = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return {
    threadId,
    assistantChunks: [],
    resolve,
    reject,
    done,
  };
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }
  return value as Record<string, unknown>;
}

function extractThreadId(value: unknown): string | undefined {
  const record = asRecord(value);
  if (!record) {
    return undefined;
  }
  if (typeof record.threadId === "string") {
    return record.threadId;
  }
  const thread = asRecord(record.thread);
  if (typeof thread?.id === "string") {
    return thread.id;
  }
  return undefined;
}

function extractTurnId(value: unknown): string | undefined {
  const record = asRecord(value);
  if (!record) {
    return undefined;
  }
  if (typeof record.turnId === "string") {
    return record.turnId;
  }
  const turn = asRecord(record.turn);
  if (typeof turn?.id === "string") {
    return turn.id;
  }
  return undefined;
}

function extractErrorMessage(value: unknown): string | undefined {
  const record = asRecord(value);
  if (!record) {
    return undefined;
  }
  if (typeof record.message === "string") {
    return record.message;
  }
  const error = asRecord(record.error);
  if (typeof error?.message === "string") {
    return error.message;
  }
  return undefined;
}

function extractStatusType(value: unknown): string | undefined {
  const record = asRecord(value);
  return typeof record?.type === "string" ? record.type : undefined;
}

function extractLatestAssistantText(value: unknown): string {
  const matches: string[] = [];
  walkForAssistantText(value, false, matches);
  return matches.at(-1) ?? "";
}

function extractAgentMessageText(value: unknown): string {
  const record = asRecord(value);
  if (record?.type === "agentMessage" && typeof record.text === "string" && record.text.trim()) {
    return record.text.trim();
  }
  return extractLatestAssistantText(value);
}

function walkForAssistantText(value: unknown, inAssistantNode: boolean, matches: string[]): void {
  if (typeof value === "string") {
    if (inAssistantNode && value.trim()) {
      matches.push(value.trim());
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      walkForAssistantText(item, inAssistantNode, matches);
    }
    return;
  }
  const record = asRecord(value);
  if (!record) {
    return;
  }

  const role = typeof record.role === "string" ? record.role : undefined;
  const itemType = typeof record.type === "string" ? record.type : undefined;
  const assistantContext =
    inAssistantNode || role === "assistant" || itemType === "agentMessage";

  for (const [key, child] of Object.entries(record)) {
    if (
      assistantContext &&
      (key === "text" || key === "delta" || key === "content" || key === "message") &&
      typeof child === "string" &&
      child.trim()
    ) {
      matches.push(child.trim());
      continue;
    }
    walkForAssistantText(child, assistantContext, matches);
  }
}
