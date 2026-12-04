// Desk decisions (Strategies & Models → Desk decisions) — types + pure helpers.
// Read-only view of GET /api/bot/desk/decisions (JTA-Trader PR #31305, issue #284).
//
// Self-contained on purpose (no imports) so a node test could load it directly.
// Rendering rule (the app's, see format.ts): null / missing → em dash, never 0.

export const DESK_DASH = "—";

export type ReadState = "read" | "empty" | "could_not_look";

export interface BestAlt {
  action?: string | null;
  symbol?: string | null;
  side?: string | null;
  mean_r?: number | null;
  n?: number | null;
  source?: string | null;
}

export interface DeskRow {
  decision_id: string;
  judged_at?: string | null;
  seen_at?: string | null;
  packet_kind?: string | null;
  role?: string | null;
  area?: string | null;
  trigger_event?: string | null;
  action?: string | null;
  symbol?: string | null;
  side?: string | null;
  chosen_mean_r?: number | null;
  best_alt?: BestAlt | null;
  confidence?: string | null;
  basis?: string | null;
  reason?: string | null;
  packet_id?: string | null;
  packet_path?: string | null;
  packet_branch?: string | null;
  packet_url?: string | null;
  verdict?: string | null;
  verdict_detail?: string | null;
  backfilled?: boolean | null;
  brief_trade_index?: number | null;
  // Outcomes (backend #31451; null = unknown, NOT false). Absent on a bot that predates it.
  implemented?: boolean | null;
  order_status?: string | null;
  refusal_reason?: string | null;
  order_package_id?: string | null;
  fill?: { price?: number | null; qty?: number | null; filled_at?: string | null } | null;
  accounts?: string[] | null;
}

export interface DeskResponse {
  read_state?: ReadState | null;
  why?: string | null;
  total?: number | null;
  unparseable_lines?: number | null;
  outcomes_read_state?: string | null;
  population?: string | null;
  rows?: DeskRow[] | null;
  counts?: { by_action?: Record<string, number> | null; by_area?: Record<string, number> | null } | null;
}

export interface DeskFilters {
  limit?: number;
  since?: string | null;
}

export function buildDeskQuery(f: DeskFilters = {}): string {
  const p = new URLSearchParams();
  p.set("limit", String(Math.min(1000, Math.max(1, f.limit ?? 200))));
  if (f.since) p.set("since", f.since);
  return p.toString();
}

const has = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";

/** Trade vs no-trade vs unknown, for colouring. Anything not "no_trade" with a value is trade-ish. */
export function actionKind(action: string | null | undefined): "trade" | "no_trade" | "none" {
  if (!has(action)) return "none";
  return action === "no_trade" ? "no_trade" : "trade";
}

export function isActionMatch(row: DeskRow, filter: "all" | "trade" | "no_trade"): boolean {
  if (filter === "all") return true;
  return actionKind(row.action) === filter;
}

/** Plain scan rows carry area null; the bot's counts name that bucket "scan". */
export function areaKey(row: DeskRow): string {
  return has(row.area) ? row.area : "scan";
}

export function areaLabel(row: DeskRow): string {
  const a = areaKey(row);
  const kind = has(row.packet_kind) ? row.packet_kind : null;
  return kind && kind !== a ? `${a} · ${kind}` : a;
}

export function fmtR(v: number | null | undefined): string {
  if (typeof v !== "number" || Number.isNaN(v)) return DESK_DASH;
  return `${v > 0 ? "+" : ""}${v.toFixed(2)}R`;
}

/** e.g. `short +0.42R net (n 977)`; missing parts become — individually. */
export function altText(alt: BestAlt | null | undefined): string {
  if (!alt) return DESK_DASH;
  const side = has(alt.side) ? alt.side : has(alt.action) ? alt.action : DESK_DASH;
  const sym = has(alt.symbol) ? ` ${alt.symbol}` : "";
  const n = typeof alt.n === "number" ? alt.n : null;
  return `${side}${sym} ${fmtR(alt.mean_r)} net (n ${n === null ? DESK_DASH : n})`;
}

export function symbolSide(row: DeskRow): string {
  const s = has(row.symbol) ? row.symbol : DESK_DASH;
  return has(row.side) ? `${s} ${row.side.toUpperCase()}` : s;
}

export function utcStamp(iso: string | null | undefined): string {
  if (!has(iso)) return DESK_DASH;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return DESK_DASH;
  return new Date(t).toISOString().replace("T", " ").slice(0, 16);
}

/** packet_url, else the GitHub blob URL built from branch + path; null when neither is possible. */
export function packetHref(row: DeskRow): string | null {
  if (has(row.packet_url)) return row.packet_url;
  if (has(row.packet_branch) && has(row.packet_path)) {
    const path = row.packet_path.split("/").map(encodeURIComponent).join("/");
    const branch = row.packet_branch.split("/").map(encodeURIComponent).join("/");
    return `https://github.com/benbaichmankass/JTA-Trader/blob/${branch}/${path}`;
  }
  return null;
}

