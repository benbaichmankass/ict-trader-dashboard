// Navigation model — mirrors streamlit_app.py's SECTIONS / PAGE_DESC: a left
// sidebar of sections, each a landing of summary cards that drill into detail
// sub-pages (except Overview / Roadmap / Learning / Work, which render
// directly).
//
// ⚠️ ONE DELIBERATE DIVERGENCE, recorded rather than left for someone to trip
// over: `Work` is SPA-ONLY. It has no Streamlit counterpart, so this file no
// longer mirrors streamlit_app.py *exactly* and the previous version of this
// comment claiming it did would now be false. The work view is the read half of
// the operating layer's visibility phase, and that phase builds on the SPA
// because retiring the Streamlit consumer is part of a later phase — adding a
// Streamlit twin would be work aimed at a surface already scheduled for
// archiving. If the two are ever reconciled, reconcile this comment too.

import { writable } from "svelte/store";

// Section → sub-pages. Empty list = special-cased view rendered directly.
export const SECTIONS: Record<string, string[]> = {
  Overview: [],
  Performance: ["Performance"],
  "Strategies & Models": ["Models", "Strategies", "Feature Impact", "Signals Catalog", "Order Packages", "Desk decisions", "Signals", "Backtesting", "News"],
  Accounts: ["Accounts", "Prop"],
  // Activity removed (operator 2026-11-09): Order Packages + Signals moved to Strategies & Models,
  // the closed-trade log (Trades) renders at the bottom of the Performance page.
  // UI-UPGRADE-1: Roadmap folded into Work (one tab; Roadmap is a toggle on it).
  // `#/Roadmap` links still resolve — parseHash() maps them onto Work.
  // GPU Spend moved into Work (UI-REDESIGN-2026-11 batch 1) as a third view of
  // the Work toggle in App.svelte — Work renders directly, so no sub-page card.
  Work: [],
  Learning: [],
  // Archive folded into Admin (operator 2026-11-09): Reports is the old-workflow report log.
  Admin: ["System", "Data Explorer", "Wake Switches", "Logs", "Health", "Runbooks", "Reports", "Gates"],
};
export const SECTION_NAMES = Object.keys(SECTIONS);

// One-line blurb per sub-page (mirrors PAGE_DESC).
export const PAGE_DESC: Record<string, string> = {
  Performance: "Analytics deep-dive: equity curve, win-rate, expectancy, per-strategy + per-symbol.",
  Insights: "AI-analyst narrative + grade for the book and each strategy.",
  Reports: "Consolidated /system-report executive reports (health + trading + ML).",
  Strategies: "Live-runtime per-strategy status, routing, P&L curve, review packet.",
  Models: "ML fleet — per-model stage, training metric, drift.",
  "Signals Catalog": "Every input the system reads — family, kind, timeframe, which strategies and models consume it, health and freshness.",
  "Feature Impact": "Which feature families each ML leans on, by asset class / ML type / stage — drill into features. Model-internal importance share, not edge.",
  "GPU Spend": "Spot-GPU training cost — per-session + monthly total vs the $10 cap.",
  "Exit Ladder": "ExitPlan laddered-vs-single-target soak (observe-only).",
  Backtesting: "Trainer-VM sweeps + on-demand /test runs.",
  Promotion: "Shadow-model promotion-readiness tracker.",
  News: "News-layer decisions (veto / boost / reduce) per actionable signal.",
  Accounts: "Per-account balance, realised/unrealised P&L, trade log.",
  Prop: "Breakout rule-distance cushion, report-back, journal.",
  Positions: "Open positions — full detail cards (entry/SL/TP/uPnL + decision).",
  Trades: "Closed-trade history (real / paper / prop).",
  "Order Packages": "Decision-level table with model scores + Claude grade.",
  "Desk decisions": "Every desk decision (trade or no-trade) with the best alternative it passed on and why.",
  Signals: "Recent ICT detections.",
  "Data Explorer": "Read-only browse of the federated canonical store.",
  Logs: "Merged pipeline + outcome log feed.",
  Health: "VM / service health + last-tick + snapshot checks.",
  System: "The system map: VMs, services, exchanges and the trade pipeline (static, from the console).",
  "Wake Switches": "Which events wake a Claude session — view and flip the console's wake switches.",
  Gates: "Live gate registry — every gate, where it sits, what it blocks, its authorization and the operator's keep/remove/report-only decision. Drift and unregistered gates pinned on top; decide in one press.",
  Runbooks: "Operating schematic, the work checklist and pipeline, and the operating rules.",
  Work: "THE live workflow page — with the product roadmap one toggle away (Roadmap was folded in here). Today's daily brief (what came due, and the unrouted count) at the top, then the manager checklist as the managers keep it (collapsed by default — open a row for full detail), the decisions waiting on you, the live work sessions with how stale each reading is, and the work store underneath. Read-only; carries its own as-of stamp, so it is as fresh as the last push plus ict-git-sync's ~5-minute pull.",
  Learning: "Trading + AI curriculum with per-resource progress.",
};

