<script lang="ts">
  // Overview → Pending trades: approved macro / desk limit orders that have not filled yet (operator 2026-12-04).
  // Reads GET /api/bot/desk/pending-orders through api.ts, polled every 60 s while the page is visible.
  // read_state is shown, never inferred from the row count; a thrown read (404 before the route deploys,
  // network) is "could not look", never an empty list. "unknown" rows are flagged — never shown as accepted.
  import { onMount, onDestroy } from "svelte";
  import { api } from "../lib/api";
  import { money, agoFromIso, DASH } from "../lib/format";
  import { gotoDetail } from "../lib/nav";
  import { stateView, goodTillText, sideLabel, sourceLabel, type PendingResponse } from "../lib/deskPending";

  const POLL_MS = 60_000;
  let resp = $state<PendingResponse | null>(null);
  let loadError = $state<string | null>(null);
  let loading = $state(true);
  let now = $state(Date.now());
  let open = $state<Record<string, boolean>>({});

  let seq = 0;
  async function load() {
    const mine = ++seq;
    try {
      const r = await api.deskPendingOrders();
      if (mine !== seq) return;
      resp = r;
      loadError = null;
      now = Date.now();
    } catch (e) {
      if (mine !== seq) return;
      loadError = e instanceof Error ? e.message : String(e);
    } finally {
      if (mine === seq) loading = false;
    }
  }
  let timer: ReturnType<typeof setInterval> | null = null;
  function onVisible() { if (!document.hidden) load(); }
  onMount(() => {
    load();
    timer = setInterval(() => { if (!document.hidden) load(); }, POLL_MS);
    document.addEventListener("visibilitychange", onVisible);
  });
  onDestroy(() => {
    if (timer) clearInterval(timer);
    if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVisible);
  });

  const readState = $derived(loadError ? "could_not_look" : (resp?.read_state ?? null));
  const why = $derived(loadError ?? resp?.why ?? null);
  const rows = $derived(!loadError && Array.isArray(resp?.rows) ? resp!.rows! : []);
  const unknownCount = $derived(rows.filter((r) => r.state === "unknown").length);
</script>