export function matchesSymbol(row: DeskRow, q: string): boolean {
  const t = q.trim().toLowerCase();
  if (!t) return true;
  return (row.symbol ?? "").toLowerCase().includes(t) || (row.best_alt?.symbol ?? "").toLowerCase().includes(t);
}

/** Entries of a counts map, largest first; non-numeric values dropped (never shown as 0). */
export function countEntries(m: Record<string, number> | null | undefined): [string, number][] {
  if (!m || typeof m !== "object") return [];
  return Object.entries(m).filter(([, v]) => typeof v === "number").sort((a, b) => b[1] - a[1]);
}


// ---- Desk sessions (Overview, last 24 h): decisions grouped by the packet that produced them -------------

export interface DeskSession {
  /** packet_id, or `decision:<id>` for a row with no packet (never merged into another session). */
  key: string;
  packet_id: string | null;
  rows: DeskRow[]; // newest first
  latest: string | null; // newest judged_at
}

/** Group decisions into sessions by packet_id, newest session first; rows without a packet stand alone. */
export function groupSessions(rows: DeskRow[]): DeskSession[] {
  const by = new Map<string, DeskSession>();
  for (const r of rows) {
    const key = has(r.packet_id) ? r.packet_id : `decision:${r.decision_id}`;
    let s = by.get(key);
    if (!s) { s = { key, packet_id: has(r.packet_id) ? r.packet_id : null, rows: [], latest: null }; by.set(key, s); }
    s.rows.push(r);
  }
  const t = (iso: string | null | undefined) => { const n = has(iso) ? Date.parse(iso) : NaN; return Number.isNaN(n) ? null : n; };
  const out = [...by.values()];
  for (const s of out) {
    s.rows.sort((a, b) => (t(b.judged_at) ?? -Infinity) - (t(a.judged_at) ?? -Infinity));
    s.latest = s.rows.find((r) => t(r.judged_at) !== null)?.judged_at ?? null;
  }
  return out.sort((a, b) => (t(b.latest) ?? -Infinity) - (t(a.latest) ?? -Infinity));
}

/** "implemented" / "not implemented" / "—": null stays unknown, never false. */
export function implementedText(v: boolean | null | undefined): string {
  return v === true ? "implemented" : v === false ? "not implemented" : DESK_DASH;
}

/** One line for the session row: "2 decisions · 1 trade, 1 no-trade". */
export function decisionsText(rows: DeskRow[]): string {
  const trade = rows.filter((r) => actionKind(r.action) === "trade").length;
  const no = rows.filter((r) => actionKind(r.action) === "no_trade").length;
  const unk = rows.length - trade - no;
  const parts = [trade ? `${trade} trade` : "", no ? `${no} no-trade` : "", unk ? `${unk} ${DESK_DASH}` : ""].filter(Boolean);
  return `${rows.length} decision${rows.length === 1 ? "" : "s"} · ${parts.join(", ")}`;
}

/** Of the session's TRADE decisions: how many are known implemented / not / unknown, as one phrase. */
export function implementedSummary(rows: DeskRow[]): string {
  const trades = rows.filter((r) => actionKind(r.action) === "trade");
  if (trades.length === 0) return "no trade proposed";
  const yes = trades.filter((r) => r.implemented === true).length;
  const no = trades.filter((r) => r.implemented === false).length;
  const unk = trades.length - yes - no;
  const parts = [yes ? `${yes} implemented` : "", no ? `${no} not implemented` : "", unk ? `${unk} unknown` : ""].filter(Boolean);
  return parts.join(" · ");
}

/** Overview desk-sessions paging (operator 2026-12-04): rows shown per page, and how far a refetch may grow. */
export const SESSION_PAGE = 15;
export const DESK_LIMIT_STEP = 200;
export const DESK_LIMIT_MAX = 1000; // the bot's own cap on /desk/decisions `limit`

/** Is there anything more to load? More sessions already read, or a read that hit its row limit (older rows may exist). */
export function deskHasMore(shown: number, sessionCount: number, rowCount: number, limit: number): boolean {
  return sessionCount > shown || (rowCount >= limit && limit < DESK_LIMIT_MAX);
}

/** "Load more": reveal the next page; if that runs past what was read and the read was truncated, ask for a bigger limit. */
export function deskNextPage(shown: number, sessionCount: number, rowCount: number, limit: number): { shown: number; limit: number } {
  const next = shown + SESSION_PAGE;
  const grow = next > sessionCount && rowCount >= limit && limit < DESK_LIMIT_MAX;
  return { shown: next, limit: grow ? Math.min(DESK_LIMIT_MAX, limit + DESK_LIMIT_STEP) : limit };
}
