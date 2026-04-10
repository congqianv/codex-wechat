import type { Agent, ChatResponse } from "weixin-agent-sdk";

import { BridgeService } from "../bridge-service.js";
import { SessionStore } from "../session-store.js";
import type { ServerOptions } from "../types.js";

export async function createWeixinAgent(options: ServerOptions): Promise<Agent> {
  const sessionStore = new SessionStore(options.dataDir, options.seedSessions);
  await sessionStore.load();

  const bridge = new BridgeService({
    codex: options.codex,
    sessionStore,
    defaultCwd: options.defaultCwd,
    defaultModel: options.defaultModel,
    workspaces: options.workspaces,
  });

  return {
    chat: async (request): Promise<ChatResponse> => {
      const result = await bridge.handleWebhook({
        conversationId: request.conversationId,
        userId: request.conversationId,
        text: request.text,
      });
      return { text: result.replies.join("\n\n") };
    },
    clearSession: (conversationId: string) => {
      void sessionStore.delete(conversationId);
    },
  };
}
