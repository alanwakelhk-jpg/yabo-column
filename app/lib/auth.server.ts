import { redirect } from "@remix-run/cloudflare";
import type { CloudflareEnv } from "./context";
import { newId, nowSec } from "./ids";

const enc = new TextEncoder();
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function hashPassword(pw: string, iterations = 100_000): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", enc.encode(pw), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    key,
    256
  );
  return `pbkdf2$${iterations}$${b64(salt)}$${b64(new Uint8Array(bits))}`;
}

export async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2") return false;
  const iterations = Number(parts[1]);
  const key = await crypto.subtle.importKey("raw", enc.encode(pw), "PBKDF2", false, ["deriveBits"]);
  const bits = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: "PBKDF2", salt: unb64(parts[2]), iterations, hash: "SHA-256" },
      key,
      256
    )
  );
  const expect = unb64(parts[3]);
  if (bits.length !== expect.length) return false;
  let diff = 0;
  for (let i = 0; i < bits.length; i++) diff |= bits[i] ^ expect[i];
  return diff === 0;
}

/**
 * 读取密钥：生产环境缺失直接报错，本地开发（未配 .dev.vars）时用固定兜底值，
 * 保证 git clone 后无需任何配置即可 `npm run dev` 跑通全流程。
 * 判断依据：Cloudflare Pages 会注入 CF_PAGES=1；也可自己加 ENVIRONMENT=production。
 */
function resolveSecret(env: CloudflareEnv, name: "CODE_SECRET" | "SESSION_SECRET"): string {
  const raw = (env as unknown as Record<string, unknown>)[name];
  if (typeof raw === "string" && raw.length >= 16) return raw;

  const isProd =
    (env as unknown as Record<string, unknown>).CF_PAGES === "1" ||
    (env as unknown as Record<string, unknown>).ENVIRONMENT === "production";

  if (isProd) {
    throw new Error(
      `缺少环境变量 ${name}。请执行：wrangler pages secret put ${name} --project-name yabo-column`
    );
  }
  return `dev-only-insecure-${name}-please-set-in-production`;
}

async function hmac(secret: string, msg: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  return b64(new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(msg))));
}

const sha256 = async (s: string) =>
  b64(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s))));

/* ---------- 验证码 ---------- */

export async function issueCode(
  env: CloudflareEnv,
  email: string,
  purpose: string
): Promise<string> {
  const throttleKey = `code:${purpose}:${email}`;
  if (await env.RATE.get(throttleKey)) throw new Error("请稍后再获取验证码（60 秒冷却）");

  const countKey = `codecnt:${email}`;
  const cnt = Number((await env.RATE.get(countKey)) ?? 0);
  if (cnt >= 10) throw new Error("今日获取次数已达上限");

  const code = String(Math.floor(100000 + Math.random() * 900000));
  await env.DB.prepare(
    `INSERT INTO email_codes (id,email,purpose,code_hash,expires_at,created_at)
     VALUES (?,?,?,?,?,?)`
  )
    .bind(newId(), email, purpose, await hmac(resolveSecret(env, "CODE_SECRET"), `${email}:${code}`), nowSec() + 300, nowSec())
    .run();

  await env.RATE.put(throttleKey, "1", { expirationTtl: 60 });
  await env.RATE.put(countKey, String(cnt + 1), { expirationTtl: 86400 });
  return code;
}

export async function consumeCode(
  env: CloudflareEnv,
  email: string,
  purpose: string,
  code: string
): Promise<void> {
  const row = await env.DB.prepare(
    `SELECT id, code_hash, attempts FROM email_codes
     WHERE email=? AND purpose=? AND consumed_at IS NULL AND expires_at > ?
     ORDER BY created_at DESC LIMIT 1`
  )
    .bind(email, purpose, nowSec())
    .first<{ id: string; code_hash: string; attempts: number }>();

  if (!row) throw new Error("验证码已失效，请重新获取");
  if (row.attempts >= 5) throw new Error("错误次数过多，请重新获取验证码");

  const ok = (await hmac(resolveSecret(env, "CODE_SECRET"), `${email}:${code}`)) === row.code_hash;
  if (!ok) {
    await env.DB.prepare(`UPDATE email_codes SET attempts = attempts + 1 WHERE id=?`).bind(row.id).run();
    throw new Error("验证码错误");
  }
  await env.DB.prepare(`UPDATE email_codes SET consumed_at=? WHERE id=?`).bind(nowSec(), row.id).run();
}

/* ---------- Session ---------- */

const COOKIE = "sid";
const MAX_AGE = 60 * 60 * 24 * 30;

export async function createSession(
  env: CloudflareEnv,
  userId: string,
  ua?: string | null
): Promise<string> {
  const raw = crypto.getRandomValues(new Uint8Array(32));
  const token = b64(raw).replace(/[+/=]/g, "").slice(0, 43);
  await env.DB.prepare(
    `INSERT INTO sessions (token_hash,user_id,ua,expires_at,created_at) VALUES (?,?,?,?,?)`
  )
    .bind(await sha256(token), userId, ua ?? null, nowSec() + MAX_AGE, nowSec())
    .run();
  return `${COOKIE}=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${MAX_AGE}`;
}

export const CLEAR_COOKIE = `${COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`;

function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.get("Cookie");
  if (!header) return undefined;
  const m = header.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return m?.[1];
}

export interface CurrentUser {
  id: string;
  email: string;
  nickname: string;
  role: string;
  avatar_key: string | null;
}

export async function getCurrentUser(
  request: Request,
  env: CloudflareEnv
): Promise<CurrentUser | null> {
  const token = readCookie(request, COOKIE);
  if (!token) return null;
  return env.DB.prepare(
    `SELECT u.id,u.email,u.nickname,u.role,u.avatar_key
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash=? AND s.expires_at > ? AND u.status='active'`
  )
    .bind(await sha256(token), nowSec())
    .first<CurrentUser>();
}

export async function requireUser(request: Request, env: CloudflareEnv): Promise<CurrentUser> {
  const user = await getCurrentUser(request, env);
  if (!user) {
    const url = new URL(request.url);
    throw redirect(`/auth/login?next=${encodeURIComponent(url.pathname + url.search)}`);
  }
  return user;
}

/** 退出登录：销毁服务端会话记录（供 /auth/logout 使用） */
export async function destroySession(request: Request, env: CloudflareEnv): Promise<void> {
  const token = readCookie(request, COOKIE);
  if (!token) return;
  await env.DB.prepare(`DELETE FROM sessions WHERE token_hash=?`).bind(await sha256(token)).run();
}

export function userFromContext(context: unknown): CloudflareEnv {
  return (context as { env: CloudflareEnv }).env;
}
