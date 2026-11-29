import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "@remix-run/cloudflare";
import { json, redirect } from "@remix-run/cloudflare";
import { Form, useActionData, useNavigation } from "@remix-run/react";
import { useRef, useState } from "react";
import { requireUser } from "~/lib/auth.server";
import { newId, nowSec } from "~/lib/ids";

export const meta: MetaFunction = () => [{ title: "添加避吃对象 · 鸭脖专栏" }];

export async function loader({ request, context }: LoaderFunctionArgs) {
  await requireUser(request, context.env);
  return json({});
}

export async function action({ request, context }: ActionFunctionArgs) {
  const env = context.env;
  const user = await requireUser(request, env);
  const form = await request.formData();

  const name = String(form.get("name") ?? "").trim();
  const intro = String(form.get("intro") ?? "").trim();
  const photo = String(form.get("photo_key") ?? "").trim();

  if (name.length < 2 || name.length > 40) return json({ error: "名称长度需为 2–40 个字符" }, { status: 400 });
  if (intro.length < 10 || intro.length > 2000) {
    return json({ error: "介绍长度需为 10–2000 个字符" }, { status: 400 });
  }
  if (photo && !photo.startsWith(`figure/${user.id}/`)) {
    return json({ error: "图片归属校验失败，请重新上传" }, { status: 400 });
  }

  const dup = await env.DB.prepare(
    `SELECT id FROM figures WHERE name=? AND status='published' LIMIT 1`
  )
    .bind(name)
    .first<{ id: string }>();
  if (dup) return json({ error: "这个对象已在榜上，请直接去评分" }, { status: 400 });

  const id = newId();
  await env.DB.prepare(
    `INSERT INTO figures (id,name,intro,photo_key,created_by,status,created_at)
     VALUES (?,?,?,?,?,'published',?)`
  )
    .bind(id, name, intro, photo || null, user.id, nowSec())
    .run();

  return redirect(`/roast/${id}`);
}

export default function RoastNew() {
  const data = useActionData<{ error?: string }>();
  const nav = useNavigation();
  const submitting = nav.state !== "idle";

  const [photo, setPhoto] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("scope", "figure");
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const body = (await res.json()) as { ok?: boolean; key?: string; error?: string };
      if (!res.ok || !body.ok || !body.key) setUploadError(body.error ?? "上传失败，请重试");
      else setPhoto(body.key);
    } catch {
      setUploadError("上传失败，请检查网络后重试");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <>
      <h1>添加避吃对象</h1>
      <p className="muted">可以是店铺、食堂窗口、某款食品。请勿填写个人真实身份信息。</p>

      <Form method="post" className="form">
        {data?.error ? <div className="error">{data.error}</div> : null}

        <div className="field">
          <label htmlFor="name">名称</label>
          <input id="name" name="name" type="text" minLength={2} maxLength={40} required placeholder="例如：三食堂二楼砂锅窗口" />
        </div>

        <div className="field">
          <label htmlFor="intro">介绍</label>
          <textarea id="intro" name="intro" rows={8} minLength={10} maxLength={2000} required placeholder="在哪、吃了什么、为什么难吃" />
        </div>

        <div className="field">
          <label>图片（可不传）</label>
          <div className="uploader">
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={onPick} disabled={uploading} />
            <span className="hint">支持 JPG / PNG / WebP，单张不超过 5MB。</span>
            {uploading ? <span className="muted">上传中…</span> : null}
            {uploadError ? <div className="error">{uploadError}</div> : null}
            {photo ? (
              <div className="thumbs">
                <div className="thumb">
                  <img src={`/media/${photo}`} alt="图片预览" />
                  <button type="button" className="del" onClick={() => setPhoto(null)} aria-label="移除图片">×</button>
                </div>
              </div>
            ) : null}
          </div>
          <input type="hidden" name="photo_key" value={photo ?? ""} />
        </div>

        <div className="disclaimer">
          本栏目为社区用户主观评价，不代表平台立场；禁止发布真实身份信息、侮辱诽谤内容，违规内容将被删除。
        </div>

        <div className="form-actions">
          <button type="submit" className="btn btn-primary" disabled={submitting || uploading}>
            {submitting ? "提交中…" : "提交"}
          </button>
        </div>
      </Form>
    </>
  );
}
