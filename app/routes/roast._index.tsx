import type { LoaderFunctionArgs, MetaFunction } from "@remix-run/cloudflare";
import { json } from "@remix-run/cloudflare";
import { Link, useLoaderData } from "@remix-run/react";
import Podium from "~/components/Podium";
import { formatTime } from "~/lib/format";

export const meta: MetaFunction = () => [
  { title: "鸭脖避吃榜 · 鸭脖专栏" },
  { name: "description", content: "鸭脖避吃榜：社区共同打分，避雷指数越高越靠前。" },
];

interface FigureRow {
  id: string;
  name: string;
  intro: string;
  photo_key: string | null;
  created_at: number;
  created_by_name: string;
  avg_score: number;
  cnt: number;
}

export async function loader({ context }: LoaderFunctionArgs) {
  const { results } = await context.env.DB.prepare(
    `SELECT f.id,f.name,f.intro,f.photo_key,f.created_at,u.nickname AS created_by_name,
            IFNULL(AVG(r.score),0) AS avg_score, COUNT(r.user_id) AS cnt
     FROM figures f JOIN users u ON u.id=f.created_by
     LEFT JOIN figure_reviews r ON r.figure_id=f.id
     WHERE f.status='published'
     GROUP BY f.id
     ORDER BY avg_score DESC, cnt DESC, f.created_at DESC
     LIMIT 60`
  ).all<FigureRow>();

  return json({ figures: results ?? [] });
}

export default function RoastIndex() {
  const { figures } = useLoaderData<typeof loader>();
  const top3 = figures.slice(0, 3).map((f) => ({
    id: f.id,
    title: f.name,
    avg: Number(f.avg_score),
    cnt: f.cnt,
  }));

  return (
    <>
      <div className="toolbar">
        <div>
          <h1 className="mt0">鸭脖避吃榜</h1>
          <p className="muted mb0">吃过才知道有多雷。分数越高，越建议绕开。</p>
        </div>
        <Link to="/roast/new" className="btn btn-primary">添加一个</Link>
      </div>

      <Podium rows={top3} />

      <div className="disclaimer">
        本栏目为社区用户主观评价，不代表平台立场；禁止发布真实身份信息、侮辱诽谤内容，违规内容将被删除。
      </div>

      <hr className="divider" />

      {figures.length === 0 ? (
        <div className="empty">
          <h2>榜单还是空的</h2>
          <p>
            去 <Link to="/roast/new">添加第一个</Link> 吧。
          </p>
        </div>
      ) : (
        <div className="grid">
          {figures.map((f) => (
            <Link key={f.id} to={`/roast/${f.id}`} className="item-card">
              {f.photo_key ? (
                <img className="item-thumb" src={`/media/${f.photo_key}`} alt={f.name} loading="lazy" />
              ) : (
                <div className="item-thumb noimg">{f.name.slice(0, 1)}</div>
              )}
              <div className="item-body">
                <h3 className="item-title">{f.name}</h3>
                <div className="item-meta">
                  <span className="badge">避雷 {Number(f.avg_score).toFixed(1)}</span>
                  <span className="muted">{f.cnt} 人评</span>
                </div>
                <p className="muted" style={{ margin: 0 }}>
                  {f.intro.slice(0, 60)}
                  {f.intro.length > 60 ? "…" : ""}
                </p>
                <div className="muted">
                  {f.created_by_name} · {formatTime(f.created_at)}
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
