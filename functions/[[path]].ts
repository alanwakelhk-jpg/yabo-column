import type { AppLoadContext } from "@remix-run/cloudflare";
import { createPagesFunctionHandler } from "@remix-run/cloudflare-pages";
// @ts-ignore -- build 产物，构建前不存在
import * as build from "../build/server";
import type { CloudflareEnv } from "../app/lib/context";

interface Env extends CloudflareEnv {
  ASSETS: Fetcher;
}

const handleRequest = createPagesFunctionHandler({
  build: build as any,
  // 注意：getLoadContext 的参数就是 Pages 的 EventContext，不能再解构成 { context }，
  // 否则 env 取不到，所有 loader 里的 context.env.DB 都会是 undefined。
  getLoadContext: (ctx) =>
    ({ env: (ctx as unknown as { env: CloudflareEnv }).env }) as unknown as AppLoadContext,
});

export const onRequest: PagesFunction<Env> = (context) => handleRequest(context);
