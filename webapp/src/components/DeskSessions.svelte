<script lang="ts">
  // Overview → Last 24 h of desk sessions (operator 2026-12-04). One row per desk session (a packet), opening into
  // a card: time, trigger / packet, the decision(s) made, implemented or not, order / fill result, links.
  // Reads GET /api/bot/desk/decisions (since = 24 h ago) through api.ts, polled every 60 s while visible.
  // Outcome fields (implemented / order_status / fill, backend #31451) are null-safe: unknown renders "—",
  // never "not implemented" and never 0. read_state is shown; a thrown read is "could not look".
  import { onMount, onDestroy } from "svelte";
  import { api } from "../lib/api";
  import { money, DASH } from "../lib/format";
  import { gotoDetail } from "../lib/nav";
  import {
    groupSessions, decisionsText, implementedSummary, implementedText, altText, symbolSide, utcStamp,
    packetHref, actionKind, areaLabel, fmtR, SESSION_PAGE, DESK_LIMIT_MAX, deskHasMore, deskNextPage, type DeskResponse,
  } from "../lib/desk";

  const POLL_MS = 60_000;
  let limit = $state(200); // grows by 200 (max 1000) when "Load more" runs past a truncated read
  let shown = $state(SESSION_PAGE);
  let resp = $state<DeskResponse | null>(null);
  let loadError = $state<string | null>(null);
  let loading = $state(true);
  let open = $state<Record<string, boolean>>({});

  let seq = 0;
  async function load() {
    const mine = ++seq;
    try {
      const r = await api.deskDecisions({ limit, since: new Date(Date.now() - 24 * 3600e3).toISOString() });
      if (mine !== seq) return;
      resp = r;
      loadError = null;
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
  const sessions = $derived(groupSessions(rows));
  const truncated = $derived(rows.length >= limit && limit >= DESK_LIMIT_MAX);
  const hasMore = $derived(deskHasMore(shown, sessions.length, rows.length, limit));
  function loadMore() {
    const n = deskNextPage(shown, sessions.length, rows.length, limit);
    shown = n.shown;
    if (n.limit !== limit) { limit = n.limit; loading = true; load(); }
  }
</script>

<div class="panel ds" data-testid="sessions-panel">
  <div class="ph">🗂 Desk sessions · last 24 h · {readState === "read" ? sessions.length : DASH}
    <span class="muted small">every scan / macro desk decision, with what became of it</span>
  </div>

  {#if loading && !resp && !loadError}
    <div class="muted pad small">Loading…</div>
  {:else if readState === "could_not_look"}
    <div class="err pad small" data-testid="sessions-could-not-look">could not look — <span class="mono">{why ?? DASH}</span></div>
  {:else if readState === "empty"}
    <div class="muted pad small" data-testid="sessions-empty">No desk decisions recorded in the last 24 h.</div>
  {:else if readState === null}
    <div class="err pad small">The bot did not report a read state for this response.</div>
  {:else}
    {#if truncated}<div class="muted pad small">Only the newest {limit} decisions were read; older sessions in the window may be missing.</div>{/if}
    {#if resp?.outcomes_read_state && resp.outcomes_read_state !== "read"}
      <div class="muted pad small">Order / fill outcomes: {resp.outcomes_read_state} — shown as "{DASH}" where unknown.</div>
    {:else if rows.length > 0 && rows.every((r) => r.implemented === undefined)}
      <div class="muted pad small">This bot does not send order / fill outcomes yet — shown as "{DASH}".</div>
    {/if}
    {#if sessions.length === 0}
      <div class="muted pad small">No sessions match.</div>
    {:else}
      <div class="list">
        {#each sessions.slice(0, shown) as s (s.key)}
          {@const first = s.rows[0]}
          <div class="sess">
            <button class="srow" onclick={() => (open[s.key] = !open[s.key])} aria-expanded={!!open[s.key]}>
              <span class="chev">{open[s.key] ? "▾" : "▸"}</span>
              <span class="when mono">{utcStamp(s.latest)}</span>
              <span class="badge">{areaLabel(first)}</span>
              <span class="trig muted">{first.trigger_event ?? DASH}</span>
              <span class="sym">{[...new Set(s.rows.map((r) => r.symbol).filter(Boolean))].join(", ") || DASH}</span>
              <span class="dec">{decisionsText(s.rows)}</span>
              <span class="impl muted">{implementedSummary(s.rows)}</span>
            </button>
            {#if open[s.key]}
              <div class="card">
                <div class="small muted">Packet <span class="mono">{s.packet_id ?? DASH}</span>{first.role ? ` · ${first.role}` : ""}</div>
                {#each s.rows as r (r.decision_id)}
                  {@const href = packetHref(r)}
                  <div class="dcard">
                    <div class="dh">
                      <span class="mono">{utcStamp(r.judged_at)}</span>
                      <b>{symbolSide(r)}</b>
                      <span class="badge {actionKind(r.action)}">{r.action ?? DASH}</span>
                      <span class="badge impl-{r.implemented === true ? 'yes' : r.implemented === false ? 'no' : 'unk'}">{implementedText(r.implemented)}</span>
                    </div>
                    <div class="kv small"><span class="muted">Best alternative</span> <span class="mono">{altText(r.best_alt)}</span> · <span class="muted">chosen</span> <span class="mono">{fmtR(r.chosen_mean_r)}</span></div>
                    <div class="kv small">
                      <span class="muted">Order</span> {r.order_status ?? DASH}{r.refusal_reason ? ` (${r.refusal_reason})` : ""}
                      · <span class="muted">Package</span> <span class="mono">{r.order_package_id ?? DASH}</span>
                      · <span class="muted">Fill</span> {r.fill ? `${r.fill.qty ?? DASH} @ ${r.fill.price == null ? DASH : money(r.fill.price)} · ${utcStamp(r.fill.filled_at)}` : DASH}
                      · <span class="muted">Accounts</span> {r.accounts?.length ? r.accounts.join(", ") : DASH}
                    </div>
                    {#if r.reason}<div class="reason small">{r.reason}</div>{/if}
                    <div class="kv small">
                      <span class="muted">Verdict</span> {r.verdict ?? DASH}{r.verdict_detail ? ` (${r.verdict_detail})` : ""}
                      {#if href} · <a {href} target="_blank" rel="noopener noreferrer">packet</a>{/if}
                      · <button class="lnk" onclick={() => gotoDetail("Strategies & Models", "Desk decisions")}>Desk decisions</button>
                    </div>
                  </div>
                {/each}
              </div>
            {/if}
          </div>
        {/each}
      </div>
      {#if hasMore}
        <button class="more" onclick={loadMore} disabled={loading}>{loading ? "Loading…" : "Load more"}</button>
      {/if}
    {/if}
  {/if}
</div>

<style>
  .ds { padding: 0 0 6px; }
  .ph { font-weight: 600; padding: 12px 14px 6px; display: flex; gap: 10px; align-items: baseline; flex-wrap: wrap; }
  .small { font-size: 12px; }
  .pad { padding: 8px 14px; }
  .err { color: var(--neg); }
  .list { display: flex; flex-direction: column; }
  .sess { border-top: 1px solid var(--border); }
  .srow { all: unset; box-sizing: border-box; width: 100%; cursor: pointer; display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: center; padding: 8px 14px; font-size: 13px; }
  .srow:hover { background: var(--panel-2); }
  .chev { width: 1em; }
  .when { font-size: 12px; }
  .sym { font-weight: 600; }
  .impl { font-size: 12px; margin-left: auto; }
  .card { padding: 4px 14px 12px 32px; display: flex; flex-direction: column; gap: 8px; }
  .dcard { border: 1px solid var(--border); border-radius: 8px; padding: 8px 10px; display: flex; flex-direction: column; gap: 4px; }
  .dh { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; font-size: 13px; }
  .kv { line-height: 1.4; }
  .reason { line-height: 1.4; color: var(--text); }
  .badge { font-size: 11px; padding: 1px 8px; border-radius: 999px; border: 1px solid var(--border); white-space: nowrap; }
  .badge.trade { color: var(--pos); border-color: var(--pos); }
  .badge.no_trade { color: var(--muted); }
  .badge.impl-yes { color: var(--pos); border-color: var(--pos); }
  .badge.impl-no { color: #e0a800; border-color: #e0a800; }
  .badge.impl-unk { color: var(--muted); }
  a, .lnk { color: var(--accent); }
  .more { display: block; width: 100%; text-align: left; background: none; border: none; border-top: 1px solid var(--border); color: var(--accent); cursor: pointer; font-size: 12.5px; padding: 8px 14px; }
  .more:hover { text-decoration: underline; }
  .more:disabled { opacity: 0.6; cursor: default; text-decoration: none; }
  .lnk { all: unset; cursor: pointer; color: var(--accent); }
  @media (max-width: 760px) { .impl { margin-left: 0; width: 100%; } .card { padding-left: 14px; } }
</style>
