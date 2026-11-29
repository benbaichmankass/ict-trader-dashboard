// What closed a trade, for display. API fields: closeReasonLabel (plain English), closeReasonRaw
// (the journal exit_reason), closeReason (legacy bucket, may be "other"). Older API: only closeReason.
// A null/empty/"other"/"unknown" reason is "—": we never present a bucket as if it were a cause.
const BLANK = new Set(["", "other", "unknown", "none", "null"]);
const clean = (v: unknown): string | null => {
  if (typeof v !== "string") return null;
  const s = v.trim();
  return BLANK.has(s.toLowerCase()) ? null : s;
};
export function closeReasonView(t: any): { label: string | null; raw: string | null } {
  const raw = clean(t?.closeReasonRaw) ?? clean(t?.exitReason) ?? clean(t?.exit_reason);
  const label = clean(t?.closeReasonLabel) ?? raw ?? clean(t?.closeReason);
  return { label, raw: raw && raw !== label ? raw : null };
}
