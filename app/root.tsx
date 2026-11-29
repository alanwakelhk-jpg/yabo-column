import type { LinksFunction, LoaderFunctionArgs } from "@remix-run/cloudflare";
import { json } from "@remix-run/cloudflare";
import { Links, Meta, Outlet, Scripts, ScrollRestoration, useLoaderData } from "@remix-run/react";
import Layout from "~/components/Layout";
import { getCurrentUser } from "~/lib/auth.server";

export const links: LinksFunction = () => [{ rel: "stylesheet", href: "/app.css" }];

export async function loader({ request, context }: LoaderFunctionArgs) {
  const user = await getCurrentUser(request, context.env);
  return json({ user });
}

export default function App() {
  const { user } = useLoaderData<typeof loader>();
  return (
    <html lang="zh-CN">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>鸭脖专栏</title>
        <Meta />
        <Links />
      </head>
      <body>
        <Layout user={user}>
          <Outlet />
        </Layout>
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export function ErrorBoundary() {
  return (
    <html lang="zh-CN">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>出错了 · 鸭脖专栏</title>
        <Links />
      </head>
      <body>
        <main className="container">
          <div className="empty">
            <h2>页面走丢了</h2>
            <p>
              返回 <a href="/">首页</a> 继续逛。
            </p>
          </div>
        </main>
      </body>
    </html>
  );
}
