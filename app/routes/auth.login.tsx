import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "@remix-run/cloudflare";
import { json, redirect } from "@remix-run/cloudflare";
import { Form, Link, useActionData, useNavigation, useSearchParams } from "@remix-run/react";
import { createSession, getCurrentUser, verifyPassword } from "~/lib/auth.server";

export const meta: MetaFunction = () => [{ title: "登录 · 鸭脖专栏" }];

type ActionData = { error?: string };

export async function loader({ request, context }: LoaderFunctionArgs) {
  const user = await getCurrentUser(request, context.env);
  if (user) throw redirect("/");
  return json({});
}

function safeNext(next: string | null): string {
  if (!next) return "/";
  if (!next.startsWith("/") || next.startsWith("//")) return "/";
  return next;
}

export async function action({ request, context }: ActionFunctionArgs) {
  const env = context.env;
  const url = new URL(request.url);
  const next = safeNext(url.searchParams.get("next"));

  const form = await request.formData();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");

  if (!email || !password) return json({ error: "请填写邮箱和密码" }, { status: 400 });

  const row = await env.DB.prepare(
    `SELECT id, password_hash FROM users WHERE email=? AND status='active'`
  )
    .bind(email)
    .first<{ id: string; password_hash: string | null }>();

  if (!row || !row.password_hash) return json({ error: "邮箱或密码错误" }, { status: 400 });

  const ok = await verifyPassword(password, row.password_hash);
  if (!ok) return json({ error: "邮箱或密码错误" }, { status: 400 });

  const cookie = await createSession(env, row.id, request.headers.get("User-Agent"));
  return redirect(next, { headers: { "Set-Cookie": cookie } });
}

export default function Login() {
  const data = useActionData<ActionData>();
  const nav = useNavigation();
  const submitting = nav.state !== "idle";
  const [sp] = useSearchParams();
  const next = sp.get("next") ?? "";

  return (
    <>
      <h1>登录</h1>
      <p className="muted">用注册邮箱和密码登录。</p>

      <Form method="post" className="form">
        {data?.error ? <div className="error">{data.error}</div> : null}
        {next ? <input type="hidden" name="next" value={next} /> : null}

        <div className="field">
          <label htmlFor="email">邮箱</label>
          <input id="email" name="email" type="email" required autoComplete="email" placeholder="you@example.com" />
        </div>

        <div className="field">
          <label htmlFor="password">密码</label>
          <input id="password" name="password" type="password" required autoComplete="current-password" placeholder="你的密码" />
        </div>

        <div className="form-actions">
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? "登录中…" : "登录"}
          </button>
          <Link to="/auth/register" className="muted">还没有账号？去注册</Link>
        </div>
      </Form>
    </>
  );
}
