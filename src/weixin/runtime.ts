import {
  isLoggedIn as sdkIsLoggedIn,
  login as sdkLogin,
  start as sdkStart,
  type Agent,
  type Bot,
  type LoginOptions,
  type StartOptions,
} from "weixin-agent-sdk";

export type WeixinRuntime = {
  isLoggedIn(): boolean;
  login(opts?: LoginOptions): Promise<string>;
  start(agent: Agent, opts?: StartOptions): Promise<Bot>;
};

export const weixinRuntime: WeixinRuntime = {
  isLoggedIn: sdkIsLoggedIn,
  login: sdkLogin,
  start: sdkStart,
};
