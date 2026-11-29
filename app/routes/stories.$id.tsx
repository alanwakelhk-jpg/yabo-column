import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "@remix-run/cloudflare";
import { json, redirect } from "@remix-run/cloudflare";
import { Form, Link, useActionData, useLoaderData, useNavigation } from "@remix-run/react";
import CommentTree from "~/components/CommentTree";
import { addComment, countComments, getCommentTree } from "~/lib/comment.server";
import { formatTime } from "~/lib/format";
import { getCurrentUser, requireUser } from "~/lib/auth.server";
import { nowSec } from "~/lib/ids";

export const meta: MetaFunction<typeof loader> = ({ data }) => [
  { title: data ? `${data.story.title} · 鸭脖奇闻趣事` : "奇闻详情 · 鸭脖专栏" },
];

interface StoryDetail {
  id: string;
  author_id: string;
  title: string;
  content: string;
  cover_key: string | null;
  created_at: number;
  nickname: string;
}

export async function loader({ request, params, context }: LoaderFunctionArgs) {
  const env = context.env;
  const id = params.id as string;

  const story = await env.DB.prepare(
    `SELECT s.id,s.author_id,s.title,s.content,s.cover_key,s.created_at,u.nickname
     FROM stories s JOIN users u ON u.id=s.author_id
     WHERE s.id=? AND s.status='published'`
  )
    .bind(id)
    .first<StoryDetail>();

  if (!story) throw new Response("奇闻不存在", { status: 404 });

  const user = await getCurrentUser(request, env);

  const [agg, mine, comments, commentCount] = await Promise.all([
    env.DB.prepare(
      `SELECT IFNULL(AVG(score),0) AS avg, COUNT(*) AS cnt FROM story_ratings WHERE story_id=?`
    )
      .bind(id)
      .first<{ avg: number; cnt: number }>(),
    user
      ? env.DB.prepare(`SELECT score FROM story_ratings WHERE story_id=? AND user_id=?`)
          .bind(id, user.id)
          .first<{ score: number }>()
      : Promise.resolve(null),
    getCommentTree(env, id),
    countComments(env, id),
  ]);

  return json({
    story,
    user,
    avg: Number(agg?.avg ?? 0),
    cnt: agg?.cnt ?? 0,
    myScore: mine?.score ?? null,
    comments,
    commentCount,
  });
}

export async function action({ request, params, context }: ActionFunctionArgs) {
  const env = context.env;
  const id = params.id as string;
  const user = await requireUser(request, env);
  const form = await request.formData();
  const intent = String(form.get("intent") ?? "");

  const exists = await env.DB.prepare(`SELECT id FROM stories WHERE id=? AND status='published'`)
    .bind(id)
    .first<{ id: string }>();
  if (!exists) return json({ error: "奇闻不存在" }, { status: 404 });

  if (intent === "rate") {
    const score = Number(form.get("score"));
    if (!Number.isInteger(score) || score < 1 || score > 5) {
      return json({ error: "评分需为 1–5 的整数" }, { status: 400 });
    }
    await env.DB.prepare(
      `INSERT INTO story_ratings (story_id,user_id,score,created_at,updated_at)
       VALUES (?,?,?,?,?)
       ON CONFLICT(story_id,user_id) DO UPDATE SET score=excluded.score, updated_at=excluded.updated_at`
    )
      .bind(id, user.id, score, nowSec(), nowSec())
      .run();
    return redirect(`/stories/${id}`);
  }

  if (intent === "comment") {
    const content = String(form.get("content") ?? "").trim();
    const parentId = String(form.get("parentId") ?? "").trim() || null;
    if (content.length < 1 || content.length > 500) {
      return json({ error: "评论需为 1–500 个字符" }, { status: 400 });
    }
    try {
      await addComment(env, id, user.id, parentId, content);
    } catch (e) {
      return json({ error: (e as Error).message }, { status: 400 });
    }
    return redirect(`/stories/${id}#comments`);
  }

  return json({ error: "未知操作" }, { status: 400 });
}

export default function StoryDetail() {
  const { story, user, avg, cnt, myScore, comments, commentCount } = useLoaderData<typeof loader>();
  const data = useActionData<{ error?: string }>();
  const nav = useNavigation();
  const busy = nav.state !== "idle";

  return (
    <>
      <p className="muted">
        <Link to="/stories">← 返回奇闻列表</Link>
      </p>

      <article className="detail">
        <h1 className="detail-title">{story.title}</h1>
        <div className="detail-meta">
          <span className="badge">{avg.toFixed(1)} 分</span>
          <span className="muted">{cnt} 人评分</span>
          <span>{story.nickname}</span>
          <span>{formatTime(story.created_at)}</span>
          <span>{commentCount} 条评论</span>
        </div>

        {story.cover_key ? (
          <img src={`/media/${story.cover_key}`} alt={story.title} style={{ marginBottom: 16, borderRadius: 12 }} />
        ) : null}

        <div className="prose">{story.content}</div>
      </article>

      <section className="score-band">
        <div className="score-row">
          <span className="score-big">{avg.toFixed(1)}</span>
          <span className="muted">平均分 · {cnt} 人参与</span>
        </div>
        {user ? (
          <Form method="post" className="row">
            <input type="hidden" name="intent" value="rate" />
            <div className="score-grid">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="submit"
                  name="score"
                  value={n}
                  className={myScore !== null && n <= myScore ? "star on" : "star"}
                  disabled={busy}
                  aria-label={`打 ${n} 分`}
                >
                  {n}
                </button>
              ))}
            </div>
            <span className="muted">{myScore ? `你打了 ${myScore} 分，可重打` : "点数字打分"}</span>
          </Form>
        ) : (
          <span className="muted">
            <Link to={`/auth/login?next=/stories/${story.id}`}>登录</Link> 后可以打分和评论
          </span>
        )}
      </section>

      <hr className="divider" />

      <h2 id="comments">评论（{commentCount}）</h2>
      {data?.error ? <div className="error">{data.error}</div> : null}

      {user ? (
        <Form method="post" className="form" style={{ marginBottom: 20 }}>
          <input type="hidden" name="intent" value="comment" />
          <div className="field">
            <label htmlFor="content">说点什么</label>
            <textarea id="content" name="content" rows={3} maxLength={500} required placeholder="1–500 个字符" />
          </div>
          <div className="form-actions">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? "提交中…" : "发表评论"}
            </button>
          </div>
        </Form>
      ) : (
        <p className="muted">
          <Link to={`/auth/login?next=/stories/${story.id}`}>登录</Link> 后参与评论。
        </p>
      )}

      <CommentTree nodes={comments} canComment={!!user} />
    </>
  );
}
