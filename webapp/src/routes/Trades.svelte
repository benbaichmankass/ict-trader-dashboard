<script lang="ts">
  import { onMount } from "svelte";
  import { api, type ClosedTrade } from "../lib/api";
  import { sinceFor, WINDOW_OPTIONS, FUNDING_OPTIONS } from "../lib/nav";
  import { accountBooks, bookOfRow, isPaperBook, normalizeFunding, countUnassigned, type FundingBook } from "../lib/funding";
  import ClosedTradeCard from "../components/ClosedTradeCard.svelte";
  import { money, num, pct, signClass, DASH, agoFromIso } from "../lib/format";
  import Segmented from "../components/Segmented.svelte";

  // Embedded in Performance, the page-level book + From/To drive this log and its own
  // pills / window buttons are hidden. Standalone (no props) it keeps its own controls.
  let { book = undefined, start = undefined, end = undefined }: { book?: FundingBook; start?: string; end?: string } = $props();
  const embedded = $derived(book !== undefined);
  let ownFunding = $state(normalizeFunding("real"));
  const funding = $derived<FundingBook>(book ?? ownFunding);
  // Inclusive UTC days; the route only takes `since`, so the upper bound is applied here.
  const sinceIso = $derived(start ? `${start}T00:00:00.000Z` : undefined);
  const untilMs = $derived(end ? Date.parse(`${end}T00:00:00.000Z`) + 86_400_000 : null);
  let unassigned = $state(0); // paper rows in the fetched pages that fit neither paper book
  let win = $state("7d");
  let rows = $state<ClosedTrade[]>([]);
  let loading = $state(true);
  let loadingMore = $state(false);
  let error = $state<string | null>(null);
  let hasMore = $state(false);
  let lastUpdated = $state<number | null>(null);

  // Expanded closed-trade cards (UI-REDESIGN-2026-11 addendum 2) — several at once.
  let openClosed = $state<Set<string>>(new Set());
  function toggleClosed(k: string) {
    const n = new Set(openClosed);
    if (n.has(k)) n.delete(k); else n.add(k);
    openClosed = n;
  }

  function rowKey(t: ClosedTrade): string {
    return String(t.id ?? `${t.symbol}-${t.closedAt}`);
  }

  const PAGE_LIMIT = 200; // the bot's hard cap (le=200) on /api/bot/trades/closed

  // How far into the server's result set (for the current funding/window) we've
  // already consumed. Not reactive state on purpose — only read/written from
  // inside loadPage, which loading/loadingMore already serialise.
  let rawOffset = 0;

  // Fetches ONE batch at `rawOffset` and appends it (or replaces `rows` on a
  // reset — a funding/window change or an explicit Refresh). Paging is
  // offset-based against the bot's own `X-Has-More` header (trades_closed.py)
  // rather than an eager background walk, so a wide window costs exactly the
  // requests the user asked for via "Load more".
  async function loadPage(reset: boolean) {
    if (reset) {
      rawOffset = 0;
      unassigned = 0;
      rows = [];
      hasMore = false;
    }
    // Prop closed trades come from the prop journal, not /trades/closed — not
    // wired into this SPA screen yet, so show an empty-with-note rather than
    // mislabel real-money rows as prop.
    if (funding === "prop") {
      hasMore = false;
      return;
    }
    // Every book is classified from /config (account_class + paper_role); the
    // two paper books need paper rows from the server and a config read.
    const paper = isPaperBook(funding);
    const [{ rows: pageRaw, hasMore: more }, cfg] = await Promise.all([
      api.closedTradesPage({ since: embedded ? sinceIso : sinceFor(win), includePaper: paper, limit: PAGE_LIMIT, offset: rawOffset }),
      api.config().catch(() => null),
    ]);
    rawOffset += pageRaw.length;
    hasMore = more;
    const books = accountBooks(cfg);
    unassigned += paper ? countUnassigned(pageRaw, books) : 0;
    const filtered = pageRaw.filter((t) => {
      if (bookOfRow(t, books) !== funding) return false;
      if (untilMs == null) return true;
      const c = t.closedAt ? Date.parse(t.closedAt) : NaN;
      return Number.isNaN(c) || c < untilMs; // an unparseable close time is kept, never invented away
    });
    if (reset) {
      rows = filtered;
    } else {
      // De-dupe by id in case rows shift between pages (a close/insert between
      // "Load more" clicks could otherwise repeat a row across two batches).
      const seen = new Set(rows.map(rowKey));
      rows = [...rows, ...filtered.filter((t) => !seen.has(rowKey(t)))];
    }
    lastUpdated = Date.now();
  }

  async function load() {
    loading = true;
    error = null;
    try {
      await loadPage(true);
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
      rows = [];
      hasMore = false;
    } finally {
      loading = false;
    }
  }

  async function loadMore() {
    if (loadingMore || loading || !hasMore) return;
    loadingMore = true;
    try {
      await loadPage(false);
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      loadingMore = false;
    }
  }

  // Refresh: re-fetch the current view now (every fetch already goes through
  // api.ts — there is no client cache to bypass) and reset paging to the first
  // batch, WITHOUT touching the user's funding/window selection.
  function refresh() {
    load();
  }

  // Re-load (reset to the first batch) whenever funding or window changes.
  $effect(() => {
    funding;
    win;
    sinceIso;
    untilMs;
    load();
  });
  onMount(load);

  const stats = $derived.by(() => {
    const resolved = rows.filter((r) => r.pnl != null);
    const wins = resolved.filter((r) => (r.pnl ?? 0) > 0).length;
    const total = resolved.reduce((a, r) => a + (r.pnl ?? 0), 0);
    return {
      count: rows.length,
      resolved: resolved.length,
      winRate: resolved.length ? (wins / resolved.length) * 100 : null,
      total: resolved.length ? total : null,
    };
  });

  // PnL provenance (bot P0.3): flag rows whose realized P&L is NOT a broker
  // measurement so manufactured money never reads identically to truth.
  function provMark(t: ClosedTrade): string {
    const p = (t.pnlProvenance ?? "").toLowerCase();
    if (p === "fabricated") return "⚠";
    if (p === "unverified") return "?";
    return "";
  }
  const untrusted = $derived(
    rows.filter((r) => ["fabricated", "unverified"].includes((r.pnlProvenance ?? "").toLowerCase())).length,
  );
  const graded = $derived(rows.filter((r) => r.pnlProvenance != null).length);

  function dirLabel(t: ClosedTrade): string {
    const d = (t.direction ?? t.side ?? "").toLowerCase();
    if (d === "sell" || d === "short") return "SHORT";
    if (d === "buy" || d === "long") return "LONG";
    return DASH;
  }
