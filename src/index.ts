import path from "node:path";

import { readConfig } from "./config.js";
import { loadEnvFile } from "./config.js";
import { CodexAppServerGateway } from "./codex/gateway.js";
import { startWeixinBridge } from "./weixin/bootstrap.js";

async function main(): Promise<void> {
  const envFromFile = await loadEnvFile(path.resolve(".env"));
  const config = readConfig({
    ...envFromFile,
    ...process.env,
  });
  const abortController = new AbortController();

  const stop = () => {
    abortController.abort();
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);

  const codex = new CodexAppServerGateway({
    command: config.codexBin,
    timeoutMs: config.codexTimeoutMs,
    approvalPolicy: "never",
    sandbox: config.codexSandbox,
  });

  try {
    await startWeixinBridge({
      codex,
      dataDir: config.dataDir,
      defaultCwd: config.defaultCwd,
      defaultModel: config.codexModel,
      workspaces: config.workspaces,
      abortSignal: abortController.signal,
    });
  } finally {
    process.off("SIGINT", stop);
    process.off("SIGTERM", stop);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
