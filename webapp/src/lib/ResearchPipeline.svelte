<script lang="ts">
  // UI-RESEARCH-PIPELINE-VIEW: last-24h research results + next queued units (full detail, Load more).
  // Reads GET /api/bot/research/pipeline; a failed read is "could not look", never an empty list.
  import { onMount } from "svelte";
  import { api } from "./api";
  import { isRefusal, refusalText } from "./workReorder";

  const DASH = "—";
  const PAGE = 10;
  let rs = $state<"loading" | "read" | "partial" | "error">("loading");
  let recent = $state<any[]>([]);
  let queue = $state<any[]>([]);
  let total = $state<number | null>(null);
  let hasMore = $state(false);
  let basis = $state("");
  let open = $state<Record<string, boolean>>({});
  let busy = $state(false);
  let msg = $state<string | null>(null);

  async function move(id: string, dir: "up" | "down") {
    if (busy) return;
    busy = true; msg = null;
    try {
      const r = await api.researchReorder(id, dir);
      if (isRefusal(r)) msg = `${id} not moved — ${refusalText(r)}`;
    } catch (e) { msg = `${id} not moved — could not reach the bot (${e instanceof Error ? e.message : String(e)})`; }
    busy = false;
    await load(0, Math.max(queue.length, PAGE));
  }

  async function load(offset: number, size = PAGE) {
    busy = true;
    try {
      const r = await api.researchPipeline(offset, size);
      if (r.status !== 200 || !r.body || r.body.read_state === "could_not_look") { rs = "error"; return; }
      const b = r.body;
      if (offset === 0) { recent = b.recent ?? []; queue = b.queue ?? []; } else { queue = [...queue, ...(b.queue ?? [])]; }
      total = b.queueTotal ?? null; hasMore = !!b.hasMore; basis = b.order_basis ?? "";
      rs = b.read_state === "partial" ? "partial" : "read";
    } catch { rs = "error"; } finally { busy = false; }
  }
  onMount(() => { load(0); });

  const v = (x: any) => (x === null || x === undefined || x === "" ? DASH : String(x));
  function metrics(m: any): string {
    if (!m || typeof m !== "object") return DASH;
    return Object.entries(m).slice(0, 4).map(([k, x]) => `${k} ${typeof x === "number" ? +x.toFixed(3) : String(x)}`).join(" · ") || DASH;
  }
</script>

<div class="wh">🧪 Research pipeline · {total ?? DASH} queued</div>
{#if rs === "loading"}
  <div class="muted small">Loading…</div>
{:else if rs === "error"}
  <div class="muted small">could not look — /api/bot/research/pipeline did not answer.</div>
{:else}
  <div class="sec">Results, last 24h ({recent.length})</div>
  {#each recent as r (r.id)}
    <div class="wrow" title={r.resultNote ?? ""}>
      <span class="mono wid">{r.id}</span>
      <span class="verd {r.verdict}">{v(r.verdict)}</span>
      <span class="muted">{metrics(r.metrics)}</span>
    </div>
  {:else}
    <div class="muted small">No result landed in the last 24h.</div>
  {/each}

  <div class="sec">Next in queue</div>
  {#each queue as u (u.id)}
    <div class="qwrap">
      <button class="qrow" type="button" onclick={() => (open[u.id] = !open[u.id])}>
        <span class="muted">{u.position}.</span> <span class="mono wid">{u.id}</span>
        <span class="muted">{v(u.status)} · P{v(u.priority)} · {v(u.backend)}</span>
        <div class="qt">{v(u.title)}</div>
      </button>
      <span class="mv">
        <button type="button" title="Move up" aria-label="Move up" disabled={busy} onclick={() => move(u.id, "up")}>▲</button>
        <button type="button" title="Move down" aria-label="Move down" disabled={busy} onclick={() => move(u.id, "down")}>▼</button>
      </span>
    </div>
    {#if open[u.id]}
      <div class="detail">
        <div><b>Testing:</b> {v(u.question)}</div>
        <div><b>Decision rule:</b> {v(u.decisionRule?.text)} <span class="muted">({v(u.decisionRule?.id)})</span></div>
        <div><b>Thresholds:</b> n={v(u.thresholds?.expectedN)} · min effect {v(u.thresholds?.minDetectableEffect)} · power {v(u.thresholds?.powerState)}</div>
        <div><b>Data:</b> {v(u.data?.population)}{u.data?.store ? ` · store ${u.data.store}` : ""}{u.data?.workflow ? ` · ${u.data.workflow}` : ""}
          {#if u.data?.inputs && Object.keys(u.data.inputs).length}<span class="muted"> ({Object.entries(u.data.inputs).map(([k, x]) => `${k}=${x}`).join(", ")})</span>{/if}</div>
        <div><b>Runs on:</b> {v(u.backend)}{u.estMinutes ? ` · ~${u.estMinutes} min` : ""}</div>
        {#if u.link}<a href={u.link} target="_blank" rel="noopener">unit file</a>{/if}
      </div>
    {/if}
  {/each}
  {#if hasMore}
    <button class="more" type="button" disabled={busy} onclick={() => load(queue.length)}>Load more ({(total ?? 0) - queue.length} left)</button>
  {/if}
  {#if msg}<div class="muted small">{msg}</div>{/if}
  {#if basis}<div class="muted small">order: {basis}</div>{/if}
  {#if rs === "partial"}<div class="muted small">partial: some unit files could not be read</div>{/if}
{/if}

<style>
  .wh { font-weight: 600; font-size: 12.5px; margin-bottom: 4px; }
  .sec { font-size: 11.5px; font-weight: 600; margin: 8px 0 2px; opacity: 0.8; }
  .wrow { font-size: 12.5px; display: flex; gap: 6px; flex-wrap: wrap; padding: 2px 0; }
  .qrow { display: block; width: 100%; text-align: left; background: none; border: 0; color: inherit; font: inherit; font-size: 12.5px; padding: 3px 0; cursor: pointer; }
  .qwrap { display: flex; align-items: flex-start; gap: 4px; }
  .qwrap .qrow { flex: 1; min-width: 0; }
  .mv { display: flex; gap: 2px; } .mv button { background: none; border: 1px solid var(--border, #8884); color: inherit; border-radius: 4px; cursor: pointer; font-size: 11px; padding: 2px 6px; }
  .qt { opacity: 0.85; }
  .detail { font-size: 12px; line-height: 1.45; padding: 4px 8px 8px; border-left: 2px solid var(--accent); margin: 2px 0 6px; display: grid; gap: 3px; }
  .verd { font-weight: 600; }
  .more { font-size: 11.5px; background: none; border: 0; color: var(--accent); cursor: pointer; padding: 4px 0; }
  .muted { opacity: 0.65; } .small { font-size: 11.5px; } .mono { font-family: ui-monospace, monospace; }
</style>
