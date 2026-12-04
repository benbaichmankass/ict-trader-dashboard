<script lang="ts">
  // Desk decisions — read-only (issue #284). Reads GET /api/bot/desk/decisions
  // through api.ts (the one network chokepoint), polled every 60 s while the
  // page is visible. read_state is rendered, never inferred from row count; a
  // thrown read (404 before the bot route deploys, network) is could_not_look,
  // never an empty list. Null / missing → em dash.
  import { onMount, onDestroy } from "svelte";
  import { api } from "../lib/api";
  import {
    DESK_DASH, actionKind, isActionMatch, areaKey, areaLabel, altText, symbolSide, utcStamp,
    packetHref, matchesSymbol, countEntries, type DeskResponse, type DeskRow,
  } from "../lib/desk";
  import Segmented from "../components/Segmented.svelte";

  const POLL_MS = 60_000;
  const ACTION_OPTS = [
    { value: "all", label: "All" },
    { value: "trade", label: "Trade" },
    { value: "no_trade", label: "No-trade" },
  ];

  let actionFilter = $state("all");
  let area = $state("");
  let symbolQ = $state("");
  let fromDate = $state(""); // YYYY-MM-DD, UTC → `since`
  let toDate = $state(""); // client-side upper bound (the route only has `since`)

  let resp = $state<DeskResponse | null>(null);
  let loading = $state(true);
  let loadError = $state<string | null>(null);
  let lastFetched = $state<number | null>(null);
  let open = $state<Record<string, boolean>>({});

  let seq = 0;
  async function load(quiet = false) {
    const mine = ++seq;
    if (!quiet) loading = true;
    try {
      const r = await api.deskDecisions({ limit: 200, since: fromDate ? `${fromDate}T00:00:00Z` : null });
      if (mine !== seq) return;
      resp = r;
      loadError = null;
      lastFetched = Date.now();
    } catch (e) {
      if (mine !== seq) return;
      loadError = e instanceof Error ? e.message : String(e);
    } finally {
      if (mine === seq) loading = false;
    }
  }
  $effect(() => { fromDate; load(); });

  let timer: ReturnType<typeof setInterval> | null = null;
  function onVisible() { if (!document.hidden) load(true); }
  onMount(() => {
    timer = setInterval(() => { if (!document.hidden) load(true); }, POLL_MS);
    document.addEventListener("visibilitychange", onVisible);
  });
  onDestroy(() => {
    if (timer) clearInterval(timer);
    if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVisible);
  });

  // A thrown read wins over a stale payload: show could_not_look, not old rows as current.
  const readState = $derived(loadError ? "could_not_look" : (resp?.read_state ?? null));
  const why = $derived(loadError ?? resp?.why ?? null);
  const allRows = $derived<DeskRow[]>(!loadError && Array.isArray(resp?.rows) ? resp!.rows! : []);
  const areas = $derived([...new Set(allRows.map(areaKey))].sort());
  const rows = $derived(
    allRows.filter((r) => {
      if (!isActionMatch(r, actionFilter as "all" | "trade" | "no_trade")) return false;
      if (area && areaKey(r) !== area) return false;
      if (!matchesSymbol(r, symbolQ)) return false;
      if (toDate) {
        const t = Date.parse(r.judged_at ?? "");
        if (Number.isNaN(t) || t >= Date.parse(`${toDate}T00:00:00Z`) + 86_400_000) return false;
      }
      return true;
    }),
  );
  const byAction = $derived(loadError ? [] : countEntries(resp?.counts?.by_action));
  const byArea = $derived(loadError ? [] : countEntries(resp?.counts?.by_area));
</script>

