import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "@remix-run/cloudflare";
import { json, redirect } from "@remix-run/cloudflare";
import { Form, Link, useActionData, useLoaderData, useNavigation } from "@remix-run/react";
import { getCurrentUser, requireUser } from "~/lib/auth.server";
import { formatTime } from "~/lib/format";
import { newId, nowSec } from "~/lib/ids";

export const meta: MetaFunction<typeof loader> = ({ data }) => [
  { title: data ? `${data.figure.name} · 鸭脖避吃榜` : "避吃详情 · 鸭脖专栏" },
];

interface FigureDetail {
  id: string;
  name: string;
  intro: string;
  photo_key: string | null;
  created_at: number;
  created_by_name: string;
}

interface ReviewRow {
  id: string;
  score: number;
  content: string | null;
  created_at: number;
  nickname: string;
  user_id: string;
}

export async function loader({ request, params, context }: LoaderFunctionArgs) {
  const env = context.env;
  const id = params.id as string;

  const figure = await env.DB.prepare(
    `SELECT f.id,f.name,f.intro,f.photo_key,f.created_at,u.nickname AS created_by_name
     FROM figures f JOIN users u ON u.id=f.created_by
     WHERE f.id=? AND f.status='published'`
  )
    .bind(id)
    .first<FigureDetail>();

  if (!figure) throw new Response("对象不存在", { status: 404 });

  const user = await getCurrentUser(request, env);

  const [agg, mine, reviewsRes] = await Promise.all([
    env.DB.prepare(`SELECT IFNULL(AVG(score),0) AS avg, COUNT(*) AS cnt FROM figure_reviews WHERE figure_id=?`)
      .bind(id)
      .first<{ avg: number; cnt: number }>(),
    user
      ? env.DB.prepare(`SELECT score, content FROM figure_reviews WHERE figure_id=? AND user_id=?`)
          .bind(id, user.id)
          .first<{ score: number; content: string | null }>()
      : Promise.resolve(null),
    env.DB.prepare(
      `SELECT r.id,r.score,r.content,r.created_at,u.nickname,r.user_id
       FROM figure_reviews r JOIN users u ON u.id=r.user_id
       WHERE r.figure_id=?
       ORDER BY r.created_at DESC LIMIT 100`
    )
      .bind(id)
      .all<ReviewRow>(),
  ]);

  return json({
    figure,
    user,
    avg: Number(agg?.avg ?? 0),
    cnt: agg?.cnt ?? 0,
    myScore: mine?.score ?? null,
    myContent: mine?.content ?? null,
    reviews: reviewsRes.results ?? [],
  });
}

export async function action({ request, params, context }: ActionFunctionArgs) {
  const env = context.env;
  const id = params.id as string;
  const user = await requireUser(request, env);
  const form = await request.formData();
  const intent = String(form.get("intent") ?? "");

  const exists = await env.DB.prepare(`SELECT id FROM figures WHERE id=? AND status='published'`)
    .bind(id)
    .first<{ id: string }>();
  if (!exists) return json({ error: "对象不存在" }, { status: 404 });

  if (intent === "review") {
    const score = Number(form.get("score"));
    const content = String(form.get("content") ?? "").trim();

    if (!Number.isInteger(score) || score < 1 || score > 10) {
      return json({ error: "分数需为 1–10 的整数" }, { status: 400 });
    }
    if (content.length > 500) return json({ error: "评价最多 500 个字符" }, { status: 400 });

    await env.DB.prepare(
      `INSERT INTO figure_reviews (id,figure_id,user_id,score,content,created_at,updated_at)
       VALUES (?,?,?,?,?,?,?)
       ON CONFLICT(figure_id,user_id) DO UPDATE SET
         score=excluded.score, content=excluded.content, updated_at=excluded.updated_at`
    )
      .bind(newId(), id, user.id, score, content || null, nowSec(), nowSec())
      .run();

    return redirect(`/roast/${id}`);
  }

  return json({ error: "未知操作" }, { status: 400 });
}

export default function RoastDetail() {
  const { figure, user, avg, cnt, myScore, myContent, reviews } = useLoaderData<typeof loader>();
  const data = useActionData<{ error?: string }>();
  const nav = useNavigation();
  const busy = nav.state !== "idle";

  return (
    <>
      <p className="muted">
        <Link to="/roast">← 返回避吃榜</Link>
      </p>

      <article className="detail">
        <h1 className="detail-title">{figure.name}</h1>
        <div className="detail-meta">
          <span className="badge">避雷 {avg.toFixed(1)}</span>
          <span className="muted">{cnt} 人评</span>
          <span>{figure.created_by_name}</span>
          <span>{formatTime(figure.created_at)}</span>
        </div>

        {figure.photo_key ? (
          <img src={`/media/${figure.photo_key}`} alt={figure.name} style={{ marginBottom: 16, borderRadius: 12 }} />
        ) : null}

        <div className="prose">{figure.intro}</div>

        <div className="disclaimer">
          本栏目为社区用户主观评价，不代表平台立场；禁止发布真实身份信息、侮辱诽谤内容，违规内容将被删除。
        </div>
      </article>

      <section className="score-band">
        <div className="score-row">
          <span className="score-big">{avg.toFixed(1)}</span>
          <span className="muted">避雷指数（1–10） · {cnt} 人参与</span>
        </div>
        {!user ? (
          <span className="muted">
            <Link to={`/auth/login?next=/roast/${figure.id}`}>登录</Link> 后可以打分
          </span>
        ) : null}
      </section>

      {data?.error ? <div className="error">{data.error}</div> : null}

      {user ? (
        <Form method="post" className="form" style={{ marginBottom: 24 }}>
          <input type="hidden" name="intent" value="review" />
          <h3>我的评价</h3>
          <div className="field">
            <label>分数（1 分好吃，10 分劝退）</label>
            <div className="score-grid">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                <label key={n} className="tab" style={{ cursor: "pointer" }}>
                  <input type="radio" name="score" value={n} defaultChecked={myScore === n} required style={{ marginRight: 4 }} />
                  {n}
                </label>
              ))}
            </div>
          </div>
          <div className="field">
            <label htmlFor="content">评价（可不填）</label>
            <textarea id="content" name="content" rows={4} maxLength={500} defaultValue={myContent ?? ""} placeholder="说说具体哪里不行，最多 500 字" />
          </div>
          <div className="form-actions">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? "提交中…" : myScore ? "更新我的评价" : "提交评价"}
            </button>
          </div>
        </Form>
      ) : (
        <p className="muted">
          <Link to={`/auth/login?next=/roast/${figure.id}`}>登录</Link> 后参与评价。
        </p>
      )}

      <hr className="divider" />

      <h2>大家的评价（{reviews.length}）</h2>
      {reviews.length === 0 ? (
        <p className="muted">还没有人评价，等你第一个。</p>
      ) : (
        <ul className="deal-list">
          {reviews.map((r) => (
            <li key={r.id} className="deal">
              <div className="deal-main">
                <strong>{r.nickname}</strong>
                <span className="badge">{r.score} 分</span>
                <span className="muted">{formatTime(r.created_at)}</span>
              </div>
              {r.content ? <p className="comment-body">{r.content}</p> : null}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
