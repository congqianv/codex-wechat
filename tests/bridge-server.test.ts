import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { buildServer } from "../src/http.js";
import type { SessionRecord } from "../src/types.js";
import { FakeCodexGateway } from "./helpers/fake-codex.js";

describe("wechat bridge server", () => {
  let dataDir: string;

  beforeEach(async () => {
    dataDir = await mkdtemp(path.join(os.tmpdir(), "wechat-codex-bridge-"));
  });

  afterEach(async () => {
    await rm(dataDir, { recursive: true, force: true });
  });

  it("creates and binds a new thread with /new", async () => {
    const codex = new FakeCodexGateway();
    const server = await buildServer({
      codex,
      dataDir,
      defaultCwd: "/workspace/demo",
    });

    const response = await server.inject({
      method: "POST",
      url: "/wechat/webhook",
      payload: {
        conversationId: "conv-1",
        userId: "user-1",
        text: "/new",
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      replies: ["已创建并绑定新线程: thread-1"],
    });
    expect(codex.startedThreads).toEqual([{ cwd: "/workspace/demo" }]);

    const status = await server.inject({
      method: "POST",
      url: "/wechat/webhook",
      payload: {
        conversationId: "conv-1",
        userId: "user-1",
        text: "/status",
      },
    });

    expect(status.json()).toEqual({
      replies: ["当前线程: thread-1\n工作区: /workspace/demo"],
    });

    await server.close();
  });

  it("forwards normal text to the bound codex thread", async () => {
    const codex = new FakeCodexGateway();
    const server = await buildServer({
      codex,
      dataDir,
      defaultCwd: "/workspace/demo",
      seedSessions: [
        {
          conversationId: "conv-2",
          userId: "user-2",
          threadId: "thread-existing",
          cwd: "/workspace/demo",
          updatedAt: "2026-04-10T00:00:00.000Z",
        } satisfies SessionRecord,
      ],
    });

    const response = await server.inject({
      method: "POST",
      url: "/wechat/webhook",
      payload: {
        conversationId: "conv-2",
        userId: "user-2",
        text: "继续处理",
      },
    });

    expect(codex.sentMessages).toEqual([
      { threadId: "thread-existing", text: "继续处理", cwd: "/workspace/demo" },
    ]);
    expect(response.json()).toEqual({
      replies: ["assistant:继续处理"],
    });

    await server.close();
  });

  it("returns a guidance message when no thread is bound", async () => {
    const codex = new FakeCodexGateway();
    const server = await buildServer({
      codex,
      dataDir,
      defaultCwd: "/workspace/demo",
    });

    const response = await server.inject({
      method: "POST",
      url: "/wechat/webhook",
      payload: {
        conversationId: "conv-3",
        userId: "user-3",
        text: "你好",
      },
    });

    expect(response.json()).toEqual({
      replies: ["当前会话未绑定线程，请先发送 /new 或 /bind <threadId>"],
    });

    await server.close();
  });

  it("lists allowed workspaces and switches cwd by alias", async () => {
    const codex = new FakeCodexGateway();
    const server = await buildServer({
      codex,
      dataDir,
      defaultCwd: "/workspace/default",
      workspaces: [
        { name: "playground", path: "/workspace/default" },
        { name: "stock", path: "/workspace/stock" },
      ],
      seedSessions: [
        {
          conversationId: "conv-4",
          userId: "user-4",
          threadId: "thread-1",
          cwd: "/workspace/default",
          updatedAt: "2026-04-10T00:00:00.000Z",
        },
      ],
    });

    const list = await server.inject({
      method: "POST",
      url: "/wechat/webhook",
      payload: {
        conversationId: "conv-4",
        userId: "user-4",
        text: "/list",
      },
    });

    expect(list.json()).toEqual({
      replies: ["可用工作目录:\n- playground: /workspace/default\n- stock: /workspace/stock"],
    });

    const cwd = await server.inject({
      method: "POST",
      url: "/wechat/webhook",
      payload: {
        conversationId: "conv-4",
        userId: "user-4",
        text: "/cwd stock",
      },
    });

    expect(cwd.json()).toEqual({
      replies: ["已切换工作目录: stock\n路径: /workspace/stock\n已自动创建并绑定线程: thread-1"],
    });

    const status = await server.inject({
      method: "POST",
      url: "/wechat/webhook",
      payload: {
        conversationId: "conv-4",
        userId: "user-4",
        text: "/status",
      },
    });

    expect(status.json()).toEqual({
      replies: ["当前线程: thread-1\n工作区: /workspace/stock"],
    });

    await server.close();
  });
});
