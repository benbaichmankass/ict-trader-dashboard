// Rendering rules mirror the bot's contract: a null/undefined field is "not
// provided" and renders as an em-dash — never 0, never "unknown". A real 0 is
// data and renders as 0.

export const DASH = "—";

export function isNil(v: unknown): v is null | undefined {
  return v === null || v === undefined;
}

export function money(v: number | null | undefined, opts: { sign?: boolean } = {}): string {
  if (isNil(v) || Number.isNaN(v)) return DASH;
  const abs = Math.abs(v).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (v < 0) return `-${abs}`;
  return opts.sign ? `+${abs}` : abs;
}

export function pct(v: number | null | undefined, digits = 1): string {
  if (isNil(v) || Number.isNaN(v)) return DASH;
  return `${v.toFixed(digits)}%`;
}

export function num(v: number | null | undefined, digits = 0): string {
  if (isNil(v) || Number.isNaN(v)) return DASH;
  return v.toLocaleString("en-US", { maximumFractionDigits: digits });
}

/** Sign class for coloring PnL values green/red/neutral. */
export function signClass(v: number | null | undefined): "pos" | "neg" | "flat" {
  if (isNil(v) || Number.isNaN(v) || v === 0) return "flat";
  return v > 0 ? "pos" : "neg";
}

export function agoFromIso(iso: string | null | undefined): string {
  if (isNil(iso)) return DASH;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return DASH;
  const s = Math.max(0, Math.floor((Date.now() - t) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

/** "Last review" cell for an open trade: relative age + action, with the exact UTC time as the tooltip.
 *  A null `at` (no review, no package, or the bot could not read the reviews) is an em dash, never a time. */
export function lastReviewView(r: { at?: string | null; action?: string | null; readState?: string | null } | null | undefined): { text: string; title: string } {
  const at = r?.at;
  if (isNil(at) || Number.isNaN(Date.parse(at))) {
    const why: Record<string, string> = {
      none: "No live review recorded for this order package",
      no_package: "This row carries no order package to match a review on",
      could_not_look: "The bot could not read the live-review records",
    };
    return { text: DASH, title: why[r?.readState ?? ""] ?? "Last live review: not available" };
  }
  const action = isNil(r?.action) ? "" : String(r!.action).replaceAll("_", " ");
  const utc = new Date(Date.parse(at)).toISOString().replace("T", " ").replace(/:\d\d\.\d+Z$/, " UTC");
  return { text: action ? `${agoFromIso(at)} · ${action}` : agoFromIso(at), title: `Last live review ${utc}${action ? ` — ${action}` : ""}` };
}

/** Last-known mark for an open trade. `caption` is the short line under a P&L ("market closed · as of 14h ago"), `title`
 *  the exact UTC time and source; null when the bot gave no mark (then the row shows nothing extra, never a 0). */
export function markView(p: { markPrice?: number | null; markAsOf?: string | null; marketState?: string | null; markSource?: string | null } | null | undefined): { price: number; caption: string; title: string } | null {
  const px = p?.markPrice;
  if (typeof px !== "number" || !Number.isFinite(px)) return null;
  const asOf = p?.markAsOf;
  const ok = !isNil(asOf) && !Number.isNaN(Date.parse(asOf));
  const utc = ok ? new Date(Date.parse(asOf as string)).toISOString().replace("T", " ").replace(/:\d\d\.\d+Z$/, " UTC") : null;
  const state = p?.marketState === "closed" ? "market closed" : p?.marketState === "open" ? "market open" : "market state unknown";
  return {
    price: px,
    caption: `${state}${ok ? ` · as of ${agoFromIso(asOf)}` : ""}`,
    title: `${state}; last price ${px}${utc ? ` as of ${utc}` : ""}${p?.markSource ? ` (${p.markSource})` : ""}. Inferred from the last bar's age; no extended-hours or overnight quote is available.`,
  };
}