<div class="panel pend" data-testid="pending-panel">
  <div class="ph">⏳ Pending trades · {readState === "read" ? rows.length : DASH}
    <span class="muted small">approved desk / macro limits not yet filled{resp?.as_of && !loadError ? ` · as of ${resp.as_of}` : ""}</span>
  </div>

  {#if loading && !resp && !loadError}
    <div class="muted pad small">Loading…</div>
  {:else if readState === "could_not_look"}
    <div class="err pad small" data-testid="pending-could-not-look">could not look — <span class="mono">{why ?? DASH}</span></div>
  {:else if readState === "empty"}
    <div class="muted pad small" data-testid="pending-empty">No approved limit orders are waiting.</div>
  {:else if readState === null}
    <div class="err pad small">The bot did not report a read state for this response.</div>
  {:else}
    {#if unknownCount > 0}
      <div class="warn pad small">⚠ {unknownCount} row(s) could not be checked against the order-package journal (shown as unknown, not as waiting).</div>
    {/if}
    {#if resp?.packages_read_state && resp.packages_read_state !== "read"}
      <div class="muted pad small">Order-package join: {resp.packages_read_state}.</div>
    {/if}
    {#if rows.length === 0}
      <div class="muted pad small">No rows.</div>
    {:else}
      <div class="scroll">
        <table>
          <thead><tr><th>Symbol</th><th>Side</th><th class="r">Limit</th><th class="r hide-sm">SL</th><th class="r hide-sm">TP</th><th>State</th><th class="hide-sm">Accounts</th><th class="hide-sm">Approved</th><th>Good till</th></tr></thead>
          <tbody>
            {#each rows as r (r.id)}
              {@const sv = stateView(r.state)}
              <tr class="click" class:openrow={open[r.id]} onclick={() => (open[r.id] = !open[r.id])} tabindex="0" role="button" aria-expanded={!!open[r.id]}
                onkeydown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open[r.id] = !open[r.id]; } }}>
                <td class="sym">{open[r.id] ? "▾" : "▸"} {r.symbol ?? DASH}</td>
                <td class={sideLabel(r.side) === "SHORT" ? "neg" : sideLabel(r.side) === "LONG" ? "pos" : ""}>{sideLabel(r.side)}</td>
                <td class="r mono">{r.limit_price == null ? DASH : money(r.limit_price)}</td>
                <td class="r mono hide-sm">{r.stop_loss == null ? DASH : money(r.stop_loss)}</td>
                <td class="r mono hide-sm">{r.take_profit == null ? DASH : money(r.take_profit)}</td>
                <td><span class="badge {sv.tone}">{sv.label}</span></td>
                <td class="muted small hide-sm">{r.accounts?.length ? r.accounts.join(", ") : DASH}</td>
                <td class="muted hide-sm">{agoFromIso(r.approved_at)}</td>
                <td class="muted">{goodTillText(r.good_till, now)}</td>
              </tr>
              {#if open[r.id]}
                <tr class="detail"><td colspan="9">
                  <div class="kv small"><span class="muted">Source</span> {sourceLabel(r.source)} · <span class="muted">Order type</span> {r.order_type ?? DASH} · <span class="muted">Packet</span> <span class="mono">{r.packet_id ?? DASH}</span>{r.brief_id ? ` · brief ${r.brief_id}` : ""}</div>
                  <div class="kv small"><span class="muted">Stop / target</span> {r.stop_loss == null ? DASH : money(r.stop_loss)} / {r.take_profit == null ? DASH : money(r.take_profit)} · <span class="muted">Accounts</span> {r.accounts?.length ? r.accounts.join(", ") : DASH} · <span class="muted">Approved</span> {agoFromIso(r.approved_at)}</div>
                  <div class="kv small"><span class="muted">Order package</span> <span class="mono">{r.order_package_id ?? DASH}</span> · <span class="muted">Package status</span> {r.package_status ?? DASH} · <span class="muted">Linked trade</span> {r.linked_trade_id ?? DASH}</div>
                  {#if r.approval_quote}<div class="quote small">“{r.approval_quote}”</div>{/if}
                  {#if r.decision_id}<div class="small"><button class="lnk" onclick={(e) => { e.stopPropagation(); gotoDetail("Strategies & Models", "Desk decisions"); }}>Open Desk decisions ({r.decision_id})</button></div>{/if}
                </td></tr>
              {/if}
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
  {/if}
</div>

<style>
  .pend { padding: 0 0 6px; }
  .ph { font-weight: 600; padding: 12px 14px 6px; display: flex; gap: 10px; align-items: baseline; flex-wrap: wrap; }
  .small { font-size: 12px; }
  .pad { padding: 8px 14px; }
  .err { color: var(--neg); }
  .warn { color: #e0a800; }
  .scroll { overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { padding: 6px 8px; text-align: left; white-space: nowrap; }
  th { color: var(--muted); font-weight: 500; border-bottom: 1px solid var(--border); font-size: 12px; }
  tbody tr { border-bottom: 1px solid var(--border); }
  tr.click { cursor: pointer; }
  tr.click:hover, tr.openrow { background: var(--panel-2); }
  .r { text-align: right; }
  .sym { font-weight: 600; }
  tr.detail td { white-space: normal; padding: 6px 14px 12px; display: table-cell; }
  .kv { margin-top: 3px; }
  .quote { margin-top: 6px; color: var(--muted); font-style: italic; }
  .badge { font-size: 11px; padding: 1px 8px; border-radius: 999px; border: 1px solid var(--border); white-space: nowrap; }
  .badge.ok { color: var(--pos); border-color: var(--pos); }
  .badge.warn { color: #e0a800; border-color: #e0a800; }
  .lnk { all: unset; cursor: pointer; color: var(--accent); }
  @media (max-width: 760px) { .hide-sm { display: none; } th, td { padding: 6px 5px; } }
</style>
