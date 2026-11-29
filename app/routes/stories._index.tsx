import type { LoaderFunctionArgs, MetaFunction } from "@remix-run/cloudflare";
import { json } from "@remix-run/cloudflare";
import { Link, useLoaderData } from "@remix-run/react";
import { formatTime } from "~/lib/format";
import { topStories } from "~/lib/rank.server";

export const meta: MetaFunction = () => [
  { title: "鸭脖奇闻趣事 · 鸭脖专栏" },
  { name: "description", content: "鸭脖奇闻趣事：记录身边离谱又好笑的事，评分最高的挂榜。" },
];

interface StoryRow {
  id: string;
  title: string;
  content: string;
  created_at: number;
  nickname: string;
  avg_score: number;
  cnt: number;
  comment_cnt: number;
}

export async function loader({ context }: LoaderFunctionArgs) {
  const env = context.env;

  const [listRes, pinned] = await Promise.all([
    env.DB.prepare(
      `SELECT s.id,s.title,s.content,s.created_at,u.nickname,
              IFNULL(AVG(r.score),0) AS avg_score,
              COUNT(DISTINCT r.user_id) AS cnt,
              (SELECT COUNT(*) FROM story_comments c WHERE c.story_id=s.id AND c.status='visible') AS comment_cnt
       FROM stories s JOIN users u ON u.id=s.author_id
       LEFT JOIN story_ratings r ON r.story_id=s.id
       WHERE s.status='published'
       GROUP BY s.id ORDER BY s.created_at DESC LIMIT 30`
    ).all<StoryRow>(),
    topStories(env, 3),
  ]);

  return json({ stories: listRes.results ?? [], pinned });
}

export default function StoriesIndex() {
  const { stories, pinned } = useLoaderData<typeof loader>();

  return (
    <>
      <div className="toolbar">
        <div>
          <h1 className="mt0">鸭脖奇闻趣事</h1>
          <p className="muted mb0">身边离谱又好笑的事，写下来，让别人也笑一会儿。</p>
        </div>
        <Link to="/stories/new" className="btn btn-primary">写一件奇闻</Link>
      </div>

      {pinned.length > 0 ? (
        <section className="pinned">
          <div className="section-head">
            <h2>评分榜 Top 3</h2>
            <span className="muted">按评分加权排名</span>
          </div>
          <div className="pinned-grid">
            {pinned.map((p) => (
              <Link key={p.id} to={`/stories/${p.id}`} className="pin-card">
                <span className="badge">Top {p.rank}</span>
                <span className="pin-title">{p.title}</span>
                <span className="muted">{Number(p.avg).toFixed(1)} 分 · {p.cnt} 人评分</span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {stories.length === 0 ? (
        <div className="empty">
          <h2>还没有奇闻</h2>
          <p>
            去 <Link to="/stories/new">写第一件</Link> 吧。
          </p>
        </div>
      ) : (
        <ul className="deal-list">
          {stories.map((s) => (
            <li key={s.id} className="deal">
              <div className="deal-main">
                <Link to={`/stories/${s.id}`}>
                  <strong>{s.title}</strong>
                </Link>
                <span className="badge">{Number(s.avg_score).toFixed(1)} 分</span>
                <span className="muted">{s.cnt} 人评分 · {s.comment_cnt} 条评论</span>
              </div>
              <p className="comment-body">{s.content.slice(0, 120)}{s.content.length > 120 ? "…" : ""}</p>
              <div className="muted">
                {s.nickname} · {formatTime(s.created_at)}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
