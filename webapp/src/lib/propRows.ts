// Prop + live in ONE list (Overview, operator 2026-12-04). Pure helpers.
//
// Source of truth is the bot's `?include_prop=true` merge on /api/bot/positions and
// /api/bot/trades/closed (backend #31448: ids "prop-<fill id>", accountClass "prop").
// Until that route is live the Overview ALSO reads the prop journal (/prop/fills,
// /prop/overview open_trades) and adapts those rows here into the same shape; rows are
// de-duplicated by id, so once the merge lands the fallback adds nothing.
//
// ⚠️ SELF-CONTAINED ON PURPOSE (no imports) so `tests/prop-rows.mjs` can load it into node.
// Rendering rule (the app's): null / missing is "not provided" → "—" downstream, never 0.

export type Prov = "measured" | "estimated" | "unverified" | null;

const lower = (v: unknown) => String(v ?? "").trim().toLowerCase();

/** A closed prop fill (the /prop/fills journal row) → the ClosedTrade shape the Overview table renders. */
export function fillToClosedTrade(f: any, closedAt: string | null): any {
  const p = lower(f?.provenance ?? f?.raw?.provenance);
  const basis = lower(f?.pnl_basis ?? f?.basis);
  const prov: Prov = p === "measured" || p === "estimated" || p === "unverified" ? (p as Prov) : basis.startsWith("venue") ? "measured" : null;
  const dir = lower(f?.direction ?? f?.side);
  const long = dir === "long" || dir === "buy";
  const short = dir === "short" || dir === "sell";
  return {
    id: `prop-${f?.id}`,
    symbol: f?.symbol ?? null,
    account: f?.account_id ?? f?.account ?? null,
    accountClass: "prop",
    strategy: null,
    direction: long ? "long" : short ? "short" : null,
    side: long ? "buy" : short ? "sell" : null,
    qty: typeof f?.qty === "number" ? f.qty : null,
    entryPrice: typeof f?.entry_price === "number" ? f.entry_price : null,
    exitPrice: typeof f?.exit_price === "number" ? f.exit_price : null,
    pnl: typeof f?.pnl === "number" ? f.pnl : null,
    realizedPnl: typeof f?.pnl === "number" ? f.pnl : null,
    pnlProvenance: prov,
    closeReason: f?.reason ?? null,
    openedAt: f?.opened_at ?? null,
    closedAt,
  };
}

/** The journal fill id behind a merged prop row ("prop-123" → 123), for the card's snapshot lookup. */
export function propFillIdOf(row: { id?: unknown; accountClass?: unknown }): number | null {
  if (lower(row?.accountClass) !== "prop") return null;
  const m = /^prop-(\d+)$/.exec(String(row?.id ?? ""));
  return m ? Number(m[1]) : null;
}

const ms = (iso: unknown) => {
  const t = typeof iso === "string" ? Date.parse(iso) : NaN;
  return Number.isNaN(t) ? null : t;
};

/**
 * Live rows (already paged, newest first) + prop fallback rows → one newest-first list.
 *  - de-duplicated by id: a row the bot's merge already carried is never added twice;
 *  - while more live pages remain, a fallback prop row OLDER than the oldest loaded live row is held
 *    back (it would otherwise sit above live rows not loaded yet, and look like a complete history);
 *  - a row with no parseable close time is kept at the end, never dropped.
 */
export function mergeClosedRows(live: any[], propFallback: any[], liveHasMore: boolean): any[] {
  const seen = new Set(live.map((r) => String(r?.id)));
  let floor: number | null = null;
  if (liveHasMore) {
    for (const r of live) { const t = ms(r?.closedAt); if (t !== null && (floor === null || t < floor)) floor = t; }
  }
  const extra = propFallback.filter((r) => {
    if (seen.has(String(r?.id))) return false;
    if (floor === null) return true;
    const t = ms(r?.closedAt);
    return t === null ? false : t >= floor;
  });
  const all = [...live, ...extra];
  return all
    .map((r, i) => ({ r, i, t: ms(r?.closedAt) }))
    .sort((a, b) => (a.t === null ? 1 : 0) - (b.t === null ? 1 : 0) || (b.t ?? 0) - (a.t ?? 0) || a.i - b.i)
    .map((x) => x.r);
}

/** Open rows: the bot's merged rows win; when it sent none of the prop class, use the journal fallback. De-duplicated by id. */
export function mergeOpenRows(liveRows: any[], bundledPropRows: any[], propFallback: any[]): any[] {
  const prop = bundledPropRows.length ? bundledPropRows : propFallback;
  const seen = new Set(liveRows.map((r) => String(r?.id)));
  return [...liveRows, ...prop.filter((r) => !seen.has(String(r?.id)))];
}
