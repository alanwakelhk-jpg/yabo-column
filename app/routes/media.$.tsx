import type { LoaderFunctionArgs } from "@remix-run/cloudflare";

export async function loader({ params, context }: LoaderFunctionArgs) {
  const key = params["*"] ?? "";
  const bucket = context.env.BUCKET;

  if (!key || !bucket) {
    return new Response("Not Found", { status: 404 });
  }

  const obj = await bucket.get(key);
  if (!obj) return new Response("Not Found", { status: 404 });

  const headers = new Headers();
  headers.set("Content-Type", obj.httpMetadata?.contentType ?? "application/octet-stream");
  headers.set("Cache-Control", "public, max-age=31536000, immutable");
  if (obj.httpEtag) headers.set("ETag", obj.httpEtag);

  return new Response(obj.body, { headers });
}
