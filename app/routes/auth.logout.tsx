import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/cloudflare";
import { redirect } from "@remix-run/cloudflare";
import { CLEAR_COOKIE, destroySession } from "~/lib/auth.server";

export async function loader(_args: LoaderFunctionArgs) {
  throw redirect("/");
}

export async function action({ request, context }: ActionFunctionArgs) {
  await destroySession(request, context.env);
  return redirect("/", { headers: { "Set-Cookie": CLEAR_COOKIE } });
}
