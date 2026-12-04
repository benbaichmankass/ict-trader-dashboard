/**
 * MANUAL end-to-end check of Overview → Pending trades, in a real browser against a MOCK bot API (not a CI
 * job; needs Playwright + Chromium). Establishes: the three read_states render visibly, a 404 is
 * could_not_look (never an empty list), null renders "—" never 0, an "unknown" row is flagged and never
 * shown as waiting, a row expands, and there is no horizontal page scroll at 390 px.
 * Does NOT establish the deployed page against the real bot (route #31449 not live when this was written;
 * the mock is hand-written to the contract agreed 2026-12-04).
 *
 * Usage:  cd webapp && npm run build && PW_CHROMIUM=/opt/pw-browsers/chromium node tests/manual/pending-e2e.mjs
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
const inH = (h) => new Date(Date.now() + h * 3600e3).toISOString();
const rows = [
  { id: "po-1", decision_id: "DD-1", state: "accepted", source: "macro_desk", packet_id: "DMB-20261203T1330Z", symbol: "BTCUSDT", side: "buy", order_type: "limit", limit_price: 58800, stop_loss: 57000, take_profit: 62000, qty: null, notional: null, accounts: ["bybit_2"], approved_at: inH(-5), approval_quote: "approved: buy the dip at 58.8k, 3R", good_till: inH(19), order_package_id: null, package_status: null, linked_trade_id: null },
  { id: "po-2", decision_id: null, state: "unknown", source: "scan_desk", packet_id: null, symbol: "ETHUSDT", side: "sell", order_type: "limit", limit_price: 1700, stop_loss: null, take_profit: null, accounts: [], approved_at: null, approval_quote: null, good_till: null },
];
let mode = "read";
const bot = http.createServer((req, res) => {
  const url = new URL(req.url, "http://mock");
  res.setHeader("Access-Control-Allow-Origin", "*"); res.setHeader("Access-Control-Allow-Headers", "*");
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
  const send = (c, b) => { res.writeHead(c, { "Content-Type": "application/json" }); res.end(JSON.stringify(b)); };
  if (url.pathname === "/api/bot/desk/pending-orders") {
    if (mode === "404") return send(404, { detail: "Not Found" });
    if (mode === "empty") return send(200, { read_state: "empty", as_of: "2026-12-04T05:00:00Z", population: "p", rows: [], counts: {} });
    if (mode === "cnl") return send(200, { read_state: "could_not_look", why: "desk_intake accepted queue unreadable", rows: [] });
    return send(200, { read_state: "read", as_of: "2026-12-04T05:00:00Z", population: "p", packages_read_state: "read", counts: { accepted: 1, unknown: 1 }, rows });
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
  if (shot) await page.getByTestId("pending-panel").screenshot({ path: join(SHOTS, shot) });
}
for (const [label, vp] of [["desktop", { width: 1280, height: 900 }], ["phone", { width: 390, height: 844 }]]) {
  const page = await (await browser.newContext({ viewport: vp, deviceScaleFactor: 2 })).newPage();
  page.on("pageerror", (e) => errors.push(e.stack || String(e)));
  console.log(label);
  await visit(page, "read", `pending-read-${label}.png`);
  const t = await page.getByTestId("pending-panel").innerText();
  check("read: 2 rows, count 2", (await page.getByTestId("pending-panel").locator("tbody tr.click").count()) === 2 && /Pending trades · 2/.test(t));
  check("accepted row says waiting for price", /waiting for price/.test(t));
  check("unknown row flagged, not shown as waiting", /unknown — journal unreadable/.test(t) && /could not be checked/.test(t));
  const r2 = await page.getByTestId("pending-panel").locator("tbody tr.click").nth(1).innerText();
  check("null fields render — and never 0", r2.includes("—") && !/\b0\b/.test(r2.replace(/1,?700/g, "")), r2.replace(/\s+/g, " "));
  await page.getByTestId("pending-panel").locator("tbody tr.click").first().click();
  check("row expands with the approval quote", /buy the dip at 58\.8k/.test(await page.getByTestId("pending-panel").innerText()));
  if (label === "phone") check("no horizontal page scroll at 390px", await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await visit(page, "empty", `pending-empty-${label}.png`);
  check("empty state", await page.getByTestId("pending-empty").isVisible());
  await visit(page, "cnl", `pending-could-not-look-${label}.png`);
  check("could_not_look shows why", (await page.getByTestId("pending-could-not-look").innerText()).includes("unreadable"));
  await visit(page, "404", null);
  check("404 -> could_not_look, not an empty list", await page.getByTestId("pending-could-not-look").isVisible() && (await page.getByTestId("pending-empty").count()) === 0);
}
check("no page errors", errors.length === 0, errors[0] ?? "");
await browser.close(); bot.close(); site.close();
console.log(fails ? `\n${fails} FAILED` : "\nall passed");
process.exit(fails ? 1 : 0);
