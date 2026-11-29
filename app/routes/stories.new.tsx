import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "@remix-run/cloudflare";
import { json, redirect } from "@remix-run/cloudflare";
import { Form, useActionData, useNavigation } from "@remix-run/react";
import { useRef, useState } from "react";
import { requireUser } from "~/lib/auth.server";
import { newId, nowSec } from "~/lib/ids";

export const meta: MetaFunction = () => [{ title: "写奇闻 · 鸭脖专栏" }];

export async function loader({ request, context }: LoaderFunctionArgs) {
  await requireUser(request, context.env);
  return json({});
}

export async function action({ request, context }: ActionFunctionArgs) {
  const env = context.env;
  const user = await requireUser(request, env);
  const form = await request.formData();

  const title = String(form.get("title") ?? "").trim();
  const content = String(form.get("content") ?? "").trim();
  const cover = String(form.get("cover_key") ?? "").trim();

  if (title.length < 4 || title.length > 60) return json({ error: "标题长度需为 4–60 个字符" }, { status: 400 });
  if (content.length < 20 || content.length > 10000) {
    return json({ error: "正文长度需为 20–10000 个字符" }, { status: 400 });
  }
  if (cover && !cover.startsWith(`story/${user.id}/`)) {
    return json({ error: "封面图归属校验失败，请重新上传" }, { status: 400 });
  }

  const id = newId();
  await env.DB.prepare(
    `INSERT INTO stories (id,author_id,title,content,cover_key,status,created_at)
     VALUES (?,?,?,?,?,'published',?)`
  )
    .bind(id, user.id, title, content, cover || null, nowSec())
    .run();

  return redirect(`/stories/${id}`);
}

export default function StoriesNew() {
  const data = useActionData<{ error?: string }>();
  const nav = useNavigation();
  const submitting = nav.state !== "idle";

  const [cover, setCover] = useState<string | null>(null);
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
      fd.append("scope", "story");
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const body = (await res.json()) as { ok?: boolean; key?: string; error?: string };
      if (!res.ok || !body.ok || !body.key) setUploadError(body.error ?? "上传失败，请重试");
      else setCover(body.key);
    } catch {
      setUploadError("上传失败，请检查网络后重试");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <>
      <h1>写一件奇闻</h1>
      <p className="muted">越具体越好笑。注意别暴露他人真实身份信息。</p>

      <Form method="post" className="form">
        {data?.error ? <div className="error">{data.error}</div> : null}

        <div className="field">
          <label htmlFor="title">标题</label>
          <input id="title" name="title" type="text" minLength={4} maxLength={60} required placeholder="一句话说清有多离谱" />
        </div>

        <div className="field">
          <label htmlFor="content">正文</label>
          <textarea id="content" name="content" rows={14} minLength={20} maxLength={10000} required placeholder="从头讲起，越细越好" />
        </div>

        <div className="field">
          <label>封面图（可不传）</label>
          <div className="uploader">
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={onPick} disabled={uploading} />
            <span className="hint">支持 JPG / PNG / WebP，单张不超过 5MB。</span>
            {uploading ? <span className="muted">上传中…</span> : null}
            {uploadError ? <div className="error">{uploadError}</div> : null}
            {cover ? (
              <div className="thumbs">
                <div className="thumb">
                  <img src={`/media/${cover}`} alt="封面预览" />
                  <button type="button" className="del" onClick={() => setCover(null)} aria-label="移除封面">×</button>
                </div>
              </div>
            ) : null}
          </div>
          <input type="hidden" name="cover_key" value={cover ?? ""} />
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