<section>
  <div class="head">
    <h2>Desk decisions</h2>
    <span class="muted small">
      {#if lastFetched}updated {new Date(lastFetched).toISOString().slice(11, 19)}Z · {/if}polls every 60 s
    </span>
  </div>

  <div class="panel strip">
    <div class="stat"><span class="k">Total</span><span class="v" data-testid="desk-total">{typeof resp?.total === "number" && !loadError ? resp.total : DESK_DASH}</span></div>
    <div class="stat"><span class="k">State</span><span class="v state {readState ?? ''}" data-testid="desk-state">{readState ?? DESK_DASH}</span></div>
    <div class="stat wide">
      <span class="k">By action</span>
      <span class="chips">{#each byAction as [k, v] (k)}<span class="chip {actionKind(k)}">{k} {v}</span>{:else}{DESK_DASH}{/each}</span>
    </div>
    <div class="stat wide">
      <span class="k">By area</span>
      <span class="chips">{#each byArea as [k, v] (k)}<span class="chip">{k} {v}</span>{:else}{DESK_DASH}{/each}</span>
    </div>
  </div>

  <div class="controls">
    <Segmented options={ACTION_OPTS} bind:value={actionFilter} />
    <select bind:value={area} aria-label="Area">
      <option value="">All areas</option>
      {#each areas as a (a)}<option value={a}>{a}</option>{/each}
    </select>
    <input type="text" placeholder="Symbol" bind:value={symbolQ} aria-label="Symbol" />
    <label class="date">From <input type="date" bind:value={fromDate} /></label>
    <label class="date">To <input type="date" bind:value={toDate} /></label>
  </div>

  {#if readState === "could_not_look"}
    <div class="err panel" data-testid="desk-could-not-look">Could not look at the desk decisions: <span class="mono">{why ?? DESK_DASH}</span></div>
  {:else if loading && !resp}
    <div class="muted pad">Loading…</div>
  {:else if readState === "empty"}
    <div class="muted pad" data-testid="desk-empty">No decisions recorded yet{why ? ` — ${why}` : ""}</div>
  {:else if readState === null}
    <div class="err panel">The bot did not report a read state for this response.</div>
  {:else}
    {#if (resp?.unparseable_lines ?? 0) > 0}
      <div class="muted pad">{resp?.unparseable_lines} unparseable line(s) in the decision feed were skipped.</div>
    {/if}
    {#if rows.length === 0}
      <div class="muted pad">No decisions match these filters.</div>
    {:else}
      <div class="panel scroll">
        <table>
          <thead>
            <tr><th>Judged (UTC)</th><th>Area</th><th>Symbol</th><th>Action</th><th>Best alternative</th><th>Reason</th><th>Verdict</th><th>Packet</th></tr>
          </thead>
          <tbody>
            {#each rows as r (r.decision_id)}
              {@const href = packetHref(r)}
              <tr>
                <td class="mono">{utcStamp(r.judged_at)}</td>
                <td><span class="badge">{areaLabel(r)}</span></td>
                <td class="sym">{symbolSide(r)}</td>
                <td><span class="badge {actionKind(r.action)}">{r.action ?? DESK_DASH}</span></td>
                <td class="mono">{altText(r.best_alt)}</td>
                <td class="reason">
                  {#if r.reason}
                    <button class="lnk" class:clamp={!open[r.decision_id]} onclick={() => (open[r.decision_id] = !open[r.decision_id])} aria-expanded={!!open[r.decision_id]}>{r.reason}</button>
                  {:else}{DESK_DASH}{/if}
                </td>
                <td class="muted" title={r.verdict_detail ?? ""}>{r.verdict ?? DESK_DASH}</td>
                <td>{#if href}<a {href} target="_blank" rel="noopener noreferrer">packet</a>{:else}{DESK_DASH}{/if}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
  {/if}
</section>

<style>
  section { display: flex; flex-direction: column; gap: 14px; }
  .head { display: flex; align-items: baseline; justify-content: space-between; flex-wrap: wrap; gap: 10px; }
  h2 { margin: 0; font-size: 18px; }
  .small { font-size: 12px; }
  .strip { display: flex; flex-wrap: wrap; gap: 8px 24px; padding: 12px 14px; }
  .stat { display: flex; flex-direction: column; gap: 4px; min-width: 70px; }
  .stat.wide { flex: 1 1 200px; }
  .k { color: var(--muted); font-size: 12px; }
  .v { font-size: 18px; font-weight: 600; }
  .v.state { font-size: 14px; }
  .v.state.read { color: var(--pos); }
  .v.state.could_not_look { color: var(--neg); }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; font-size: 13px; }
  .chip, .badge { padding: 2px 8px; border-radius: 999px; background: var(--panel-2); border: 1px solid var(--border); font-size: 12px; white-space: nowrap; }
  .chip.trade, .badge.trade { color: var(--pos); border-color: var(--pos); }
  .chip.no_trade, .badge.no_trade { color: var(--muted); }
  .controls { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
  .controls input, .controls select { background: var(--panel); color: var(--text); border: 1px solid var(--border); border-radius: 6px; padding: 5px 8px; font-size: 13px; min-width: 0; }
  .controls input[type="text"] { width: 110px; }
  .date { color: var(--muted); font-size: 12px; display: inline-flex; gap: 4px; align-items: center; }
  .scroll { overflow-x: auto; padding: 4px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { padding: 8px 10px; text-align: left; vertical-align: top; }
  th { color: var(--muted); font-weight: 500; border-bottom: 1px solid var(--border); font-size: 12px; white-space: nowrap; }
  td:not(.reason) { white-space: nowrap; }
  tbody tr { border-bottom: 1px solid var(--border); }
  .sym { font-weight: 600; }
  .reason { min-width: 260px; max-width: 420px; }
  .lnk { all: unset; cursor: pointer; display: block; width: 100%; line-height: 1.35; }
  .lnk.clamp { display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  a { color: var(--accent); }
  .pad { padding: 16px; }
  .err { padding: 10px 12px; color: var(--neg); }
</style>