</script>

<section>
  <div class="head">
    <h2>Trades{#if embedded} <span class="muted small">· {start} → {end} · book follows the page</span>{/if}</h2>
    <div class="controls">
      {#if !embedded}
        <Segmented options={FUNDING_OPTIONS} bind:value={ownFunding} />
        <Segmented options={WINDOW_OPTIONS} bind:value={win} />
      {/if}
      <button class="refresh" onclick={refresh} disabled={loading}>{loading ? "Refreshing…" : "↻ Refresh"}</button>
    </div>
  </div>
  {#if lastUpdated}
    <div class="muted small">Updated {agoFromIso(new Date(lastUpdated).toISOString())}</div>
  {/if}

  <div class="summary">
    <div class="s"><span class="muted">Closed</span> <b class="mono">{num(stats.count)}</b></div>
    <div class="s"><span class="muted">Win rate</span> <b class="mono">{pct(stats.winRate)}</b></div>
    <div class="s"><span class="muted">Net P&L</span> <b class="mono {signClass(stats.total)}">{money(stats.total, { sign: true })}</b></div>
  </div>

  {#if unassigned > 0}
    <div class="muted caveat">{unassigned} paper trade(s) can't be placed in either paper book (no account recorded, or /config unreadable) and are hidden.</div>
  {/if}

  {#if untrusted > 0}
    <div class="muted caveat">⚠ {untrusted} of {graded} graded trade(s) carry an unmeasured realized P&L (⚠ mark-substituted / ? unrecorded) — estimates, not broker truth.</div>
  {/if}

  {#if error}
    <div class="err panel">Couldn't load trades: <span class="mono">{error}</span></div>
  {:else if loading}
    <div class="muted pad">Loading…</div>
  {:else if rows.length === 0}
    <div class="muted pad">
      {funding === "prop" ? "Prop closed trades come from the prop journal (Prop tab) — not on this screen yet." : "No closed trades in this window."}
    </div>
  {:else}
    <div class="panel scroll">
      <table>
        <thead>
          <tr>
            <th>Symbol</th><th>Dir</th><th>Strategy</th><th class="r">Entry</th><th class="r">Exit</th><th class="r">P&L</th><th>Closed</th>
          </tr>
        </thead>
        <tbody>
          {#each rows as t (rowKey(t))}
            {@const ck = rowKey(t)}
            <tr class="click" class:openrow={openClosed.has(ck)} onclick={() => toggleClosed(ck)} tabindex="0" role="button" aria-expanded={openClosed.has(ck)}
              onkeydown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggleClosed(ck); } }}>
              <td class="sym">{openClosed.has(ck) ? "▾" : "▸"} {t.symbol}</td>
              <td class={dirLabel(t) === "SHORT" ? "neg" : "pos"}>{dirLabel(t)}</td>
              <td class="muted">{t.strategy ?? DASH}</td>
              <td class="r mono">{money(t.entryPrice)}</td>
              <td class="r mono">{money(t.exitPrice)}</td>
              <td class="r mono {signClass(t.pnl)}" title={t.pnlProvenance ? `PnL provenance: ${t.pnlProvenance}` : undefined}>{money(t.pnl, { sign: true })}{#if provMark(t)}<sup class="prov">{provMark(t)}</sup>{/if}</td>
              <td class="muted">{agoFromIso(t.closedAt)}</td>
            </tr>
            {#if openClosed.has(ck)}
              <tr class="cardrow"><td colspan="7"><ClosedTradeCard {t} /></td></tr>
            {/if}
          {/each}
        </tbody>
      </table>
      {#if hasMore}
        <button class="more" onclick={loadMore} disabled={loadingMore}>{loadingMore ? "Loading…" : "Load more"}</button>
      {:else if funding !== "prop"}
        <div class="muted pad small">No more trades.</div>
      {/if}
    </div>
  {/if}
</section>

<style>
  tr.click { cursor: pointer; }
  tr.click:hover, tr.openrow { background: var(--panel-2); }
  tr.cardrow > td { padding: 0; white-space: normal; }
  section { display: flex; flex-direction: column; gap: 14px; }
  .head { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px; }
  h2 { margin: 0; font-size: 18px; }
  .controls { display: flex; gap: 8px; flex-wrap: wrap; }
  .summary { display: flex; gap: 20px; flex-wrap: wrap; }
  .s { font-size: 13px; }
  .s b { font-size: 16px; margin-left: 4px; }
  .scroll { overflow-x: auto; padding: 4px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  .prov { color: var(--warn, #d97706); margin-left: 2px; }
  .caveat { font-size: 12px; margin: 4px 0 8px; }
  th, td { padding: 8px 10px; text-align: left; white-space: nowrap; }
  th { color: var(--muted); font-weight: 500; border-bottom: 1px solid var(--border); font-size: 12px; }
  tbody tr { border-bottom: 1px solid var(--border); }
  .r { text-align: right; }
  .sym { font-weight: 600; }
  .pad { padding: 16px; }
  .small { font-size: 12px; padding: 8px 4px; }
  .err { padding: 10px 12px; color: var(--neg); }
  .refresh {
    background: var(--panel-2);
    color: var(--text);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 5px 12px;
    cursor: pointer;
    font-size: 13px;
  }
  .refresh:disabled { opacity: 0.6; cursor: default; }
  .more {
    display: block;
    width: 100%;
    text-align: center;
    background: var(--panel-2);
    border: none;
    border-top: 1px solid var(--border);
    color: var(--accent);
    cursor: pointer;
    font-size: 13px;
    padding: 10px 12px;
  }
  .more:hover { text-decoration: underline; }
  .more:disabled { opacity: 0.6; cursor: default; text-decoration: none; }
</style>
