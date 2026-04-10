import type {
  CodexGateway,
  WebhookReply,
  WechatWebhookPayload,
  WorkspaceEntry,
} from "./types.js";
import { SessionStore } from "./session-store.js";

type BridgeServiceOptions = {
  codex: CodexGateway;
  sessionStore: SessionStore;
  defaultCwd: string;
  defaultModel?: string;
  workspaces?: WorkspaceEntry[];
};

export class BridgeService {
  constructor(private readonly options: BridgeServiceOptions) {}

  async handleWebhook(payload: WechatWebhookPayload): Promise<WebhookReply> {
    const text = payload.text.trim();
    if (!text) {
      return { replies: ["空消息已忽略"] };
    }

    if (text.startsWith("/")) {
      return await this.handleCommand(payload, text);
    }

    const workspaceIntent = this.matchWorkspaceIntent(text);
    if (workspaceIntent) {
      return await this.handleCwd(payload, workspaceIntent);
    }

    const session = this.options.sessionStore.get(payload.conversationId);
    if (!session?.threadId) {
      return { replies: ["当前会话未绑定线程，请先发送 /new 或 /bind <threadId>"] };
    }

    let result: { text: string };
    try {
      result = await this.options.codex.sendMessage({
        threadId: session.threadId,
        text,
        cwd: session.cwd,
      });
    } catch (error) {
      if (this.isMissingThreadError(error)) {
        await this.options.sessionStore.upsert({
          ...session,
          threadId: "",
          workspaceThreads: {
            ...(session.workspaceThreads ?? {}),
            [session.cwd]: "",
          },
          updatedAt: new Date().toISOString(),
        });
        return {
          replies: [
            "当前绑定的 Codex 线程已失效，已保留工作目录。\n请发送 /new 创建新线程，或 /bind <threadId> 重新绑定。",
          ],
        };
      }
      throw error;
    }

    await this.options.sessionStore.upsert({
      ...session,
      updatedAt: new Date().toISOString(),
    });

    return { replies: [result.text] };
  }

  private async handleCommand(
    payload: WechatWebhookPayload,
    text: string,
  ): Promise<WebhookReply> {
    const [command, ...rest] = text.split(/\s+/);
    switch (command) {
      case "/new":
        return await this.handleNew(payload);
      case "/bind":
        return await this.handleBind(payload, rest[0]);
      case "/status":
        return this.handleStatus(payload);
      case "/list":
        return this.handleList();
      case "/cwd":
        return await this.handleCwd(payload, rest.join(" "));
      case "/stop":
        return await this.handleStop(payload);
      default:
        return { replies: [`不支持的命令: ${command}`] };
    }
  }

  private async handleNew(payload: WechatWebhookPayload): Promise<WebhookReply> {
    const currentCwd = this.getConversationCwd(payload);
    const created = await this.options.codex.startThread({
      cwd: currentCwd,
      model: this.options.defaultModel,
    });
    const existing = this.options.sessionStore.get(payload.conversationId);
    await this.options.sessionStore.upsert({
      conversationId: payload.conversationId,
      userId: payload.userId,
      threadId: created.threadId,
      cwd: currentCwd,
      updatedAt: new Date().toISOString(),
      workspaceThreads: {
        ...(existing?.workspaceThreads ?? {}),
        [currentCwd]: created.threadId,
      },
    });
    return { replies: [`已创建并绑定新线程: ${created.threadId}`] };
  }

  private async handleBind(
    payload: WechatWebhookPayload,
    threadId?: string,
  ): Promise<WebhookReply> {
    if (!threadId) {
      return { replies: ["用法: /bind <threadId>"] };
    }
    const currentCwd = this.getConversationCwd(payload);
    const existing = this.options.sessionStore.get(payload.conversationId);
    await this.options.sessionStore.upsert({
      conversationId: payload.conversationId,
      userId: payload.userId,
      threadId,
      cwd: currentCwd,
      updatedAt: new Date().toISOString(),
      workspaceThreads: {
        ...(existing?.workspaceThreads ?? {}),
        [currentCwd]: threadId,
      },
    });
    return { replies: [`已绑定线程: ${threadId}`] };
  }

