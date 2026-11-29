import type { LoaderFunctionArgs, MetaFunction } from "@remix-run/cloudflare";
import { json } from "@remix-run/cloudflare";
import { Link, useLoaderData } from "@remix-run/react";
import Podium from "~/components/Podium";
import { topFigures, topStories } from "~/lib/rank.server";
import { CATEGORY_LABEL, COND_LABEL, formatTime, safeJsonParse } from "~/lib/format";

export const meta: MetaFunction = () => [
  { title: "鸭脖专栏 · 闲置 / 奇闻趣事 / 避吃榜" },
  { name: "description", content: "鸭脖专栏：一个只有三件事的社区——卖闲置、讲奇闻、避雷吃东西。" },
];

interface ItemRow {
  id: string;
  title: string;
  images: string;
  category: string;
  cond: string;
  price_hint: number | null;
  created_at: number;
}

interface StoryRow {
  id: string;
  title: string;
  created_at: number;
  nickname: string;
  avg_score: number;
  cnt: number;
}

export async function loader({ context }: LoaderFunctionArgs) {
  const env = context.env;

  const [itemsRes, storiesRes, storyTop, figureTop] = await Promise.all([
    env.DB.prepare(
      `SELECT id,title,images,category,cond,price_hint,created_at
       FROM items WHERE status='active' ORDER BY created_at DESC LIMIT 6`
    ).all<ItemRow>(),
    env.DB.prepare(
      `SELECT s.id,s.title,s.created_at,u.nickname,
              IFNULL(AVG(r.score),0) AS avg_score, COUNT(r.user_id) AS cnt
       FROM stories s JOIN users u ON u.id=s.author_id
       LEFT JOIN story_ratings r ON r.story_id=s.id
       WHERE s.status='published'
       GROUP BY s.id ORDER BY s.created_at DESC LIMIT 6`
    ).all<StoryRow>(),
    topStories(env, 3),
    topFigures(env, 3),
  ]);

  const latestItems = (itemsRes.results ?? []).map((r) => ({
    id: r.id,
    title: r.title,
    thumb: safeJsonParse<string[]>(r.images, [])[0] ?? null,
    category: r.category,
    cond: r.cond,
    price: r.price_hint,
    created_at: r.created_at,
  }));

  return json({
    latestItems,
    latestStories: storiesRes.results ?? [],
    storyTop,
    figureTop,
  });
}

export default function Index() {
  const { latestItems, latestStories, storyTop, figureTop } = useLoaderData<typeof loader>();

  return (
    <>
      <section className="hero">
        <h1>鸭脖专栏</h1>
        <p className="lead">
          一个只有三件事的社区：把闲置卖出去、把奇闻讲出来、把难吃的东西标出来。
        </p>
        <div className="cta-row">
          <Link to="/market" className="btn btn-primary">逛闲置</Link>
          <Link to="/stories" className="btn btn-ghost">看奇闻</Link>
        </div>
      </section>

      <section className="section">
        <div className="grid">
          <Link to="/market" className="entry-card">
            <span className="entry-icon">📦</span>
            <h3>鸭脖闲置</h3>
            <p>发布闲置物品，约时间地点当面交易，平台不参与交易。</p>
          </Link>
          <Link to="/stories" className="entry-card">
            <span className="entry-icon">📖</span>
            <h3>鸭脖奇闻趣事</h3>
            <p>记录身边离谱又好笑的事，评分最高的会挂到榜单上。</p>
          </Link>
          <Link to="/roast" className="entry-card">
            <span className="entry-icon">🍗</span>
            <h3>鸭脖避吃榜</h3>
            <p>吃过才知道有多雷，社区共同打分，避雷指数越高越靠前。</p>
          </Link>
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <h2>奇闻 Top3</h2>
          <Link to="/stories" className="more">全部奇闻 →</Link>
        </div>
        {storyTop.length === 0 ? (
          <div className="empty">还没有上榜的奇闻，去分享第一件事。</div>
        ) : (
          <div className="top3">
            {storyTop.map((s) => (
              <Link key={s.id} to={`/stories/${s.id}`} className="top3-card">
                <span className="badge">Top {s.rank}</span>
                <span className="t">{s.title}</span>
                <span className="muted">
                  {Number(s.avg).toFixed(1)} 分 · {s.cnt} 人评分
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="section">
        <div className="section-head">
          <h2>避吃榜</h2>
          <Link to="/roast" className="more">进入榜单 →</Link>
        </div>
        <Podium rows={figureTop.map((f) => ({ id: f.id, title: f.title, avg: Number(f.avg), cnt: f.cnt }))} />
      </section>

      <section className="section">
        <div className="section-head">
          <h2>最新闲置</h2>
          <Link to="/market" className="more">全部闲置 →</Link>
        </div>
        {latestItems.length === 0 ? (
          <div className="empty">还没有闲置，去发布第一件。</div>
        ) : (
          <div className="grid">
            {latestItems.map((it) => (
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
                    <span>{formatTime(it.created_at)}</span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="section">
        <div className="section-head">
          <h2>最新奇闻</h2>
          <Link to="/stories" className="more">全部奇闻 →</Link>
        </div>
        {latestStories.length === 0 ? (
          <div className="empty">还没有故事，来写第一段。</div>
        ) : (
          <ul className="deal-list">
            {latestStories.map((s) => (
              <li key={s.id} className="deal">
                <div className="deal-main">
                  <Link to={`/stories/${s.id}`}>
                    <strong>{s.title}</strong>
                  </Link>
                  <span className="badge gray">{Number(s.avg_score).toFixed(1)} 分</span>
                  <span className="muted">{s.cnt} 人评分</span>
                </div>
                <div className="muted">
                  {s.nickname} · {formatTime(s.created_at)}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="disclaimer">
        本站仅提供信息发布与沟通渠道，不参与任何交易、不提供支付功能；避吃榜为社区用户主观评价，不代表平台立场。
      </div>
    </>
  );
}
