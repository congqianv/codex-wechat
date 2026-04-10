import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { createWeixinAgent } from "../src/weixin/agent.js";
import type { SessionRecord } from "../src/types.js";
import { FakeCodexGateway } from "./helpers/fake-codex.js";

describe("weixin agent adapter", () => {
  let dataDir: string;

  beforeEach(async () => {
    dataDir = await mkdtemp(path.join(os.tmpdir(), "wechat-codex-agent-"));
  });

  afterEach(async () => {
    await rm(dataDir, { recursive: true, force: true });
  });

  it("handles /new and normal chat through the Agent interface", async () => {
    const codex = new FakeCodexGateway();
    const agent = await createWeixinAgent({
      codex,
      dataDir,
      defaultCwd: "/workspace/demo",
    });

    const created = await agent.chat({
      conversationId: "wx-user-1",
      text: "/new",
    });
    expect(created).toEqual({ text: "已创建并绑定新线程: thread-1" });

    const reply = await agent.chat({
      conversationId: "wx-user-1",
      text: "继续处理",
    });
    expect(reply).toEqual({ text: "assistant:继续处理" });
  });

  it("clears the bound session when clearSession is called", async () => {
    const codex = new FakeCodexGateway();
    const agent = await createWeixinAgent({
      codex,
      dataDir,
      defaultCwd: "/workspace/demo",
      seedSessions: [
        {
          conversationId: "wx-user-2",
          userId: "wx-user-2",
          threadId: "thread-existing",
          cwd: "/workspace/demo",
          updatedAt: "2026-04-10T00:00:00.000Z",
        } satisfies SessionRecord,
      ],
    });

    agent.clearSession?.("wx-user-2");

    const reply = await agent.chat({
      conversationId: "wx-user-2",
      text: "/status",
    });
    expect(reply).toEqual({ text: "当前会话未绑定线程" });
  });
});
