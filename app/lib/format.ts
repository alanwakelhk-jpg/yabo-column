export function formatTime(sec: number | null | undefined): string {
  if (!sec) return "—";
  const d = new Date(sec * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function formatDay(sec: number | null | undefined): string {
  if (!sec) return "—";
  const d = new Date(sec * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export const CATEGORY_LABEL: Record<string, string> = {
  digital: "数码电子",
  book: "书本文具",
  daily: "生活日用",
  sports: "运动户外",
  other: "其他",
};

export const COND_LABEL: Record<string, string> = {
  brand_new: "全新未拆",
  like_new: "几乎全新",
  good: "成色良好",
  fair: "有使用痕迹",
};

export const DEAL_STATUS_LABEL: Record<string, string> = {
  pending: "待确认",
  accepted: "已约定",
  declined: "已拒绝",
  done: "已完成",
  canceled: "已取消",
};

export function safeJsonParse<T>(s: string | null | undefined, fallback: T): T {
  if (!s) return fallback;
  try {
    return JSON.parse(s) as T;
  } catch {
    return fallback;
  }
}
