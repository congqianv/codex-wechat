import { describe, expect, it } from "vitest";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { loadEnvFile, readConfig } from "../src/config.js";

describe("config", () => {
  it("loads values from .env style files", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "wechat-codex-config-"));
    try {
      const envPath = path.join(dir, ".env");
      await writeFile(
        envPath,
        [
          "DATA_DIR=.data",
          "DEFAULT_CWD=/tmp/workspace",
          "WORKSPACES=playground:/tmp/workspace,stock:/tmp/stock",
          "CODEX_BIN=codex",
          "CODEX_TIMEOUT_MS=90000",
          "CODEX_SANDBOX=workspace-write",
        ].join("\n"),
        "utf8",
      );

      const loaded = await loadEnvFile(envPath);
      const config = readConfig({ ...loaded });

      expect(config.defaultCwd).toBe("/tmp/workspace");
      expect(config.workspaces).toEqual([
        { name: "playground", path: "/tmp/workspace" },
        { name: "stock", path: "/tmp/stock" },
      ]);
      expect(config.codexTimeoutMs).toBe(90000);
      expect(config.codexSandbox).toBe("workspace-write");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
