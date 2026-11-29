import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "@remix-run/cloudflare";
import { json, redirect } from "@remix-run/cloudflare";
import { Form, Link, useActionData, useNavigation } from "@remix-run/react";
import { consumeCode, createSession, getCurrentUser, hashPassword, issueCode } from "~/lib/auth.server";
import { sendCodeMail } from "~/lib/mail.server";
import { newId, nowSec } from "~/lib/ids";

export const meta: MetaFunction = () => [{ title: "注册 · 鸭脖专栏" }];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type ActionData = {
  ok?: boolean;
  error?: string;
  devCode?: string;
  notice?: string;
};

export async function loader({ request, context }: LoaderFunctionArgs) {
  const user = await getCurrentUser(request, context.env);
  if (user) throw redirect("/");
  return json({});
}

export async function action({ request, context }: ActionFunctionArgs) {
  const env = context.env;
  const form = await request.formData();
  const intent = String(form.get("intent") ?? "");

  const email = String(form.get("email") ?? "").trim().toLowerCase();

  if (intent === "send-code") {
    if (!EMAIL_RE.test(email)) return json({ error: "请输入正确的邮箱地址" }, { status: 400 });
    try {
      const code = await issueCode(env, email, "register");
      const mail = await sendCodeMail(env, email, code, "register");
      if (mail.sent) {
        return json({ ok: true, notice: `验证码已发送至 ${email}，5 分钟内有效，请查收收件箱与垃圾邮件` });
      }
      // 邮件服务不可用时的降级：仅在内测开关打开时回显验证码
      if (env.ALLOW_TEST_CODE === "1") {
        return json({
          ok: true,
          devCode: code,
          notice: "内测模式：邮件服务尚未配置，验证码临时回显，请勿对外公开注册入口",
        });
      }
      return json(
        { error: `验证码邮件暂时无法发送（${mail.reason ?? "邮件服务未配置"}），请联系站长` },
        { status: 503 }
      );
    } catch (e) {
      return json({ error: (e as Error).message }, { status: 400 });
    }
  }

  if (intent === "register") {
    const nickname = String(form.get("nickname") ?? "").trim();
    const password = String(form.get("password") ?? "");
    const code = String(form.get("code") ?? "").trim();

    if (!EMAIL_RE.test(email)) return json({ error: "请输入正确的邮箱地址" }, { status: 400 });
    if (nickname.length < 2 || nickname.length > 16) {
      return json({ error: "昵称长度需为 2–16 个字符" }, { status: 400 });
    }
    if (password.length < 8) return json({ error: "密码至少 8 位" }, { status: 400 });
    if (!/^\d{6}$/.test(code)) return json({ error: "请输入 6 位验证码" }, { status: 400 });

    const exists = await env.DB.prepare(`SELECT id FROM users WHERE email=?`)
      .bind(email)
      .first<{ id: string }>();
    if (exists) return json({ error: "该邮箱已注册，请直接登录" }, { status: 400 });

    try {
      await consumeCode(env, email, "register", code);
    } catch (e) {
      return json({ error: (e as Error).message }, { status: 400 });
    }

    const id = newId();
    const passwordHash = await hashPassword(password);
    try {
      await env.DB.prepare(
        `INSERT INTO users (id,email,email_verified,password_hash,nickname,created_at)
         VALUES (?,?,?,?,?,?)`
      )
        .bind(id, email, 1, passwordHash, nickname, nowSec())
        .run();
    } catch {
      return json({ error: "注册失败，请稍后重试" }, { status: 400 });
    }

    const cookie = await createSession(env, id, request.headers.get("User-Agent"));
    return redirect("/", { headers: { "Set-Cookie": cookie } });
  }

  return json({ error: "未知操作" }, { status: 400 });
}

export default function Register() {
  const data = useActionData<ActionData>();
  const nav = useNavigation();
  const submitting = nav.state !== "idle";

  return (
    <>
      <h1>注册</h1>
      <p className="muted">注册后即可发布闲置、写奇闻、给避吃榜打分。</p>

      <Form method="post" className="form">
        {data?.error ? <div className="error">{data.error}</div> : null}
        {data?.notice ? (
          <div className="notice">
            {data.notice}
            {data.devCode ? <strong> 验证码：{data.devCode}</strong> : null}
          </div>
        ) : null}

        <div className="field">
          <label htmlFor="email">邮箱</label>
          <input id="email" name="email" type="email" autoComplete="email" required placeholder="you@example.com" />
        </div>

        <div className="field">
          <label htmlFor="nickname">昵称</label>
          <input id="nickname" name="nickname" type="text" minLength={2} maxLength={16} required placeholder="2–16 个字符" />
        </div>

        <div className="field">
          <label htmlFor="password">密码</label>
          <input id="password" name="password" type="password" minLength={8} required placeholder="至少 8 位" autoComplete="new-password" />
        </div>

        <div className="field">
          <label htmlFor="code">邮箱验证码</label>
          <div className="row">
            <input
              id="code"
              name="code"
              type="text"
              inputMode="numeric"
              maxLength={6}
              placeholder="6 位数字"
              style={{ flex: "1 1 140px" }}
            />
            <button type="submit" name="intent" value="send-code" className="btn btn-ghost btn-sm" disabled={submitting}>
              获取验证码
            </button>
          </div>
          <span className="hint">同一个邮箱 60 秒内只能获取一次，验证码 5 分钟内有效。</span>
        </div>

        <div className="form-actions">
          <button type="submit" name="intent" value="register" className="btn btn-primary" disabled={submitting}>
            {submitting ? "提交中…" : "注册"}
          </button>
          <Link to="/auth/login" className="muted">已有账号？去登录</Link>
        </div>
      </Form>
    </>
  );
}
