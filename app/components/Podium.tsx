export interface PodiumItem {
  id: string;
  title: string;
  avg: number;
  cnt: number;
}

export default function Podium({ rows }: { rows: PodiumItem[] }) {
  if (rows.length === 0) {
    return <div className="empty">还没有人上榜，等你来评第一个。</div>;
  }

  const slots: (PodiumItem | null)[] = [rows[1] ?? null, rows[0] ?? null, rows[2] ?? null];
  const ranks = [2, 1, 3];

  return (
    <div className="podium">
      {slots.map((r, i) =>
        r ? (
          <a key={r.id} href={`/roast/${r.id}`} className={`slot rank-${ranks[i]}`}>
            <span className="rank-num">TOP {ranks[i]}</span>
            <strong className="slot-name">{r.title}</strong>
            <span className="slot-meta">避雷 {r.avg.toFixed(1)} · {r.cnt} 人评</span>
          </a>
        ) : (
          <div key={`empty-${ranks[i]}`} className={`slot slot-empty rank-${ranks[i]}`}>
            <span className="rank-num">TOP {ranks[i]}</span>
            <span className="slot-meta">虚位以待</span>
          </div>
        )
      )}
    </div>
  );
}
