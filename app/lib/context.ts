export interface CloudflareEnv {
  DB: D1Database;
  BUCKET: R2Bucket;
  RATE: KVNamespace;
  SESSION_SECRET: string;
  CODE_SECRET: string;
}

declare module "@remix-run/cloudflare" {
  interface AppLoadContext {
    env: CloudflareEnv;
  }
}
