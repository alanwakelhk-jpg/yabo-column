import type { CloudflareEnv } from "./context";

export interface MailResult {
  /** 是否已真正投递到邮件服务 */
  sent: boolean;
  /** 未发送时的原因，便于日志与降级提示 */
  reason?: string;
}

const PURPOSE_LABEL: Record<string, string> = {
  register: "注册",
  reset: "重置密码",
};

function renderText(code: string, label: string): string {
  return [
    `您的${label}验证码是：${code}`,
    "",
    "验证码 5 分钟内有效，请勿泄露给他人。",
    "若非本人操作，请忽略本邮件。",
    "",
    "—— 鸭脖专栏",
  ].join("\n");
}

function renderHtml(code: string, label: string): string {
  return `<!doctype html><html><body style="margin:0;padding:24px;background:#f7f5f0;font-family:-apple-system,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;color:#242424">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;margin:0 auto;background:#fff;border-radius:12px;border:1px solid #e6e1d8">
    <tr><td style="padding:28px 28px 8px">
      <div style="font-size:18px;font-weight:700;letter-spacing:.5px">鸭脖专栏</div>
      <div style="font-size:13px;color:#8a8377;margin-top:4px">闲置 · 奇闻 · 避吃榜</div>
    </td></tr>
    <tr><td style="padding:8px 28px 0">
      <p style="font-size:14px;line-height:1.7;margin:16px 0 8px">您好，您的<strong>${label}</strong>验证码是：</p>
      <p style="font-size:30px;font-weight:700;letter-spacing:8px;margin:12px 0 18px;color:#d9480f">${code}</p>
      <p style="font-size:13px;color:#6b6459;line-height:1.8;margin:0 0 6px">验证码 5 分钟内有效，请勿泄露给他人。</p>
      <p style="font-size:13px;color:#6b6459;line-height:1.8;margin:0 0 20px">若非本人操作，请忽略本邮件。</p>
    </td></tr>
    <tr><td style="padding:0 28px 26px">
      <hr style="border:none;border-top:1px solid #efeae0;margin:0 0 14px" />
      <p style="font-size:12px;color:#a39c90;margin:0;line-height:1.7">本邮件由系统自动发送，请勿直接回复。<br/>鸭脖专栏不提供任何支付与担保交易能力。</p>
    </td></tr>
  </table></body></html>`;
}

/**
 * 通过 Resend 发送验证码邮件。
 * 未配置 RESEND_API_KEY 时返回 sent:false，由调用方决定降级策略。
 */
export async function sendCodeMail(
  env: CloudflareEnv,
  to: string,
  code: string,
  purpose = "register"
): Promise<MailResult> {
  const apiKey = env.RESEND_API_KEY;
  if (!apiKey) return { sent: false, reason: "RESEND_API_KEY 未配置" };

  const from = env.MAIL_FROM || "鸭脖专栏 <onboarding@resend.dev>";
  const label = PURPOSE_LABEL[purpose] ?? "验证";

  try {
    const resp = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [to],
        subject: `【鸭脖专栏】${label}验证码 ${code}`,
        text: renderText(code, label),
        html: renderHtml(code, label),
      }),
    });

    if (!resp.ok) {
      const detail = await resp.text().catch(() => "");
      return { sent: false, reason: `邮件服务返回 ${resp.status} ${detail.slice(0, 160)}` };
    }
    return { sent: true };
  } catch (e) {
    return { sent: false, reason: `邮件服务调用失败：${(e as Error).message}` };
  }
}
