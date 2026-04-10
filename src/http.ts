import Fastify from "fastify";

import { BridgeService } from "./bridge-service.js";
import { SessionStore } from "./session-store.js";
import type { ServerOptions, WechatWebhookPayload } from "./types.js";

export async function buildServer(options: ServerOptions) {
  const app = Fastify({ logger: false });
  const sessionStore = new SessionStore(options.dataDir, options.seedSessions);
  await sessionStore.load();

  const bridge = new BridgeService({
    codex: options.codex,
    sessionStore,
    defaultCwd: options.defaultCwd,
    defaultModel: options.defaultModel,
    workspaces: options.workspaces,
  });

  app.get("/healthz", async () => ({ ok: true }));

  app.post<{ Body: WechatWebhookPayload }>("/wechat/webhook", async (request) => {
    return await bridge.handleWebhook(request.body);
  });

  return app;
}
