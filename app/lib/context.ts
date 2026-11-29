export interface CloudflareEnv {
  DB: D1Database;
  BUCKET: R2Bucket;
  RATE: KVNamespace;
  SESSION_SECRET: string;
  CODE_SECRET: string;
  /** Resend API Key，配置后验证码通过邮件下发 */
  RESEND_API_KEY?: string;
  /** 发件人，形如 `鸭脖专栏 <noreply@example.com>` */
  MAIL_FROM?: string;
  /** 置为 "1" 时未配置邮件服务也会在页面回显验证码（仅供内测，正式运营请删除） */
  ALLOW_TEST_CODE?: string;
}

declare module "@remix-run/cloudflare" {
  interface AppLoadContext {
    env: CloudflareEnv;
  }
}
