import type { ActionFunctionArgs } from "@remix-run/cloudflare";
import { json } from "@remix-run/cloudflare";
import { requireUser } from "~/lib/auth.server";
import { newId } from "~/lib/ids";

const ALLOWED = ["image/jpeg", "image/png", "image/webp"];
const MAX_SIZE = 5 * 1024 * 1024;
// D1 兜底存储时的单图上限（base64 膨胀约 4/3，需留在单值限制内）
const MAX_SIZE_D1 = 600 * 1024;

const EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const SCOPES = ["market", "story", "figure", "misc"];

function toBase64(bytes: Uint8Array): string {
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

export async function action({ request, context }: ActionFunctionArgs) {
  const env = context.env;

  if (request.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405, headers: { Allow: "POST" } });
  }

  const user = await requireUser(request, env);

  const form = await request.formData();
  const file = form.get("file");
  const scopeRaw = String(form.get("scope") ?? "misc");
  const scope = SCOPES.includes(scopeRaw) ? scopeRaw : "misc";

  if (!(file instanceof File)) {
    return json({ ok: false, error: "未收到文件" }, { status: 400 });
  }
  if (!ALLOWED.includes(file.type)) {
    return json({ ok: false, error: "仅支持 JPG / PNG / WebP 图片" }, { status: 400 });
  }
  if (file.size <= 0 || file.size > MAX_SIZE) {
    return json({ ok: false, error: "图片大小需在 5MB 以内" }, { status: 400 });
  }

  const ext = EXT[file.type];
  const key = `${scope}/${user.id}/${newId()}.${ext}`;

  // 优先使用 R2 对象存储
  if (env.BUCKET) {
    await env.BUCKET.put(key, file.stream(), {
      httpMetadata: { contentType: file.type },
    });
    return json({ ok: true, key, storage: "r2" });
  }

  // 兜底：R2 未开通时写入 D1
  if (file.size > MAX_SIZE_D1) {
    return json(
      { ok: false, error: "当前图片存储限制为 600KB 以内，请压缩后重试" },
      { status: 400 },
    );
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  await env.DB.prepare(
    "INSERT INTO media (key, mime, size, data, uploader_id, created_at) VALUES (?, ?, ?, ?, ?, ?)",
  )
    .bind(key, file.type, bytes.length, toBase64(bytes), user.id, Date.now())
    .run();

  return json({ ok: true, key, storage: "d1" });
}

export async function loader() {
  return new Response("Method Not Allowed", { status: 405, headers: { Allow: "POST" } });
}
