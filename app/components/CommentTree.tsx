import { useState } from "react";
import { Form } from "@remix-run/react";
import type { CommentNode } from "~/lib/comment.server";
import { formatTime } from "~/lib/format";

export default function CommentTree({
  nodes,
  canComment,
}: {
  nodes: CommentNode[];
  canComment: boolean;
}) {
  if (nodes.length === 0) return <p className="muted">还没有评论，来抢首楼。</p>;
  return <ul className="comment-list">{nodes.map((n) => <Item key={n.id} node={n} canComment={canComment} />)}</ul>;
}

function Item({ node, canComment }: { node: CommentNode; canComment: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="comment" data-depth={node.depth}>
      <div className="comment-head">
        <strong>{node.nickname}</strong>
        <span className="muted">{formatTime(node.createdAt)}</span>
        {node.depth > 0 && <span className="floor">#{node.depth}</span>}
      </div>
      <p className="comment-body">{node.content}</p>
      {canComment && (
        <div className="comment-actions">
          <button type="button" className="link-btn" onClick={() => setOpen((v) => !v)}>
            {open ? "收起" : "回复"}
          </button>
        </div>
      )}
      {open && (
        <Form method="post" className="reply-form">
          <input type="hidden" name="intent" value="comment" />
          <input type="hidden" name="parentId" value={node.id} />
          <textarea name="content" rows={2} maxLength={500} placeholder={`回复 ${node.nickname}`} required />
          <button type="submit" className="btn btn-primary btn-sm">发表回复</button>
        </Form>
      )}
      {node.children.length > 0 && (
        <ul className="comment-children">
          {node.children.map((c) => <Item key={c.id} node={c} canComment={canComment} />)}
        </ul>
      )}
    </li>
  );
}
