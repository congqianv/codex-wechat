import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { startWeixinBridge } from "../src/weixin/bootstrap.js";
import type { WeixinRuntime } from "../src/weixin/runtime.js";
import { FakeCodexGateway } from "./helpers/fake-codex.js";

describe("weixin bootstrap", () => {
  let dataDir: string;

  beforeEach(async () => {
    dataDir = await mkdtemp(path.join(os.tmpdir(), "wechat-codex-bootstrap-"));
  });

  afterEach(async () => {
    await rm(dataDir, { recursive: true, force: true });
  });

  it("logs in before starting when no account is present", async () => {
    const runtime: WeixinRuntime = {
      isLoggedIn: vi.fn(() => false),
      login: vi.fn(async () => "account-1"),
      start: vi.fn(async () => ({ sendMessage: vi.fn() } as never)),
    };

    await startWeixinBridge({
      runtime,
      codex: new FakeCodexGateway(),
      dataDir,
      defaultCwd: "/workspace/demo",
      log: () => undefined,
    });

    expect(runtime.login).toHaveBeenCalledOnce();
    expect(runtime.start).toHaveBeenCalledOnce();
  });

  it("skips login when an account is already present", async () => {
    const runtime: WeixinRuntime = {
      isLoggedIn: vi.fn(() => true),
      login: vi.fn(async () => "account-1"),
      start: vi.fn(async () => ({ sendMessage: vi.fn() } as never)),
    };

    await startWeixinBridge({
      runtime,
      codex: new FakeCodexGateway(),
      dataDir,
      defaultCwd: "/workspace/demo",
      log: () => undefined,
    });

    expect(runtime.login).not.toHaveBeenCalled();
    expect(runtime.start).toHaveBeenCalledOnce();
  });
});
