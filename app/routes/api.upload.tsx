import type { ActionFunctionArgs } from "@remix-run/cloudflare";
import { json } from "@remix-run/cloudflare";
import { requireUser } from "~/lib/auth.server";
import { newId } from "~/lib/ids";

const ALLOWED = ["image/jpeg", "image/png", "image/webp"];
const MAX_SIZE = 5 * 1024 * 1024;

const EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const SCOPES = ["market", "story", "figure", "misc"];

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

  if (!env.BUCKET) {
    return json(
      { ok: false, error: "图片上传暂未开放：对象存储尚未开通，可直接提交不含图片的内容" },
      { status: 503 },
    );
  }

  await env.BUCKET.put(key, file.stream(), {
    httpMetadata: { contentType: file.type },
  });

  return json({ ok: true, key });
}

export async function loader() {
  return new Response("Method Not Allowed", { status: 405, headers: { Allow: "POST" } });
}
