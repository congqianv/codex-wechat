import type { CodexGateway } from "../../src/types.js";

export class FakeCodexGateway implements CodexGateway {
  public startedThreads: Array<{ cwd: string; model?: string }> = [];
  public sentMessages: Array<{ threadId: string; text: string; cwd?: string }> = [];
  public interrupted: string[] = [];

  async startThread(params: { cwd: string; model?: string }): Promise<{ threadId: string }> {
    this.startedThreads.push(params);
    return { threadId: `thread-${this.startedThreads.length}` };
  }

  async sendMessage(params: {
    threadId: string;
    text: string;
    cwd?: string;
  }): Promise<{ text: string }> {
    this.sentMessages.push(params);
    return { text: `assistant:${params.text}` };
  }

  async interruptTurn(params: { threadId: string }): Promise<void> {
    this.interrupted.push(params.threadId);
  }
}
