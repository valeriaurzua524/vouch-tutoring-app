export const fmtHour = (h: number) => {
  const whole = Math.floor(h);
  const min = Math.round((h - whole) * 60);
  return `${whole % 12 || 12}${min ? `:${String(min).padStart(2, '0')}` : ''} ${whole < 12 || whole === 24 ? 'AM' : 'PM'}`;
};

export const fmtRange = (start: number, end: number) => {
  const sameHalf = (start < 12) === (end < 12);
  const a = fmtHour(start);
  return `${sameHalf ? a.replace(/ (AM|PM)$/, '') : a}–${fmtHour(end)}`;
};

export const pct = (n: number) => `${Math.round(n * 100)}%`;

export const timeAgo = (ts: number | string) => {
  const t = typeof ts === 'string' ? Date.parse(ts) : ts;
  const mins = Math.round((Date.now() - t) / 60000);
  if (mins < 60) return `${Math.max(mins, 1)} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} hr ago`;
  const days = Math.round(hrs / 24);
  return days === 1 ? 'yesterday' : `${days} days ago`;
};

export const fmtDate = (ts: string) =>
  new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

/** Topic tag from the catalog → label: "dynamic-programming" → "Dynamic programming". */
export const topicLabel = (tag: string) => {
  const words = tag.split('-');
  const text = words.join(' ').replace(/\bbig o\b/i, 'Big-O').replace(/\boop\b/i, 'OOP');
  return text.charAt(0).toUpperCase() + text.slice(1);
};
