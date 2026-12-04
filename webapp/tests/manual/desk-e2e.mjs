/**
 * MANUAL end-to-end check of Strategies & Models → Desk decisions, driven in a
 * real browser against a MOCK bot API (not a CI job; needs Playwright + Chromium).
 * Establishes: the three read_states render visibly (read / empty / could_not_look,
 * and a 404 is could_not_look, not an empty list); null renders as —, never 0;
 * filters narrow rows; a reason expands on click; no horizontal page scroll at
 * 390 px. Writes screenshots to SHOT_DIR (default tests/manual/screenshots).
 * Does NOT establish the deployed page against the real bot.
 *
 * Usage:  cd webapp && npm run build && node tests/manual/desk-e2e.mjs
 */
import http from "node:http";
import { readFileSync, existsSync, mkdirSync } from "node:fs";
import { join, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const HERE = dirname(fileURLToPath(import.meta.url));
const DIST = join(HERE, "..", "..", "dist");
const SHOTS = process.env.SHOT_DIR ?? join(HERE, "screenshots");
mkdirSync(SHOTS, { recursive: true });
const BASE = "/ict-trader-dashboard/";

const LONG = "Second commodities_energy level break down on MGC 15m in an hour (level 3730.4, close 3727.9). 15m rows all negative net of cost; the 4h short drift rows are unconditional in-sample context, not a trigger edge. The system already holds MGC short…";
const rows = [
  { decision_id: "d1", judged_at: "2026-12-04T03:12:00Z", packet_kind: "scan", area: "commodities_energy", action: "no_trade", symbol: "MGC", side: null,
    best_alt: { action: "propose_entry", symbol: "MGC", side: "short", mean_r: 0.42, n: 977, source: "base_rate" }, reason: LONG, verdict: "not_dispatchable", verdict_detail: "label_source_shadow",
    packet_branch: "desk/decisions", packet_path: "comms/desk/packets/DP-1.json", packet_url: null },
  { decision_id: "d2", judged_at: "2026-12-04T02:23:32Z", packet_kind: "scan", area: null, action: "propose_entry", symbol: "SOLUSDT", side: "long",
    best_alt: { action: "no_trade", symbol: null, side: null, mean_r: -0.25, n: 0 }, reason: "5m level_break; net positive.", verdict: null, packet_branch: null, packet_path: null, packet_url: null },
  { decision_id: "d3", judged_at: null, packet_kind: "macro", area: "macro", action: null, symbol: null, side: null, best_alt: null, reason: null, verdict: null },
];
let mode = "read";
const bot = http.createServer((req, res) => {
  const url = new URL(req.url, "http://mock");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "*");
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
  const send = (c, b) => { res.writeHead(c, { "Content-Type": "application/json" }); res.end(JSON.stringify(b)); };
  if (url.pathname === "/api/bot/desk/decisions") {
    if (mode === "404") return send(404, { detail: "Not Found" });
    if (mode === "empty") return send(200, { read_state: "empty", total: 0, rows: [], population: "p", counts: { by_action: {}, by_area: {} } });
    if (mode === "cnl") return send(200, { read_state: "could_not_look", why: "intake feed unreadable: permission denied", total: null, rows: [], population: "p", counts: {} });
    return send(200, { read_state: "read", total: 11, rows, population: "p", counts: { by_action: { no_trade: 8, propose_entry: 3 }, by_area: { commodities_energy: 4, scan: 6, macro: 1 } } });
  }
  const LIST = ["/positions", "/signals", "/trades/closed", "/order-packages", "/pnl/history", "/prop/fills", "/prop/tickets", "/notifications", "/logs"];
  if (LIST.some((l) => url.pathname.endsWith(l))) return send(200, []);
  return send(200, {});
});
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml" };
const site = http.createServer((req, res) => {
  let p = new URL(req.url, "http://s").pathname;
  if (p.startsWith(BASE)) p = p.slice(BASE.length - 1);
  let file = join(DIST, p === "/" ? "index.html" : p);
  if (!existsSync(file)) file = join(DIST, "index.html");
  res.writeHead(200, { "Content-Type": MIME[extname(file)] ?? "application/octet-stream" });
  res.end(readFileSync(file));
});
await new Promise((r) => bot.listen(8899, r));
await new Promise((r) => site.listen(8898, r));

