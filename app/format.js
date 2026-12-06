const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function parts(date) {
  const [, m, d] = date.split("-").map(Number);
  return { month: MONTHS[m - 1], day: d };
}

// "Dec 7–13" or "Nov 30 – Dec 6"
export function dateRange(start, end) {
  const a = parts(start);
  const b = parts(end);
  return a.month === b.month ? `${a.month} ${a.day}–${b.day}` : `${a.month} ${a.day} – ${b.month} ${b.day}`;
}

export function shortDate(date) {
  const { month, day } = parts(date);
  return `${month} ${day}`;
}

export function pct(p) {
  if (p === null || p === undefined) return "—";
  if (p > 0 && p < 0.01) return "<1%";
  return `${Math.round(p * 100)}%`;
}

export function question(m) {
  return m.type === "dry"
    ? `Less than ${m.threshold} mm of rain all week`
    : `Average daily high above ${m.threshold} °C`;
}

export const TYPE_LABEL = { dry: "Dry week", heat: "Heat week" };
