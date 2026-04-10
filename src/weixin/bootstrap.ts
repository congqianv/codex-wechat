import type { Bot } from "weixin-agent-sdk";

import { createWeixinAgent } from "./agent.js";
import { weixinRuntime, type WeixinRuntime } from "./runtime.js";
import type { ServerOptions } from "../types.js";

export type BootstrapOptions = ServerOptions & {
  runtime?: WeixinRuntime;
  log?: (message: string) => void;
  abortSignal?: AbortSignal;
};

export async function startWeixinBridge(options: BootstrapOptions): Promise<Bot> {
  const runtime = options.runtime ?? weixinRuntime;
  const log = options.log ?? console.log;

  if (!runtime.isLoggedIn()) {
    log("未检测到微信登录态，开始扫码登录");
    await runtime.login({ log });
  }

  const agent = await createWeixinAgent(options);
  log("微信 Agent 已启动，开始接收消息");
  return await runtime.start(agent, {
    abortSignal: options.abortSignal,
    log,
  });
}
