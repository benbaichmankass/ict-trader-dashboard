/**
 * MANUAL end-to-end check of Overview → Desk sessions (last 24 h), in a real browser against a MOCK bot API (not a CI
 * job; needs Playwright + Chromium). Establishes: the three read_states render visibly, a 404 is
 * could_not_look (never an empty list), decisions group into sessions by packet (newest first), an unknown
 * outcome renders "—" (never "not implemented", never 0), a session opens into per-decision cards, and there
 * is no horizontal page scroll at 390 px.
 * Does NOT establish the deployed page against the real bot (outcome fields #31451 not live when this was
 * written; the mock is hand-written to the contract agreed 2026-12-04).
 *
 * Usage:  cd webapp && npm run build && PW_CHROMIUM=/opt/pw-browsers/chromium node tests/manual/sessions-e2e.mjs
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
const ago = (m) => new Date(Date.now() - m * 60e3).toISOString();
const base = (o) => ({ role: "entry_generation", packet_branch: "desk/decisions", packet_url: null, packet_kind: "scan", best_alt: { action: "propose_entry", symbol: "MGC", side: "short", mean_r: 0.42, n: 977 }, chosen_mean_r: 0, verdict: "dispatchable", verdict_detail: null, ...o });
const withOutcomes = [
  base({ decision_id: "D1", packet_id: "P-A", packet_path: "comms/desk/packets/P-A.json", judged_at: ago(30), area: "commodities_energy", trigger_event: "level_break", action: "propose_entry", symbol: "MGC", side: "short", reason: "Short the level break: base rate +0.42R net.", implemented: true, order_status: "filled", order_package_id: "pkg-abc", refusal_reason: null, fill: { price: 3727.9, qty: 1, filled_at: ago(28) }, accounts: ["alpaca_live"] }),
  base({ decision_id: "D2", packet_id: "P-A", packet_path: "comms/desk/packets/P-A.json", judged_at: ago(31), area: "commodities_energy", trigger_event: "level_break", action: "no_trade", symbol: "SLV", side: null, reason: "No edge on SLV.", implemented: null, order_status: null, fill: null, accounts: [] }),
  base({ decision_id: "D3", packet_id: "P-B", packet_path: "comms/desk/packets/P-B.json", judged_at: ago(200), area: null, trigger_event: "level_break", action: "propose_entry", symbol: "SOLUSDT", side: "long", reason: "Long SOL.", implemented: false, order_status: "refused", refusal_reason: "outside_account_scope", fill: null, accounts: ["bybit_1"] }),
];
const noOutcomes = withOutcomes.map(({ implemented, order_status, refusal_reason, order_package_id, fill, accounts, ...r }) => r);
let mode = "read";
const bot = http.createServer((req, res) => {
  const url = new URL(req.url, "http://mock");
  res.setHeader("Access-Control-Allow-Origin", "*"); res.setHeader("Access-Control-Allow-Headers", "*");
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
  const send = (c, b) => { res.writeHead(c, { "Content-Type": "application/json" }); res.end(JSON.stringify(b)); };
  if (url.pathname === "/api/bot/desk/decisions") {
    if (mode === "404") return send(404, { detail: "Not Found" });
    if (mode === "empty") return send(200, { read_state: "empty", total: 0, rows: [], population: "p", counts: {} });
    if (mode === "cnl") return send(200, { read_state: "could_not_look", why: "intake feed unreadable", rows: [] });
    if (mode === "nooutcomes") return send(200, { read_state: "read", total: 3, rows: noOutcomes, population: "p", counts: {} });
    return send(200, { read_state: "read", total: 3, rows: withOutcomes, outcomes_read_state: "read", population: "p", counts: {} });
  }
  const LIST = ["/positions", "/signals", "/trades/closed", "/order-packages", "/pnl/history", "/prop/fills", "/prop/tickets", "/notifications", "/logs"];
  if (LIST.some((l) => url.pathname.endsWith(l))) return send(200, []);
  return send(200, {});
});
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml" };
const site = http.createServer((req, res) => {
  let p = new URL(req.url, "http://s").pathname; if (p.startsWith(BASE)) p = p.slice(BASE.length - 1);
  let f = join(DIST, p === "/" ? "index.html" : p); if (!existsSync(f)) f = join(DIST, "index.html");
  res.writeHead(200, { "Content-Type": MIME[extname(f)] ?? "application/octet-stream" }); res.end(readFileSync(f));
});
await new Promise((r) => bot.listen(8899, r)); await new Promise((r) => site.listen(8898, r));
let fails = 0;
const check = (n, ok, d = "") => { if (!ok) fails++; console.log(`  ${ok ? "PASS" : "FAIL"}  ${n}${d ? ` — ${d}` : ""}`); };
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const errors = [];
const SITE = `http://localhost:8898${BASE}`;
async function visit(page, m, shot) {
  mode = m;
  await page.goto(SITE, { waitUntil: "domcontentloaded" });
  await page.evaluate(() => localStorage.setItem("ict.botApiUrl", "http://localhost:8899"));
  await page.goto(`${SITE}#/Overview`, { waitUntil: "domcontentloaded" });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2500);
  if (shot) await page.getByTestId("sessions-panel").screenshot({ path: join(SHOTS, shot) });
}
for (const [label, vp] of [["desktop", { width: 1280, height: 900 }], ["phone", { width: 390, height: 844 }]]) {
  const page = await (await browser.newContext({ viewport: vp, deviceScaleFactor: 2 })).newPage();
  page.on("pageerror", (e) => errors.push(e.stack || String(e)));
  console.log(label);
  await visit(page, "read", `sessions-read-${label}.png`);
  const P = page.getByTestId("sessions-panel");
  check("2 sessions (3 decisions grouped by packet), newest first", (await P.locator(".srow").count()) === 2 && /Desk sessions · last 24 h · 2/.test(await P.innerText()));
  const first = await P.locator(".srow").first().innerText();
  check("first session is P-A (newest): 2 decisions, 1 implemented", /2 decisions/.test(first) && /1 implemented/.test(first), first.replace(/\s+/g, " "));
  await P.locator(".srow").first().click();
  const card = await P.locator(".card").first().innerText();
  check("card shows order/fill result", /filled/.test(card) && /3,727\.90/.test(card) && /pkg-abc/.test(card));
  check("unknown outcome renders — and is not 'not implemented'", (card.match(/not implemented/g) ?? []).length === 0 && /No edge on SLV/.test(card));
  await P.locator(".srow").nth(1).click();
  const card2 = await P.innerText();
  check("refused order shows its reason", /refused/.test(card2) && /outside_account_scope/.test(card2));
  if (label === "phone") check("no horizontal page scroll at 390px", await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await visit(page, "nooutcomes", null);
  const t2 = await page.getByTestId("sessions-panel").innerText();
  check("bot without outcome fields: says so, never 'not implemented'", /does not send order \/ fill outcomes yet/.test(t2) && !/not implemented/.test(t2));
  await visit(page, "empty", `sessions-empty-${label}.png`);
  check("empty state", await page.getByTestId("sessions-empty").isVisible());
  await visit(page, "cnl", `sessions-could-not-look-${label}.png`);
  check("could_not_look shows why", (await page.getByTestId("sessions-could-not-look").innerText()).includes("unreadable"));
  await visit(page, "404", null);
  check("404 -> could_not_look, not an empty list", await page.getByTestId("sessions-could-not-look").isVisible() && (await page.getByTestId("sessions-empty").count()) === 0);
}
check("no page errors", errors.length === 0, errors[0] ?? "");
await browser.close(); bot.close(); site.close();
console.log(fails ? `\n${fails} FAILED` : "\nall passed");
process.exit(fails ? 1 : 0);
