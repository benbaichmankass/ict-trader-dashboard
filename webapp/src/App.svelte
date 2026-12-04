<script lang="ts">
  import Overview from "./routes/Overview.svelte";
  import Trades from "./routes/Trades.svelte";
  import Performance from "./routes/Performance.svelte";
  import Positions from "./routes/Positions.svelte";
  import Strategies from "./routes/Strategies.svelte";
  import Accounts from "./routes/Accounts.svelte";
  import Signals from "./routes/Signals.svelte";
  import News from "./routes/News.svelte";
  import Reports from "./routes/Reports.svelte";
  import OrderPackages from "./routes/OrderPackages.svelte";
  import DeskDecisions from "./routes/DeskDecisions.svelte";
  import Insights from "./routes/Insights.svelte";
  import Roadmap from "./routes/Roadmap.svelte";
  import Segmented from "./components/Segmented.svelte";
  import Work from "./routes/Work.svelte";
  import Prop from "./routes/Prop.svelte";
  import Health from "./routes/Health.svelte";
  import Logs from "./routes/Logs.svelte";
  import DataExplorer from "./routes/DataExplorer.svelte";
  import GPUSpend from "./routes/GPUSpend.svelte";
  import Models from "./routes/Models.svelte";
  import ExitLadder from "./routes/ExitLadder.svelte";
  import Backtesting from "./routes/Backtesting.svelte";
  import Promotion from "./routes/Promotion.svelte";
  import Runbooks from "./routes/Runbooks.svelte";
  import WakeSwitches from "./routes/WakeSwitches.svelte";
  import System from "./routes/System.svelte";
  import FeatureImpact from "./routes/FeatureImpact.svelte";
  import SignalsCatalog from "./routes/SignalsCatalog.svelte";
  import WorkTopics from "./routes/WorkTopics.svelte";
  import WorkOverview from "./components/WorkOverview.svelte";
  import WorkDecisions from "./components/WorkDecisions.svelte";
  import WorkPlans from "./components/WorkPlans.svelte";
  import WorkThisWeek from "./components/WorkThisWeek.svelte";
  import WorkGates from "./components/WorkGates.svelte";
  import WorkRD from "./components/WorkRD.svelte";
  import WorkPipelineMap from "./components/WorkPipelineMap.svelte";
  import Gates from "./routes/Gates.svelte";
  import SectionLanding from "./components/SectionLanding.svelte";
  import Placeholder from "./components/Placeholder.svelte";
  import LoginPanel from "./components/LoginPanel.svelte";
  import SignIn from "./routes/SignIn.svelte";
  import Devices from "./routes/Devices.svelte";
  import { currentToken as currentDeviceToken, onUnauthorized } from "./lib/session";
  import { nav, gotoSection, gotoDetail, SECTION_NAMES, SECTIONS, isSpecial, IMPLEMENTED_PAGES } from "./lib/nav";
  import { getBotApiUrl, setBotApiUrl } from "./lib/config";
  import { authPrompt, session, initSession } from "./lib/auth";

  // Re-seed the session store from localStorage before anything fetches, so the
  // first render already knows whether it can send a bearer.
  initSession();

  let showSettings = $state(false);

  // Work + Roadmap share one tab (UI-UPGRADE-1). An old `#/Roadmap` link opens
  // the Roadmap view; parseHash() already maps the section onto Work.
  // "Overview" = the JTA console's overview page (UI-REDESIGN-2026-11 WORK), the
  // default; "Work" keeps the full register.
  const WORK_VIEWS = [
    { value: "overview", label: "Overview" },
    // Work-queue tabs (bot PR #25354 § "Work queue tabs (SPA)"): Decisions, This week;
    // R&D registry / Plans slot in here as their routes land (Gates is Admin's).
    { value: "decisions", label: "Decisions" },
    { value: "week", label: "This week" },
    { value: "gates", label: "Gates" },
    { value: "plans", label: "Plans" },
    { value: "rd", label: "R&D registry" },
    { value: "pipeline", label: "Pipeline map" },
    { value: "work", label: "Work" },
    { value: "roadmap", label: "Roadmap" },
    { value: "topics", label: "Topics & insights" },
    { value: "gpu", label: "GPU spend" },
  ];
  let workView = $state(
    typeof location !== "undefined" && location.hash.replace(/^#\/?/, "").startsWith("Roadmap") ? "roadmap" : "overview",
  );

  // A gated read that came back 401/403 raises `authPrompt`; opening Settings
  // is how the form gets in front of the operator. This is the whole "401
  // handler returns the viewer to the form" path — the store is set in
  // `auth.ts::handleUnauthorized`, called from the one chokepoint in `api.ts`.
  $effect(() => {
    if ($authPrompt) showSettings = true;
  });
  // UI-UPGRADE-1-AUTH: Google + passkey device session. Opt-in from Settings
  // only — the dashboard stays fully usable signed out while the API's
  // whole-site gate (SITE_AUTH_ENFORCE) is OFF.
  let deviceSignedIn = $state(currentDeviceToken() != null);
  let showDeviceSignIn = $state(false);
  onUnauthorized(() => {
    deviceSignedIn = false;
  });
  let sidebarOpen = $state(false);
  // Desktop collapse (mobile uses the off-canvas `sidebarOpen` drawer above).
  const COLLAPSE_KEY = "ict.sidebarCollapsed";
  function loadCollapsed(): boolean {
    try { return localStorage.getItem(COLLAPSE_KEY) === "1"; } catch { return false; }
  }
  let sidebarCollapsed = $state(loadCollapsed());
  let vw = $state(typeof window !== "undefined" ? window.innerWidth : 1024);
  const isMobile = $derived(vw <= 760);
  const menuExpanded = $derived(isMobile ? sidebarOpen : !sidebarCollapsed);
  function toggleSidebar() {
    if (isMobile) {
      sidebarOpen = !sidebarOpen;
      return;
    }
    sidebarCollapsed = !sidebarCollapsed;
    try { localStorage.setItem(COLLAPSE_KEY, sidebarCollapsed ? "1" : "0"); } catch { /* storage blocked */ }
  }
  let apiUrlInput = $state(getBotApiUrl());

  function saveSettings() {
    setBotApiUrl(apiUrlInput);
    location.reload();
  }

  // Map an implemented detail page name → its component.
  const DETAIL: Record<string, any> = {
    Performance,
    Reports,
    Strategies,
    News,
    Accounts,
    Positions,
    Trades,
    Signals,
    "Order Packages": OrderPackages,
    "Desk decisions": DeskDecisions,
    Insights,
    Prop,
    Health,
    Logs,
    "Data Explorer": DataExplorer,
    "GPU Spend": GPUSpend,
    Models,
    "Exit Ladder": ExitLadder,
    Backtesting,
    Promotion,
    Runbooks,
    "Feature Impact": FeatureImpact,
    "Signals Catalog": SignalsCatalog,
    "Wake Switches": WakeSwitches,
    System,
    Gates,
  };

  // Settings is reachable from the top bar too: on phones the drawer's footer
  // can sit under the browser toolbar, and the panel opens in the main column,
  // so close the drawer and bring the panel into view.
  function toggleSettings() {
    showSettings = !showSettings;
    sidebarOpen = false;
    if (showSettings) window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function pickSection(s: string) {
    gotoSection(s);
    sidebarOpen = false;
  }
</script>

<svelte:window bind:innerWidth={vw} />

<div class="layout" class:collapsed={sidebarCollapsed}>
  <!-- Left sidebar (8 sections), collapsible: off-canvas drawer on mobile, hide/show on desktop -->
  <aside class="sidebar" class:open={sidebarOpen} id="sidebar">
    <div class="brand">
      <span class="logo">◆</span><strong>ICT&nbsp;Trader</strong>
      <button
        class="collapse"
        aria-label="Collapse sidebar"
        aria-expanded={!sidebarCollapsed}
        aria-controls="sidebar"
        title="Collapse sidebar"
        onclick={toggleSidebar}
      >«</button>
    </div>
    <div class="navlist">
      {#each SECTION_NAMES as s (s)}
        <button class="navitem" class:active={$nav.section === s} onclick={() => pickSection(s)}>{s}</button>
      {/each}
    </div>
    <div class="side-foot">
      <button class="gear" title="Settings" onclick={toggleSettings}>
        ⚙ Settings{#if $authPrompt}<span class="lock" title="A tab needs a signed-in session">🔒</span>{:else if $session}<span class="sig" title="Signed in">●</span>{/if}
      </button>
    </div>
  </aside>

  {#if sidebarOpen}
    <div
      class="scrim"
      role="button"
      tabindex="-1"
      aria-label="Close menu"
      onclick={() => (sidebarOpen = false)}
      onkeydown={(e) => e.key === "Escape" && (sidebarOpen = false)}
    ></div>
  {/if}

  <div class="main-wrap">
    <header class="topbar">
      <button class="ham" aria-label="Menu" aria-expanded={menuExpanded} aria-controls="sidebar" onclick={toggleSidebar}>☰</button>
      <div class="crumbs">
        <button class="crumb" onclick={() => pickSection($nav.section)}>{$nav.section}</button>
        {#if $nav.detail}<span class="sep">/</span><span class="crumb cur">{$nav.detail}</span>{/if}
      </div>
      <button class="topgear" title="Settings" aria-label="Settings" onclick={toggleSettings}>
        ⚙{#if $authPrompt}<span class="lock">🔒</span>{:else if $session}<span class="sig">●</span>{/if}
      </button>
    </header>

    {#if showSettings}
      <div class="settings panel">
        <label for="apiurl">Bot API base URL</label>
        <div class="row">
          <input id="apiurl" class="mono" bind:value={apiUrlInput} placeholder="https://ict-bot.duckdns.org" />
          <button class="save" onclick={saveSettings}>Save &amp; reload</button>
        </div>
        <p class="muted">Browser-direct HTTPS to the bot. Leave blank for the built-in default.</p>
        <div class="devsession">
          {#if deviceSignedIn}
            <p class="muted">Signed in on this device (Google + passkey).</p>
            <Devices />
          {:else if showDeviceSignIn}
            <SignIn onsignedin={() => { deviceSignedIn = true; showDeviceSignIn = false; }} />
            <button class="save" onclick={() => (showDeviceSignIn = false)}>Cancel</button>
          {:else}
            <button class="save" onclick={() => (showDeviceSignIn = true)}>Sign in with Google + passkey</button>
          {/if}
        </div>
        <LoginPanel />
      </div>
    {/if}

    <main>
      {#if $nav.section === "Overview"}
        <Overview />
      {:else if $nav.section === "Work"}
        <!-- UI-UPGRADE-1: Roadmap folded into Work — one tab, two views. -->
        <div class="worktabs"><Segmented options={WORK_VIEWS} bind:value={workView} /></div>
        {#if workView === "roadmap"}<Roadmap />{:else if workView === "gpu"}<GPUSpend />{:else if workView === "topics"}<WorkTopics />{:else if workView === "overview"}<WorkOverview />{:else if workView === "decisions"}<WorkDecisions />{:else if workView === "week"}<WorkThisWeek />{:else if workView === "gates"}<WorkGates />{:else if workView === "plans"}<WorkPlans />{:else if workView === "rd"}<WorkRD />{:else if workView === "pipeline"}<WorkPipelineMap />{:else}<Work />{/if}
      {:else if isSpecial($nav.section)}
        <Placeholder page={$nav.section} />
      {:else if $nav.detail == null && (SECTIONS[$nav.section] ?? []).length === 1 && DETAIL[SECTIONS[$nav.section][0]]}
        <!-- A section with ONE page opens it directly: a landing with a single card is a dead click
             (operator, 2026-11-09, after Insights/Reports left Performance). -->
        {@const Only = DETAIL[SECTIONS[$nav.section][0]]}
        <div class="detail"><Only /></div>
      {:else if $nav.detail == null}
        <SectionLanding section={$nav.section} />
      {:else if IMPLEMENTED_PAGES.has($nav.detail) && DETAIL[$nav.detail]}
        {@const Comp = DETAIL[$nav.detail]}
        <div class="detail">
          <button class="back" onclick={() => pickSection($nav.section)}>← {$nav.section}</button>
          <Comp />
        </div>
      {:else}
        <div class="detail">
          <button class="back" onclick={() => pickSection($nav.section)}>← {$nav.section}</button>
          <Placeholder page={$nav.detail} />
        </div>
      {/if}
    </main>

    <footer class="muted">ICT Trader — Svelte SPA · <span class="mono">{getBotApiUrl()}</span></footer>
  </div>
</div>

<style>
  .layout { display: flex; min-height: 100vh; }
  .sidebar {
    width: 208px;
    flex-shrink: 0;
    background: var(--panel);
    border-right: 1px solid var(--border);
    display: flex;
    flex-direction: column;
    padding: 14px 10px;
    position: sticky;
    top: 0;
    height: 100vh;
    height: 100dvh;
  }
  .brand { display: flex; align-items: center; gap: 8px; font-size: 16px; padding: 4px 8px 14px; }
  .logo { color: var(--accent); }
  .collapse { margin-left: auto; background: none; border: 1px solid var(--border); color: var(--muted); border-radius: 8px; width: 28px; height: 28px; cursor: pointer; font-size: 14px; }
  .collapse:hover { color: var(--text); }
  .navlist { display: flex; flex-direction: column; gap: 2px; flex: 1; }
  .navitem {
    text-align: left;
    background: none;
    border: none;
    color: var(--muted);
    padding: 9px 10px;
    border-radius: 8px;
    cursor: pointer;
    font-size: 13.5px;
  }
  .navitem:hover { color: var(--text); background: var(--panel-2); }
  .navitem.active { color: var(--text); background: var(--panel-2); font-weight: 600; }
  .side-foot { border-top: 1px solid var(--border); padding-top: 8px; }
  .gear { width: 100%; text-align: left; background: none; border: none; color: var(--muted); padding: 8px 10px; border-radius: 8px; cursor: pointer; font-size: 13px; }
  .gear:hover { color: var(--text); }
  .lock { margin-left: 6px; }
  .sig { margin-left: 6px; color: var(--pos); }

  .main-wrap { flex: 1; min-width: 0; display: flex; flex-direction: column; max-width: 1120px; }
  .topbar { display: flex; align-items: center; gap: 10px; padding: 12px 16px 6px; }
  .ham { display: none; background: none; border: 1px solid var(--border); color: var(--text); border-radius: 8px; width: 34px; height: 34px; font-size: 16px; cursor: pointer; }
  .crumbs { display: flex; align-items: center; gap: 8px; font-size: 14px; }
  .crumb { background: none; border: none; color: var(--muted); cursor: pointer; font-size: 14px; padding: 0; }
  .crumb.cur { color: var(--text); font-weight: 600; }
  .sep { color: var(--muted); }

  main { padding: 8px 16px 20px; flex: 1; }
  .detail { display: flex; flex-direction: column; gap: 12px; }
  .back { align-self: flex-start; background: var(--panel-2); border: 1px solid var(--border); color: var(--text); border-radius: 8px; padding: 5px 12px; cursor: pointer; font-size: 13px; }

  .settings { margin: 6px 16px; padding: 14px; }
  .devsession { margin: 10px 0 14px; display: grid; gap: 8px; justify-items: start; }
  .settings label { display: block; margin-bottom: 6px; color: var(--muted); font-size: 12px; }
  .row { display: flex; gap: 8px; }
  .settings input { flex: 1; background: var(--panel-2); border: 1px solid var(--border); border-radius: 8px; color: var(--text); padding: 8px 10px; }
  .save { background: var(--accent); color: #fff; border: none; border-radius: 8px; padding: 8px 14px; cursor: pointer; }
  .settings p { margin: 8px 0 0; font-size: 12px; }

  footer { padding: 12px 16px; border-top: 1px solid var(--border); font-size: 12px; }
  .scrim { display: none; }
  .topgear { margin-left: auto; background: none; border: 1px solid var(--border); color: var(--muted); border-radius: 8px; padding: 4px 10px; cursor: pointer; font-size: 15px; }
  .topgear:hover { color: var(--text); }

  /* Desktop collapsed: hide the sidebar fully; the topbar ☰ brings it back. */
  @media (min-width: 761px) {
    .layout.collapsed .sidebar { display: none; }
    .layout:not(.collapsed) .ham { display: none; }
    .layout.collapsed .ham { display: inline-flex; align-items: center; justify-content: center; }
    .layout.collapsed .main-wrap { max-width: none; }
  }

  @media (max-width: 760px) {
    .collapse { display: none; }
    .sidebar {
      position: fixed;
      left: 0;
      top: 0;
      z-index: 30;
      transform: translateX(-100%);
      transition: transform 0.18s ease;
      box-shadow: 2px 0 12px rgba(0, 0, 0, 0.3);
    }
    .sidebar.open { transform: translateX(0); }
    .ham { display: inline-flex; align-items: center; justify-content: center; }
    .scrim { display: block; position: fixed; inset: 0; background: rgba(0, 0, 0, 0.45); z-index: 20; border: none; }
  }
  .worktabs { margin-bottom: 12px; }
</style>
