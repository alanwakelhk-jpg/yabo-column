import type { LoaderFunctionArgs } from "@remix-run/cloudflare";

function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export async function loader({ params, context }: LoaderFunctionArgs) {
  const key = params["*"] ?? "";
  const env = context.env;

  if (!key) {
    return new Response("Not Found", { status: 404 });
  }

  const headers = new Headers();
  headers.set("Cache-Control", "public, max-age=31536000, immutable");

  // 优先 R2
  if (env.BUCKET) {
    const obj = await env.BUCKET.get(key);
    if (obj) {
      headers.set("Content-Type", obj.httpMetadata?.contentType ?? "application/octet-stream");
      if (obj.httpEtag) headers.set("ETag", obj.httpEtag);
      return new Response(obj.body, { headers });
    }
  }

  // 兜底 D1
  const row = await env.DB.prepare("SELECT mime, data FROM media WHERE key = ?")
    .bind(key)
    .first<{ mime: string; data: string }>();

  if (!row) return new Response("Not Found", { status: 404 });

  headers.set("Content-Type", row.mime || "application/octet-stream");
  headers.set("Content-Length", String(Math.ceil((row.data.length * 3) / 4)));
  return new Response(fromBase64(row.data), { headers });
}