// Which detail sub-pages are actually implemented as SPA routes today. A card
// for an unimplemented page opens a "coming soon" placeholder — the section
// structure stays complete and pages fill in over time.
export const IMPLEMENTED_PAGES = new Set<string>([
  "Performance",
  "Reports",
  "Strategies",
  "News",
  "Accounts",
  "Positions",
  "Trades",
  "Signals",
  "Order Packages",
  "Desk decisions",
  "Insights",
  "Prop",
  "Health",
  "Logs",
  "Data Explorer",
  "GPU Spend",
  "Models",
  "Exit Ladder",
  "Backtesting",
  "Promotion",
  "Runbooks",
  "Feature Impact",
  "Signals Catalog",
  "Wake Switches",
  "System",
  "Gates",
]);

// Insights / Exit Ladder / Promotion / Positions are no longer in SECTIONS
// (so unreachable from nav); their components stay in the repo.
const SPECIAL_SECTIONS = new Set(["Overview", "Learning"]);
export function isSpecial(section: string): boolean {
  return SPECIAL_SECTIONS.has(section);
}

// Nav state: the current section, and (for card sections) the open detail page
// or null (= showing the card landing).
export interface Nav {
  section: string;
  detail: string | null;
}

function parseHash(): Nav {
  const raw = typeof location !== "undefined" ? decodeURIComponent(location.hash.replace(/^#\/?/, "")) : "";
  const [rawSec, det] = raw.split("/");
  const sec = rawSec === "Roadmap" ? "Work" : rawSec; // folded into Work
  // Old links into retired sections (Activity, Archive; 2026-11-09) land on the page's new home.
  if (!SECTION_NAMES.includes(sec) && det) {
    if (det === "Trades") return { section: "Performance", detail: null };
    const owner = SECTION_NAMES.find((s) => SECTIONS[s].includes(det));
    if (owner) return { section: owner, detail: det };
  }
  const section = SECTION_NAMES.includes(sec) ? sec : "Overview";
  const detail = det && SECTIONS[section]?.includes(det) ? det : null;
  return { section, detail };
}

// Report deep-link (`…/?report=<id>`) — the URL the bot's Telegram system-report
// ping points at. Parsed once from the query string on load; Reports.svelte
// consumes it to pre-select that report. Same `?report=` scheme the Streamlit
// app used, so the bot only had to swap the base URL to this SPA.
export function parseReportParam(): string | null {
  if (typeof location === "undefined") return null;
  try {
    return new URLSearchParams(location.search).get("report");
  } catch {
    return null;
  }
}
export const reportDeepLink = writable<string | null>(parseReportParam());

// When a ?report= deep-link is present and the hash didn't already target a
// page, land directly on the Reports detail page so the ping opens the report.
function initialNav(): Nav {
  const fromHash = parseHash();
  if (parseReportParam() && fromHash.section === "Overview" && fromHash.detail == null) {
    return { section: "Admin", detail: "Reports" };
  }
  return fromHash;
}

export const nav = writable<Nav>(initialNav());

export function gotoSection(section: string): void {
  const next: Nav = { section, detail: null };
  if (typeof location !== "undefined") location.hash = `#/${section}`;
  nav.set(next);
}

export function gotoDetail(section: string, detail: string): void {
  if (typeof location !== "undefined") location.hash = `#/${section}/${detail}`;
  nav.set({ section, detail });
}

if (typeof window !== "undefined") {
  window.addEventListener("hashchange", () => nav.set(parseHash()));
}

// ── Shared control axes (mirror _WINDOW_CHOICES / _FUNDING_CHOICES) ──────────

export const WINDOW_OPTIONS = [
  { value: "24h", label: "24h" },
  { value: "7d", label: "7d" },
  { value: "30d", label: "30d" },
  { value: "all", label: "All" },
];

// One funding toggle per tab: four books, never blended (UI-FOUR-BOOKS) — see
// lib/funding.ts for how accounts are classified.
export const FUNDING_OPTIONS = [
  { value: "real", label: "Live money" },
  { value: "prop", label: "Prop" },
  { value: "paper_portfolio", label: "Paper portfolio" },
  { value: "paper_testing", label: "Paper testing" },
];

export function sinceFor(window: string): string | undefined {
  const now = Date.now();
  const day = 86400_000;
  switch (window) {
    case "24h":
      return new Date(now - day).toISOString();
    case "7d":
      return new Date(now - 7 * day).toISOString();
    case "30d":
      return new Date(now - 30 * day).toISOString();
    default:
      return undefined; // "all"
  }
}

// ── Days-back window (Overview slider) ───────────────────────────────────────

/** Snap points of the days-back slider. */
export const DAY_SNAPS = [1, 7, 30, 90, 180, 365];

/** ISO instant `days` ago (closed-trades `since=` takes any instant). */
export function sinceDays(days: number): string {
  return new Date(Date.now() - days * 86400_000).toISOString();
}

/**
 * /performance and /prop/overview accept ONLY 24h|7d|30d|all (the bot answers
 * 400 for anything else — probed 2026-11-09), so a days value maps to the
 * smallest supported window that covers it. The UI labels the effective window.
 */
export function perfWindowFor(days: number): string {
  if (days <= 1) return "24h";
  if (days <= 7) return "7d";
  if (days <= 30) return "30d";
  return "all";
}
