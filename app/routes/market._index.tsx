import type { LoaderFunctionArgs, MetaFunction } from "@remix-run/cloudflare";
import { json } from "@remix-run/cloudflare";
import { Link, useLoaderData } from "@remix-run/react";
import { CATEGORY_LABEL, COND_LABEL, formatTime, safeJsonParse } from "~/lib/format";

export const meta: MetaFunction = () => [
  { title: "鸭脖闲置 · 鸭脖专栏" },
  { name: "description", content: "鸭脖闲置：发布和浏览闲置物品，约时间地点当面交易。" },
];

const CATS = [
  { value: "", label: "全部" },
  { value: "digital", label: "数码电子" },
  { value: "book", label: "书本文具" },
  { value: "daily", label: "生活日用" },
  { value: "sports", label: "运动户外" },
  { value: "other", label: "其他" },
];

interface ItemRow {
  id: string;
  title: string;
  images: string;
  category: string;
  cond: string;
  price_hint: number | null;
  created_at: number;
  nickname: string;
}

export async function loader({ request, context }: LoaderFunctionArgs) {
  const url = new URL(request.url);
  const category = url.searchParams.get("category") ?? "";
  const safeCategory = CATEGORY_LABEL[category] ? category : "";

  const { results } = await context.env.DB.prepare(
    `SELECT i.id,i.title,i.images,i.category,i.cond,i.price_hint,i.created_at,u.nickname
     FROM items i JOIN users u ON u.id = i.seller_id
     WHERE i.status='active' AND (?='' OR i.category=?)
     ORDER BY i.created_at DESC LIMIT 60`
  )
    .bind(safeCategory, safeCategory)
    .all<ItemRow>();

  const items = (results ?? []).map((r) => ({
    id: r.id,
    title: r.title,
    thumb: safeJsonParse<string[]>(r.images, [])[0] ?? null,
    category: r.category,
    cond: r.cond,
    price: r.price_hint,
    created_at: r.created_at,
    nickname: r.nickname,
  }));

  return json({ items, category: safeCategory });
}

export default function MarketIndex() {
  const { items, category } = useLoaderData<typeof loader>();

  return (
    <>
      <div className="toolbar">
        <div>
          <h1 className="mt0">鸭脖闲置</h1>
          <p className="muted mb0">发布闲置、约时间地点当面交易。平台不参与交易、不提供支付。</p>
        </div>
        <Link to="/market/new" className="btn btn-primary">发布闲置</Link>
      </div>

      <div className="tabbar">
        {CATS.map((c) => (
          <Link
            key={c.value || "all"}
            to={c.value ? `/market?category=${c.value}` : "/market"}
            className={category === c.value ? "tab active" : "tab"}
          >
            {c.label}
          </Link>
        ))}
      </div>

      <hr className="divider" />

      {items.length === 0 ? (
        <div className="empty">
          <h2>这个分类还没有闲置</h2>
          <p>
            去 <Link to="/market/new">发布一件</Link> 吧。
          </p>
        </div>
      ) : (
        <div className="grid">
          {items.map((it) => (
            <Link key={it.id} to={`/market/${it.id}`} className="item-card">
              {it.thumb ? (
                <img className="item-thumb" src={`/media/${it.thumb}`} alt={it.title} loading="lazy" />
              ) : (
                <div className="item-thumb noimg">暂无图片</div>
              )}
              <div className="item-body">
                <h3 className="item-title">{it.title}</h3>
                <div className="item-meta">
                  <span className="tag">{CATEGORY_LABEL[it.category] ?? it.category}</span>
                  <span className="tag">{COND_LABEL[it.cond] ?? it.cond}</span>
                  {it.price !== null && it.price !== undefined ? (
                    <span className="price">
                      ¥{it.price}
                      <small>参考价</small>
                    </span>
                  ) : null}
                </div>
                <div className="item-meta">
                  <span>{it.nickname}</span>
                  <span>{formatTime(it.created_at)}</span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
