import type { CloudflareEnv } from "./context";
import { newId, nowSec } from "./ids";

export type CommentNode = {
  id: string;
  userId: string;
  nickname: string;
  content: string;
  parentId: string | null;
  depth: number;
  createdAt: number;
  children: CommentNode[];
};

export async function addComment(
  env: CloudflareEnv,
  storyId: string,
  userId: string,
  parentId: string | null,
  content: string
): Promise<string> {
  const id = newId();
  let path = id;
  let rootId: string | null = null;
  let depth = 0;

  if (parentId) {
    const p = await env.DB.prepare(
      `SELECT id, path, root_id, depth FROM story_comments
       WHERE id=? AND story_id=? AND status='visible'`
    )
      .bind(parentId, storyId)
      .first<{ id: string; path: string; root_id: string | null; depth: number }>();
    if (!p) throw new Error("父评论不存在");
    if (p.depth >= 5) throw new Error("嵌套层级已达上限，请直接回复该楼");
    path = `${p.path}/${id}`;
    rootId = p.root_id ?? p.id;
    depth = p.depth + 1;
  }

  await env.DB.prepare(
    `INSERT INTO story_comments (id,story_id,user_id,parent_id,root_id,depth,path,content,created_at)
     VALUES (?,?,?,?,?,?,?,?,?)`
  )
    .bind(id, storyId, userId, parentId, rootId, depth, path, content, nowSec())
    .run();
  return id;
}

export async function getCommentTree(env: CloudflareEnv, storyId: string): Promise<CommentNode[]> {
  const { results } = await env.DB.prepare(
    `SELECT c.id, c.user_id AS userId, u.nickname, c.content,
            c.parent_id AS parentId, c.depth, c.created_at AS createdAt
     FROM story_comments c JOIN users u ON u.id = c.user_id
     WHERE c.story_id=? AND c.status='visible'
     ORDER BY c.path ASC`
  )
    .bind(storyId)
    .all<Omit<CommentNode, "children">>();

  const map = new Map<string, CommentNode>();
  for (const r of results ?? []) map.set(r.id, { ...r, children: [] });

  const roots: CommentNode[] = [];
  for (const node of map.values()) {
    const parent = node.parentId ? map.get(node.parentId) : undefined;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  return roots;
}

export async function countComments(env: CloudflareEnv, storyId: string): Promise<number> {
  const row = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM story_comments WHERE story_id=? AND status='visible'`
  )
    .bind(storyId)
    .first<{ n: number }>();
  return row?.n ?? 0;
}