let fails = 0;
const check = (n, ok, d = "") => { if (!ok) fails++; console.log(`  ${ok ? "PASS" : "FAIL"}  ${n}${d ? ` — ${d}` : ""}`); };
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const errors = [];
const SITE = `http://localhost:8898${BASE}`;

async function visit(page, m, shot) {
  mode = m;
  await page.goto(SITE, { waitUntil: "domcontentloaded" });
  await page.evaluate(() => localStorage.setItem("ict.botApiUrl", "http://localhost:8899"));
  await page.goto(`${SITE}#/Strategies%20%26%20Models/Desk%20decisions`, { waitUntil: "domcontentloaded" });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1200);
  if (shot) await page.screenshot({ path: join(SHOTS, shot), fullPage: true });
}

for (const [label, vp] of [["desktop", { width: 1280, height: 900 }], ["phone", { width: 390, height: 844 }]]) {
  const page = await (await browser.newContext({ viewport: vp, deviceScaleFactor: 2 })).newPage();
  page.on("pageerror", (e) => errors.push(e.stack || String(e)));
  console.log(label);
  await visit(page, "read", `desk-read-${label}.png`);
  check("read: state + total shown", (await page.getByTestId("desk-state").innerText()) === "read" && (await page.getByTestId("desk-total").innerText()) === "11");
  check("read: 3 rows", (await page.locator("tbody tr").count()) === 3);
  const t1 = await page.locator("tbody tr").nth(0).innerText();
  check("best alt formatted", t1.includes("short MGC +0.42R net (n 977)"), t1.replace(/\s+/g, " "));
  const t3 = await page.locator("tbody tr").nth(2).innerText();
  check("null row renders — and never 0", t3.includes("—") && !/\b0\b/.test(t3) && !/unknown/i.test(t3), t3.replace(/\s+/g, " "));
  check("packet URL built from branch+path; null stays —", (await page.locator("tbody tr").nth(0).locator("a").getAttribute("href")) === "https://github.com/benbaichmankass/JTA-Trader/blob/desk/decisions/comms/desk/packets/DP-1.json" && (await page.locator("tbody tr").nth(1).locator("a").count()) === 0);
  if (label === "desktop") {
    await page.getByRole("tab", { name: "No-trade" }).click();
    check("filter no-trade -> 1 row", (await page.locator("tbody tr").count()) === 1);
    await page.getByRole("tab", { name: "All" }).click();
    await page.getByPlaceholder("Symbol").fill("sol");
    check("symbol filter -> 1 row", (await page.locator("tbody tr").count()) === 1);
    await page.getByPlaceholder("Symbol").fill("");
    const btn = page.locator("tbody tr").nth(0).locator("button.lnk");
    const h0 = (await btn.boundingBox()).height;
    await btn.click();
    check("reason expands on click", (await btn.boundingBox()).height > h0);
  } else {
    check("no horizontal page scroll at 390px", await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  }
  await visit(page, "empty", `desk-empty-${label}.png`);
  check("empty: 'No decisions recorded yet'", await page.getByTestId("desk-empty").isVisible());
  await visit(page, "cnl", `desk-could-not-look-${label}.png`);
  check("could_not_look shows why", (await page.getByTestId("desk-could-not-look").innerText()).includes("permission denied"));
  await visit(page, "404", null);
  check("404 -> could_not_look, not an empty list", await page.getByTestId("desk-could-not-look").isVisible() && (await page.getByTestId("desk-empty").count()) === 0);
}
check("no page errors", errors.length === 0, errors[0] ?? "");
await browser.close(); bot.close(); site.close();
console.log(fails ? `\n${fails} FAILED` : "\nall passed");
process.exit(fails ? 1 : 0);