  private handleStatus(payload: WechatWebhookPayload): WebhookReply {
    const session = this.options.sessionStore.get(payload.conversationId);
    if (!session?.threadId) {
      return { replies: ["当前会话未绑定线程"] };
    }
    return {
      replies: [`当前线程: ${session.threadId}\n工作区: ${session.cwd}`],
    };
  }

  private handleList(): WebhookReply {
    const workspaces = this.getWorkspaces();
    return {
      replies: [
        `可用工作目录:\n${workspaces.map((workspace) => `- ${workspace.name}: ${workspace.path}`).join("\n")}`,
      ],
    };
  }

  private async handleCwd(
    payload: WechatWebhookPayload,
    rawTarget: string,
  ): Promise<WebhookReply> {
    const target = rawTarget.trim();
    if (!target) {
      return { replies: ["用法: /cwd <name|path>"] };
    }

    const workspace = this.resolveWorkspace(target);
    if (!workspace) {
      return { replies: [`未找到工作目录: ${target}`] };
    }

    const existing = this.options.sessionStore.get(payload.conversationId);
    const workspaceThreads = { ...(existing?.workspaceThreads ?? {}) };
    const historicalThreadId = workspaceThreads[workspace.path];

    if (historicalThreadId) {
      await this.options.sessionStore.upsert({
        conversationId: payload.conversationId,
        userId: payload.userId,
        threadId: historicalThreadId,
        cwd: workspace.path,
        updatedAt: new Date().toISOString(),
        workspaceThreads,
      });
      return {
        replies: [`已切换工作目录: ${workspace.name}\n路径: ${workspace.path}\n已恢复历史线程: ${historicalThreadId}`],
      };
    }

    const created = await this.options.codex.startThread({
      cwd: workspace.path,
      model: this.options.defaultModel,
    });
    workspaceThreads[workspace.path] = created.threadId;
    await this.options.sessionStore.upsert({
      conversationId: payload.conversationId,
      userId: payload.userId,
      threadId: created.threadId,
      cwd: workspace.path,
      updatedAt: new Date().toISOString(),
      workspaceThreads,
    });

    return {
      replies: [`已切换工作目录: ${workspace.name}\n路径: ${workspace.path}\n已自动创建并绑定线程: ${created.threadId}`],
    };
  }

  private async handleStop(payload: WechatWebhookPayload): Promise<WebhookReply> {
    const session = this.options.sessionStore.get(payload.conversationId);
    if (!session?.threadId) {
      return { replies: ["当前会话未绑定线程"] };
    }
    await this.options.codex.interruptTurn({ threadId: session.threadId });
    return { replies: ["已发送停止请求"] };
  }

  private getConversationCwd(payload: WechatWebhookPayload): string {
    return this.options.sessionStore.get(payload.conversationId)?.cwd ?? this.options.defaultCwd;
  }

  private getWorkspaces(): WorkspaceEntry[] {
    return this.options.workspaces?.length
      ? this.options.workspaces
      : [{ name: "default", path: this.options.defaultCwd }];
  }

  private resolveWorkspace(target: string): WorkspaceEntry | undefined {
    const normalizedTarget = target.trim().toLowerCase();
    return this.getWorkspaces().find(
      (workspace) =>
        workspace.name.toLowerCase() === normalizedTarget || workspace.path === target,
    );
  }

  private matchWorkspaceIntent(text: string): string | undefined {
    const lowered = text.trim().toLowerCase();
    for (const workspace of this.getWorkspaces()) {
      const name = workspace.name.toLowerCase();
      if (
        lowered.includes(`切换到${name}`) ||
        lowered.includes(`切到${name}`) ||
        lowered.includes(`进入${name}`) ||
        lowered.includes(`切换到 ${name}`) ||
        lowered.includes(`切到 ${name}`) ||
        lowered.includes(`进入 ${name}`) ||
        lowered.includes(`${name}目录`) ||
        lowered === name
      ) {
        return workspace.name;
      }
    }
    return undefined;
  }

  private isMissingThreadError(error: unknown): boolean {
    const message = error instanceof Error ? error.message : String(error);
    return /thread not found/i.test(message);
  }
}
