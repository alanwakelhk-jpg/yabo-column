import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "@remix-run/cloudflare";
import { json, redirect } from "@remix-run/cloudflare";
import { Form, Link, useActionData, useLoaderData, useNavigation } from "@remix-run/react";
import { getCurrentUser, requireUser } from "~/lib/auth.server";
import { CATEGORY_LABEL, COND_LABEL, DEAL_STATUS_LABEL, formatTime, safeJsonParse } from "~/lib/format";
import { newId, nowSec } from "~/lib/ids";

export const meta: MetaFunction<typeof loader> = ({ data }) => [
  { title: data ? `${data.item.title} · 鸭脖闲置` : "闲置详情 · 鸭脖专栏" },
];

interface ItemDetail {
  id: string;
  seller_id: string;
  title: string;
  description: string;
  category: string;
  cond: string;
  price_hint: number | null;
  images: string;
  trade_city: string | null;
  status: string;
  created_at: number;
  nickname: string;
}

interface DealRow {
  id: string;
  buyer_id: string;
  buyer_name: string;
  meet_at: number | null;
  meet_place: string | null;
  message: string | null;
  status: string;
  created_at: number;
}

export async function loader({ request, params, context }: LoaderFunctionArgs) {
  const env = context.env;
  const id = params.id as string;

  const item = await env.DB.prepare(
    `SELECT i.id,i.seller_id,i.title,i.description,i.category,i.cond,i.price_hint,i.images,
            i.trade_city,i.status,i.created_at,u.nickname
     FROM items i JOIN users u ON u.id = i.seller_id WHERE i.id=?`
  )
    .bind(id)
    .first<ItemDetail>();

  if (!item) throw new Response("闲置不存在", { status: 404 });

  const user = await getCurrentUser(request, env);
  let deals: DealRow[] = [];

  if (user && (user.id === item.seller_id || user.id)) {
    const { results } = await env.DB.prepare(
      `SELECT d.id,d.buyer_id,u.nickname AS buyer_name,d.meet_at,d.meet_place,d.message,
              d.status,d.created_at
       FROM item_deals d JOIN users u ON u.id = d.buyer_id
       WHERE d.item_id=? AND (? = d.seller_id OR d.buyer_id = ?)
       ORDER BY d.created_at DESC`
    )
      .bind(id, user.id, user.id)
      .all<DealRow>();
    deals = results ?? [];
  }

  return json({
    item: { ...item, imageKeys: safeJsonParse<string[]>(item.images, []) },
    deals,
    user,
    isSeller: !!user && user.id === item.seller_id,
  });
}

function parseMeetAt(raw: string): number | null {
  if (!raw) return null;
  const ms = Date.parse(raw);
  if (Number.isNaN(ms)) return null;
  return Math.floor(ms / 1000);
}

export async function action({ request, params, context }: ActionFunctionArgs) {
  const env = context.env;
  const id = params.id as string;
  const user = await requireUser(request, env);
  const form = await request.formData();
  const intent = String(form.get("intent") ?? "");

  const item = await env.DB.prepare(`SELECT id,seller_id,status FROM items WHERE id=?`)
    .bind(id)
    .first<{ id: string; seller_id: string; status: string }>();
  if (!item) return json({ error: "闲置不存在" }, { status: 404 });

  if (intent === "create-deal") {
    if (item.seller_id === user.id) return json({ error: "不能约见自己发布的东西" }, { status: 400 });
    if (item.status !== "active") return json({ error: "该闲置已不在售" }, { status: 400 });

    const meetPlace = String(form.get("meet_place") ?? "").trim();
    const meetAtRaw = String(form.get("meet_at") ?? "").trim();
    const message = String(form.get("message") ?? "").trim();

    if (meetPlace.length < 2 || meetPlace.length > 80) {
      return json({ error: "约见地点需为 2–80 个字符" }, { status: 400 });
    }
    const meetAt = parseMeetAt(meetAtRaw);
    if (meetAt === null) return json({ error: "请选择合法的约见时间" }, { status: 400 });
    if (meetAt < nowSec() + 600) return json({ error: "约见时间需晚于当前时间 10 分钟" }, { status: 400 });
    if (message.length > 300) return json({ error: "留言最多 300 个字符" }, { status: 400 });

    const existing = await env.DB.prepare(
      `SELECT id FROM item_deals WHERE item_id=? AND buyer_id=? AND status IN ('pending','accepted')`
    )
      .bind(id, user.id)
      .first<{ id: string }>();
    if (existing) return json({ error: "你已有一条进行中的约见，请先等待卖家回应" }, { status: 400 });

    await env.DB.prepare(
      `INSERT INTO item_deals (id,item_id,buyer_id,seller_id,meet_at,meet_place,message,status,created_at,updated_at)
       VALUES (?,?,?,?,?,?,?,'pending',?,?)`
    )
      .bind(newId(), id, user.id, item.seller_id, meetAt, meetPlace, message || null, nowSec(), nowSec())
      .run();

    return redirect(`/market/${id}`);
  }

  if (intent === "accept-deal" || intent === "decline-deal") {
    if (item.seller_id !== user.id) return json({ error: "只有卖家可以处理约见" }, { status: 403 });
    const dealId = String(form.get("deal_id") ?? "");
    const next = intent === "accept-deal" ? "accepted" : "declined";
    await env.DB.prepare(
      `UPDATE item_deals SET status=?, updated_at=? WHERE id=? AND item_id=? AND seller_id=?`
    )
      .bind(next, nowSec(), dealId, id, user.id)
      .run();
    return redirect(`/market/${id}`);
  }

  if (intent === "mark-sold") {
    if (item.seller_id !== user.id) return json({ error: "只有卖家可以标记售出" }, { status: 403 });
    await env.DB.prepare(`UPDATE items SET status='sold', updated_at=? WHERE id=? AND seller_id=?`)
      .bind(nowSec(), id, user.id)
      .run();
    return redirect(`/market/${id}`);
  }

  return json({ error: "未知操作" }, { status: 400 });
}

