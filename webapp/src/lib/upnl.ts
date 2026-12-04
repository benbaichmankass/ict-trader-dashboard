// Open-trade uPnL: ONE value per row, its source labelled, "—" only when truly unread.
// (Operator 2026-12-04: the Overview showed "—" over "-$0.99 live (Bybit last)" for the
// same bybit_2 row — the payload's null AND a browser-side mark estimate stacked.)
//
// Resolution order for a row:
//   1. the payload's own number (`unrealizedPnl`), labelled by `unrealizedPnlSource`;
//   2. else, for a crypto row, the in-browser mark estimate (last − entry) × qty,
//      labelled as an estimate — never presented as a venue figure;
//   3. else null → "—", with the payload's read state as the reason.
// Never 0 for "unknown". Totals sum only resolved values and say how many rows were read,
// how many are estimates.
//
// ⚠️ SELF-CONTAINED ON PURPOSE (no imports) so `tests/upnl.mjs` can load it straight into
// node 22, like `funding.ts` and `gates.ts`.

export type UpnlKind = "broker" | "estimate" | "live_mark" | "other" | "unread";

export interface UpnlRowIn {
  unrealizedPnl?: number | null;
  unrealizedPnlSource?: string | null;
  unrealizedPnlReadState?: string | null;
}

export interface UpnlView {
  value: number | null;
  kind: UpnlKind;
  /** Short source label shown under the value. */
  label: string;
  /** Hover text: what the number is, in plain words. */
  title: string;
}

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

export function upnlView(row: UpnlRowIn, liveMark: number | null | undefined): UpnlView {
  const src = row.unrealizedPnlSource ?? null;
  if (isNum(row.unrealizedPnl)) {
    // "venue_snapshot" / "venue_position" = a prop trade's venue-measured figure (bot #17745).
    if (src === "broker" || (src !== null && src.startsWith("venue_"))) return { value: row.unrealizedPnl, kind: "broker", label: "broker", title: "Venue figure, read from the broker" };
    // "markprice_local" = the bot's local mark estimate for a timed-out broker read (backend #31445); same meaning as "estimate".
    if (src === "estimate" || src === "markprice_local") return { value: row.unrealizedPnl, kind: "estimate", label: "estimate", title: "Mark-price estimate from the bot, not a venue figure" };
    return { value: row.unrealizedPnl, kind: "other", label: src ?? "source not stated", title: "The bot's figure; it did not state a standard source" };
  }
  if (isNum(liveMark)) {
    return {
      value: liveMark,
      kind: "live_mark",
      label: "estimate · Bybit last",
      title: "(Bybit last − entry) × qty from Bybit's public tickers stream in this browser — the bot's broker read gave no figure; not a venue figure",
    };
  }
  const rs = row.unrealizedPnlReadState ?? null;
  const why = rs === "timed_out" ? "broker read timed out" : rs && rs !== "read" ? rs.replace(/_/g, " ") : src === "unavailable" ? "unavailable" : "not read";
  return { value: null, kind: "unread", label: why, title: `No figure: ${why}` };
}

export interface UpnlTotal {
  /** Sum of resolved values; null when no row resolved. */
  sum: number | null;
  /** Rows with a value (any kind but unread). */
  read: number;
  total: number;
  /** Of `read`, how many are estimates (bot estimate or browser mark). */
  estimated: number;
}

export function upnlTotal(views: UpnlView[]): UpnlTotal {
  let sum = 0, read = 0, estimated = 0;
  for (const v of views) {
    if (v.value === null) continue;
    sum += v.value;
    read++;
    if (v.kind === "estimate" || v.kind === "live_mark") estimated++;
  }
  return { sum: read ? sum : null, read, total: views.length, estimated };
}

/** "3 of 5 trades read · 1 estimated", or null when everything is read and none estimated. */
export function upnlCaption(t: UpnlTotal): string | null {
  const parts: string[] = [];
  if (t.read < t.total) parts.push(`${t.read} of ${t.total} trades read`);
  if (t.estimated) parts.push(`${t.estimated} estimated`);
  return parts.length ? parts.join(" · ") : null;
}
