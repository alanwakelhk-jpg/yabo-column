import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "@remix-run/cloudflare";
import { json, redirect } from "@remix-run/cloudflare";
import { Form, useActionData, useNavigation } from "@remix-run/react";
import { useRef, useState } from "react";
import { requireUser } from "~/lib/auth.server";
import { CATEGORY_LABEL, COND_LABEL } from "~/lib/format";
import { newId, nowSec } from "~/lib/ids";

export const meta: MetaFunction = () => [{ title: "发布闲置 · 鸭脖专栏" }];

const MAX_IMAGES = 6;

export async function loader({ request, context }: LoaderFunctionArgs) {
  await requireUser(request, context.env);
  return json({});
}

export async function action({ request, context }: ActionFunctionArgs) {
  const env = context.env;
  const user = await requireUser(request, env);
  const form = await request.formData();

  const title = String(form.get("title") ?? "").trim();
  const description = String(form.get("description") ?? "").trim();
  const category = String(form.get("category") ?? "").trim();
  const cond = String(form.get("cond") ?? "").trim();
  const priceRaw = String(form.get("price_hint") ?? "").trim();

  if (title.length < 4 || title.length > 60) return json({ error: "标题长度需为 4–60 个字符" }, { status: 400 });
  if (description.length < 10 || description.length > 2000) {
    return json({ error: "描述长度需为 10–2000 个字符" }, { status: 400 });
  }
  if (!CATEGORY_LABEL[category]) return json({ error: "请选择分类" }, { status: 400 });
  if (!COND_LABEL[cond]) return json({ error: "请选择成色" }, { status: 400 });

  let priceHint: number | null = null;
  if (priceRaw !== "") {
    const n = Number(priceRaw);
    if (!Number.isFinite(n) || n < 0 || n > 99999) return json({ error: "参考价需为 0–99999 的数字" }, { status: 400 });
    priceHint = Math.round(n);
  }

  let keys: string[] = [];
  try {
    const parsed = JSON.parse(String(form.get("images") ?? "[]"));
    if (Array.isArray(parsed)) keys = parsed.filter((k): k is string => typeof k === "string");
  } catch {
    keys = [];
  }
  if (keys.length > MAX_IMAGES) return json({ error: `最多上传 ${MAX_IMAGES} 张图片` }, { status: 400 });

  const prefix = `market/${user.id}/`;
  if (keys.some((k) => !k.startsWith(prefix))) return json({ error: "图片归属校验失败，请重新上传" }, { status: 400 });

  const id = newId();
  await env.DB.prepare(
    `INSERT INTO items (id,seller_id,title,description,category,cond,price_hint,images,status,created_at,updated_at)
     VALUES (?,?,?,?,?,?,?,?,'active',?,?)`
  )
    .bind(id, user.id, title, description, category, cond, priceHint, JSON.stringify(keys), nowSec(), nowSec())
    .run();

  return redirect(`/market/${id}`);
}

export default function MarketNew() {
  const data = useActionData<{ error?: string }>();
  const nav = useNavigation();
  const submitting = nav.state !== "idle";

  const [keys, setKeys] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    setUploadError(null);
    setUploading(true);
    const added: string[] = [];
    try {
      for (const file of files) {
        if (keys.length + added.length >= MAX_IMAGES) break;
        const fd = new FormData();
        fd.append("file", file);
        fd.append("scope", "market");
        const res = await fetch("/api/upload", { method: "POST", body: fd });
        const body = (await res.json()) as { ok?: boolean; key?: string; error?: string };
        if (!res.ok || !body.ok || !body.key) {
          setUploadError(body.error ?? "上传失败，请重试");
          continue;
        }
        added.push(body.key);
      }
      if (added.length > 0) setKeys((prev) => [...prev, ...added].slice(0, MAX_IMAGES));
    } catch {
      setUploadError("上传失败，请检查网络后重试");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function removeKey(key: string) {
    setKeys((prev) => prev.filter((k) => k !== key));
  }

  return (
    <>
      <h1>发布闲置</h1>
      <p className="muted">描述清楚成色和问题，能减少 90% 的沟通成本。</p>

      <Form method="post" className="form">
        {data?.error ? <div className="error">{data.error}</div> : null}

        <div className="field">
          <label htmlFor="title">标题</label>
          <input id="title" name="title" type="text" minLength={4} maxLength={60} required placeholder="例如：九成新机械键盘，静音红轴" />
        </div>

        <div className="field-row">
          <div className="field">
            <label htmlFor="category">分类</label>
            <select id="category" name="category" defaultValue="daily" required>
              {Object.entries(CATEGORY_LABEL).map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="cond">成色</label>
            <select id="cond" name="cond" defaultValue="good" required>
              {Object.entries(COND_LABEL).map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="price_hint">参考价（元，可不填）</label>
            <input id="price_hint" name="price_hint" type="number" min={0} max={99999} step={1} placeholder="仅作参考，平台不经手钱款" />
          </div>
        </div>

        <div className="field">
          <label htmlFor="description">描述</label>
          <textarea id="description" name="description" rows={8} minLength={10} maxLength={2000} required placeholder="购买时间、使用情况、瑕疵、配件、交易方式等" />
        </div>

        <div className="field">
          <label>图片（最多 {MAX_IMAGES} 张）</label>
          <div className="uploader">
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={onPick} disabled={uploading || keys.length >= MAX_IMAGES} />
            <span className="hint">支持 JPG / PNG / WebP，单张不超过 5MB。</span>
            {uploading ? <span className="muted">上传中…</span> : null}
            {uploadError ? <div className="error">{uploadError}</div> : null}
            {keys.length > 0 ? (
              <div className="thumbs">
                {keys.map((k) => (
                  <div key={k} className="thumb">
                    <img src={`/media/${k}`} alt="已上传图片" />
                    <button type="button" className="del" onClick={() => removeKey(k)} aria-label="移除图片">×</button>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
          <input type="hidden" name="images" value={JSON.stringify(keys)} />
        </div>

        <div className="disclaimer">
          本平台仅提供信息发布与沟通渠道，不参与任何交易、不提供支付功能，交易风险由双方自行承担。
        </div>

        <div className="form-actions">
          <button type="submit" className="btn btn-primary" disabled={submitting || uploading}>
            {submitting ? "发布中…" : "发布"}
          </button>
        </div>
      </Form>
    </>
  );
}