export default function MarketDetail() {
  const { item, deals, user, isSeller } = useLoaderData<typeof loader>();
  const data = useActionData<{ error?: string }>();
  const nav = useNavigation();
  const busy = nav.state !== "idle";

  const isActive = item.status === "active";

  return (
    <>
      <p className="muted">
        <Link to="/market">← 返回闲置列表</Link>
      </p>

      <article className="detail">
        <h1 className="detail-title">{item.title}</h1>
        <div className="detail-meta">
          <span className="badge">{CATEGORY_LABEL[item.category] ?? item.category}</span>
          <span className="tag">{COND_LABEL[item.cond] ?? item.cond}</span>
          {item.status === "sold" ? <span className="badge gray">已售出</span> : <span className="badge ok">在售</span>}
          {item.price_hint !== null ? <span className="price">¥{item.price_hint}<small>参考价</small></span> : null}
          <span>{item.nickname}</span>
          <span>{formatTime(item.created_at)}</span>
          {item.trade_city ? <span>{item.trade_city}</span> : null}
        </div>

        {item.imageKeys.length > 0 ? (
          <div className="gallery">
            {item.imageKeys.map((k) => (
              <img key={k} src={`/media/${k}`} alt={item.title} loading="lazy" />
            ))}
          </div>
        ) : null}

        <div className="prose">{item.description}</div>

        <div className="disclaimer">
          本平台仅提供信息发布与沟通渠道，不参与任何交易、不提供支付功能，交易风险由双方自行承担。
        </div>

        {isSeller && isActive ? (
          <Form method="post">
            <input type="hidden" name="intent" value="mark-sold" />
            <button type="submit" className="btn btn-ghost" disabled={busy}>标记为已售出</button>
          </Form>
        ) : null}
      </article>

      <hr className="divider" />

      <h2>约见记录</h2>
      {data?.error ? <div className="error">{data.error}</div> : null}

      {!user ? (
        <p className="muted">
          想约看？先 <Link to={`/auth/login?next=/market/${item.id}`}>登录</Link>。
        </p>
      ) : !isSeller && isActive ? (
        <Form method="post" className="form">
          <input type="hidden" name="intent" value="create-deal" />
          <h3>我要约见</h3>
          <div className="field">
            <label htmlFor="meet_at">期望时间</label>
            <input id="meet_at" name="meet_at" type="datetime-local" required />
          </div>
          <div className="field">
            <label htmlFor="meet_place">见面地点</label>
            <input id="meet_place" name="meet_place" type="text" minLength={2} maxLength={80} required placeholder="例如：三食堂门口" />
          </div>
          <div className="field">
            <label htmlFor="message">留言（可不填）</label>
            <textarea id="message" name="message" rows={3} maxLength={300} placeholder="说明你想确认的细节" />
          </div>
          <div className="form-actions">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? "提交中…" : "发出约见"}
            </button>
          </div>
        </Form>
      ) : null}

      {deals.length > 0 ? (
        <ul className="deal-list">
          {deals.map((d) => (
            <li key={d.id} className="deal">
              <div className="deal-main">
                <strong>{d.buyer_name}</strong>
                <span className="badge gray">{DEAL_STATUS_LABEL[d.status] ?? d.status}</span>
                <span className="muted">{formatTime(d.created_at)}</span>
              </div>
              <div className="muted">
                时间：{d.meet_at ? formatTime(d.meet_at) : "未定"} · 地点：{d.meet_place ?? "未定"}
              </div>
              {d.message ? <div className="prose">{d.message}</div> : null}
              {isSeller && d.status === "pending" ? (
                <div className="deal-actions">
                  <Form method="post">
                    <input type="hidden" name="intent" value="accept-deal" />
                    <input type="hidden" name="deal_id" value={d.id} />
                    <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>接受</button>
                  </Form>
                  <Form method="post">
                    <input type="hidden" name="intent" value="decline-deal" />
                    <input type="hidden" name="deal_id" value={d.id} />
                    <button type="submit" className="btn btn-ghost btn-sm" disabled={busy}>拒绝</button>
                  </Form>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">还没有约见记录。</p>
      )}
    </>
  );
}
