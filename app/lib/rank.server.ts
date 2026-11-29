import type { CloudflareEnv } from "./context";

export interface RankedRow {
  id: string;
  title: string;
  weighted: number;
  avg: number;
  cnt: number;
  rank: number;
}

/** 奇闻趣事 Top N（贝叶斯加权，m=3） */
export async function topStories(env: CloudflareEnv, limit = 3): Promise<RankedRow[]> {
  const { results } = await env.DB.prepare(
    `WITH params AS (
       SELECT COALESCE(AVG(score), 3.0) AS c_all, COALESCE(AVG(n), 0) AS m
       FROM (SELECT story_id, AVG(score) AS score, COUNT(*) AS n
             FROM story_ratings GROUP BY story_id)
     ),
     agg AS (
       SELECT s.id, s.title,
              COALESCE(SUM(r.score), 0) AS sum_score,
              COUNT(r.user_id)          AS cnt
       FROM stories s
       LEFT JOIN story_ratings r ON r.story_id = s.id
       WHERE s.status = 'published'
       GROUP BY s.id
     ),
     scored AS (
       SELECT a.*,
              CASE WHEN a.cnt = 0 THEN 0
                   ELSE ((a.cnt * 1.0) / (a.cnt + (SELECT m FROM params)))
                        * (a.sum_score * 1.0 / a.cnt)
                      + ((SELECT m FROM params) * 1.0 / (a.cnt + (SELECT m FROM params)))
                        * (SELECT c_all FROM params)
              END AS weighted
       FROM agg a
     )
     SELECT id, title,
            ROUND(weighted, 4) AS weighted,
            ROUND(CASE WHEN cnt = 0 THEN 0 ELSE sum_score * 1.0 / cnt END, 2) AS avg,
            cnt,
            ROW_NUMBER() OVER (ORDER BY weighted DESC, cnt DESC, id ASC) AS rank
     FROM scored
     WHERE cnt > 0
     ORDER BY rank
     LIMIT ?`
  )
    .bind(limit)
    .all<RankedRow>();
  return results ?? [];
}

/** 避吃榜 Top N（避雷指数越高越靠前，m=2） */
export async function topFigures(env: CloudflareEnv, limit = 3): Promise<RankedRow[]> {
  const { results } = await env.DB.prepare(
    `WITH params AS (
       SELECT COALESCE(AVG(score), 5.0) AS c_all, COALESCE(AVG(n), 0) AS m
       FROM (SELECT figure_id, AVG(score) AS score, COUNT(*) AS n
             FROM figure_reviews GROUP BY figure_id)
     ),
     agg AS (
       SELECT f.id, f.name AS title,
              COALESCE(SUM(r.score), 0) AS sum_score,
              COUNT(r.user_id)          AS cnt
       FROM figures f
       LEFT JOIN figure_reviews r ON r.figure_id = f.id
       WHERE f.status = 'published'
       GROUP BY f.id
     ),
     scored AS (
       SELECT a.*,
              CASE WHEN a.cnt = 0 THEN 0
                   ELSE ((a.cnt * 1.0) / (a.cnt + (SELECT m FROM params)))
                        * (a.sum_score * 1.0 / a.cnt)
                      + ((SELECT m FROM params) * 1.0 / (a.cnt + (SELECT m FROM params)))
                        * (SELECT c_all FROM params)
              END AS weighted
       FROM agg a
     )
     SELECT id, title,
            ROUND(weighted, 4) AS weighted,
            ROUND(CASE WHEN cnt = 0 THEN 0 ELSE sum_score * 1.0 / cnt END, 2) AS avg,
            cnt,
            ROW_NUMBER() OVER (ORDER BY weighted DESC, cnt DESC, id ASC) AS rank
     FROM scored
     WHERE cnt > 0
     ORDER BY rank
     LIMIT ?`
  )
    .bind(limit)
    .all<RankedRow>();
  return results ?? [];
}
