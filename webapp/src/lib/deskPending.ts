// Pending trades (Overview) — approved desk / macro limits not yet filled.
// Read-only view of GET /api/bot/desk/pending-orders (JTA-Trader PR #31449; contract agreed with the
// backend lane 2026-12-04). Self-contained (no imports). Rendering rule: null / missing → "—", never 0.
//
// States the bot can derive: accepted (window open, no package yet) | filled | expired | unknown (journal
// unreadable — NEVER read as "accepted"). held / working / withdrawn are not derivable and are not emitted,
// so this view never invents them.

export const PENDING_DASH = "—";
export type PendingReadState = "read" | "empty" | "could_not_look";

export interface PendingRow {
  id: string;
  decision_id?: string | null;
  state?: string | null;
  source?: string | null;
  packet_id?: string | null;
  brief_id?: string | null;
  symbol?: string | null;
  side?: string | null;
  order_type?: string | null;
  limit_price?: number | null;
  stop_loss?: number | null;
  take_profit?: number | null;
  qty?: number | null;
  notional?: number | null;
  accounts?: string[] | null;
  approved_at?: string | null;
  approval_quote?: string | null;
  good_till?: string | null;
  order_package_id?: string | null;
  package_status?: string | null;
  linked_trade_id?: string | number | null;
}

export interface PendingResponse {
  read_state?: PendingReadState | null;
  why?: string | null;
  as_of?: string | null;
  population?: string | null;
  packages_read_state?: string | null;
  counts?: Record<string, number> | null;
  rows?: PendingRow[] | null;
}

const has = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";

/** Badge text + tone. `unknown` is its own loud state: the bot could not join the order-package journal. */
export function stateView(state: string | null | undefined): { label: string; tone: "ok" | "warn" | "muted" | "none" } {
  if (!has(state)) return { label: PENDING_DASH, tone: "none" };
  if (state === "accepted") return { label: "waiting for price", tone: "ok" };
  if (state === "unknown") return { label: "unknown — journal unreadable", tone: "warn" };
  if (state === "filled") return { label: "filled", tone: "muted" };
  if (state === "expired") return { label: "expired", tone: "muted" };
  return { label: state.replace(/_/g, " "), tone: "muted" };
}

/** "3h 10m left" / "expired 2h ago" / "—" for good_till against `nowMs`. */
export function goodTillText(goodTill: string | null | undefined, nowMs: number): string {
  if (!has(goodTill)) return PENDING_DASH;
  const t = Date.parse(goodTill);
  if (Number.isNaN(t)) return PENDING_DASH;
  const d = t - nowMs;
  const span = (ms: number) => {
    const m = Math.max(0, Math.round(ms / 60000));
    if (m < 60) return `${m}m`;
    const h = Math.floor(m / 60);
    return h < 48 ? `${h}h ${m % 60}m` : `${Math.floor(h / 24)}d`;
  };
  return d >= 0 ? `${span(d)} left` : `expired ${span(-d)} ago`;
}

export function sideLabel(side: string | null | undefined): string {
  const s = String(side ?? "").toLowerCase();
  if (s === "buy" || s === "long") return "LONG";
  if (s === "sell" || s === "short") return "SHORT";
  return PENDING_DASH;
}

export function sourceLabel(source: string | null | undefined): string {
  if (!has(source)) return PENDING_DASH;
  return source === "macro_desk" ? "macro desk" : source === "scan_desk" ? "scan desk" : source.replace(/_/g, " ");
}
