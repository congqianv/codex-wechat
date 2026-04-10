import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { createWeixinAgent } from "../src/weixin/agent.js";
import type { CodexGateway, SessionRecord } from "../src/types.js";

class MissingThreadGateway implements CodexGateway {
  async startThread(): Promise<{ threadId: string }> {
    return { threadId: "thread-new" };
  }

  async sendMessage(): Promise<{ text: string }> {
    throw new Error("thread not found");
  }

  async interruptTurn(): Promise<void> {}
}

describe("thread recovery", () => {
  let dataDir: string;

  beforeEach(async () => {
    dataDir = await mkdtemp(path.join(os.tmpdir(), "wechat-codex-thread-recovery-"));
  });

  afterEach(async () => {
    await rm(dataDir, { recursive: true, force: true });
  });

  it("returns a recovery hint when the bound thread no longer exists", async () => {
    const agent = await createWeixinAgent({
      codex: new MissingThreadGateway(),
      dataDir,
      defaultCwd: "/workspace/default",
      seedSessions: [
        {
          conversationId: "wx-user-5",
          userId: "wx-user-5",
          threadId: "thread-missing",
          cwd: "/workspace/default",
          updatedAt: "2026-04-10T00:00:00.000Z",
        } satisfies SessionRecord,
      ],
    });

    const reply = await agent.chat({
      conversationId: "wx-user-5",
      text: "继续处理",
    });

    expect(reply).toEqual({
      text: "当前绑定的 Codex 线程已失效，已保留工作目录。\n请发送 /new 创建新线程，或 /bind <threadId> 重新绑定。",
    });
  });
});
