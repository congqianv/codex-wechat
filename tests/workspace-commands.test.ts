import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { createWeixinAgent } from "../src/weixin/agent.js";
import { FakeCodexGateway } from "./helpers/fake-codex.js";

describe("workspace commands", () => {
  let dataDir: string;

  beforeEach(async () => {
    dataDir = await mkdtemp(path.join(os.tmpdir(), "wechat-codex-workspace-"));
  });

  afterEach(async () => {
    await rm(dataDir, { recursive: true, force: true });
  });

  it("switches workspace before creating a thread", async () => {
    const codex = new FakeCodexGateway();
    const agent = await createWeixinAgent({
      codex,
      dataDir,
      defaultCwd: "/workspace/default",
      workspaces: [
        { name: "playground", path: "/workspace/default" },
        { name: "stock", path: "/workspace/stock" },
      ],
    });

    const switched = await agent.chat({
      conversationId: "wx-user-3",
      text: "/cwd stock",
    });
    expect(switched).toEqual({
      text: "已切换工作目录: stock\n路径: /workspace/stock\n已自动创建并绑定线程: thread-1",
    });

    expect(codex.startedThreads).toEqual([{ cwd: "/workspace/stock", model: undefined }]);
  });

  it("recognizes natural-language workspace switching", async () => {
    const codex = new FakeCodexGateway();
    const agent = await createWeixinAgent({
      codex,
      dataDir,
      defaultCwd: "/workspace/default",
      workspaces: [
        { name: "playground", path: "/workspace/default" },
        { name: "stock", path: "/workspace/stock" },
      ],
    });

    const switched = await agent.chat({
      conversationId: "wx-user-4",
      text: "帮我切换到stock目录",
    });

    expect(switched).toEqual({
      text: "已切换工作目录: stock\n路径: /workspace/stock\n已自动创建并绑定线程: thread-1",
    });
  });

  it("restores the historical thread when switching back to a workspace", async () => {
    const codex = new FakeCodexGateway();
    const agent = await createWeixinAgent({
      codex,
      dataDir,
      defaultCwd: "/workspace/default",
      workspaces: [
        { name: "playground", path: "/workspace/default" },
        { name: "stock", path: "/workspace/stock" },
      ],
    });

    await agent.chat({
      conversationId: "wx-user-6",
      text: "/cwd stock",
    });

    await agent.chat({
      conversationId: "wx-user-6",
      text: "/cwd playground",
    });

    const back = await agent.chat({
      conversationId: "wx-user-6",
      text: "/cwd stock",
    });

    expect(back).toEqual({
      text: "已切换工作目录: stock\n路径: /workspace/stock\n已恢复历史线程: thread-1",
    });
  });
});
