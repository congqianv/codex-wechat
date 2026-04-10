import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import readline from "node:readline";

type JsonRpcId = string | number;
type JsonRpcEnvelope = {
  jsonrpc?: string;
  id?: JsonRpcId | null;
  method?: string;
  params?: unknown;
  result?: unknown;
  error?: {
    code?: number;
    message?: string;
    data?: unknown;
  };
};

type PendingRequest = {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
};

export type JsonRpcNotificationHandler = (method: string, params: unknown) => Promise<void> | void;
export type JsonRpcRequestHandler = (method: string, params: unknown) => Promise<unknown>;

export class StdioJsonRpcClient {
  private process: ChildProcessWithoutNullStreams | null = null;
  private readonly pending = new Map<JsonRpcId, PendingRequest>();
  private counter = 0;
  private notificationHandler: JsonRpcNotificationHandler = () => undefined;
  private requestHandler: JsonRpcRequestHandler = async () => ({});

  constructor(
    private readonly command: string,
    private readonly args: string[],
    private readonly timeoutMs: number,
  ) {}

  setNotificationHandler(handler: JsonRpcNotificationHandler): void {
    this.notificationHandler = handler;
  }

  setRequestHandler(handler: JsonRpcRequestHandler): void {
    this.requestHandler = handler;
  }

  async connect(): Promise<void> {
    if (this.process) {
      return;
    }
    const child = spawn(this.command, ["app-server", ...this.args], {
      stdio: ["pipe", "pipe", "pipe"],
      env: process.env,
    });
    this.process = child;
    const lineReader = readline.createInterface({ input: child.stdout });
    lineReader.on("line", (line) => {
      void this.handleLine(line);
    });
    child.stderr.on("data", () => undefined);
    child.on("close", () => {
      this.flushPending(new Error("codex app-server closed"));
      this.process = null;
    });
  }

  async close(): Promise<void> {
    this.flushPending(new Error("codex app-server closed"));
    this.process?.kill();
    this.process = null;
  }

  async notify(method: string, params: unknown = {}): Promise<void> {
    this.write({ jsonrpc: "2.0", method, params });
  }

  async request(method: string, params: unknown = {}, timeoutMs = this.timeoutMs): Promise<unknown> {
    const id = `rpc-${++this.counter}`;
    const result = new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`codex app-server timeout: ${method}`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
    });
    this.write({ jsonrpc: "2.0", id, method, params });
    return await result;
  }

  private write(payload: JsonRpcEnvelope): void {
    if (!this.process?.stdin) {
      throw new Error("codex app-server not connected");
    }
    this.process.stdin.write(`${JSON.stringify(payload)}\n`);
  }

  private async handleLine(line: string): Promise<void> {
    let payload: JsonRpcEnvelope;
    try {
      payload = JSON.parse(line) as JsonRpcEnvelope;
    } catch {
      return;
    }

    if (payload.id != null && "result" in payload) {
      const pending = this.pending.get(payload.id);
      if (!pending) {
        return;
      }
      clearTimeout(pending.timer);
      this.pending.delete(payload.id);
      pending.resolve(payload.result);
      return;
    }

    if (payload.id != null && payload.error) {
      const pending = this.pending.get(payload.id);
      if (!pending) {
        return;
      }
      clearTimeout(pending.timer);
      this.pending.delete(payload.id);
      pending.reject(new Error(payload.error.message ?? "codex app-server error"));
      return;
    }

    if (payload.method && payload.id != null) {
      const result = await this.requestHandler(payload.method, payload.params);
      this.write({ jsonrpc: "2.0", id: payload.id, result });
      return;
    }

    if (payload.method) {
      await this.notificationHandler(payload.method, payload.params);
    }
  }

  private flushPending(error: Error): void {
    for (const [id, pending] of this.pending) {
      clearTimeout(pending.timer);
      pending.reject(error);
      this.pending.delete(id);
    }
  }
}
