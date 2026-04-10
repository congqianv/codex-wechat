export type SessionRecord = {
  conversationId: string;
  userId: string;
  threadId: string;
  cwd: string;
  updatedAt: string;
  workspaceThreads?: Record<string, string>;
};

export type WorkspaceEntry = {
  name: string;
  path: string;
};

export type WechatWebhookPayload = {
  conversationId: string;
  userId: string;
  text: string;
  isGroup?: boolean;
  mentioned?: boolean;
};

export type WebhookReply = {
  replies: string[];
};

export type CodexGateway = {
  startThread(params: { cwd: string; model?: string }): Promise<{ threadId: string }>;
  sendMessage(params: { threadId: string; text: string; cwd?: string }): Promise<{ text: string }>;
  interruptTurn(params: { threadId: string }): Promise<void>;
};

export type ServerOptions = {
  codex: CodexGateway;
  dataDir: string;
  defaultCwd: string;
  defaultModel?: string;
  workspaces?: WorkspaceEntry[];
  seedSessions?: SessionRecord[];
};
