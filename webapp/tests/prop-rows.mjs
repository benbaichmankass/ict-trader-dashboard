#!/usr/bin/env node
/**
 * Prop + live list merge check (webapp/src/lib/propRows.ts): de-dup by id, newest first,
 * the live-paging floor, and the fill adapter. Zero dependencies.
 * Usage: node webapp/tests/prop-rows.mjs [--self-test]
 */
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
const HERE = dirname(fileURLToPath(import.meta.url));
const real = await import(join(HERE, "..", "src", "lib", "propRows.ts"));

function run({ fillToClosedTrade, propFillIdOf, mergeClosedRows, mergeOpenRows }) {
  const fails = [];
  const eq = (n, g, w) => { if (JSON.stringify(g) !== JSON.stringify(w)) fails.push(`${n}: got ${JSON.stringify(g)}, want ${JSON.stringify(w)}`); };
  const L = (id, at) => ({ id, closedAt: at, accountClass: "real_money" });
  const P = (id, at) => ({ id, closedAt: at, accountClass: "prop" });
  // newest first across both sources
  eq("interleaves newest first", mergeClosedRows([L(1, "2026-12-04T10:00:00Z"), L(2, "2026-12-04T08:00:00Z")], [P("prop-9", "2026-12-04T09:00:00Z")], false).map((r) => r.id), [1, "prop-9", 2]);
  // the bot's merge already carried prop-9 -> never twice
  eq("dedupe by id", mergeClosedRows([L(1, "2026-12-04T10:00:00Z"), P("prop-9", "2026-12-04T09:00:00Z")], [P("prop-9", "2026-12-04T09:00:00Z")], false).length, 2);
  // more live pages remain: a prop row older than the oldest loaded live row is held back
  eq("held back below the live floor", mergeClosedRows([L(1, "2026-12-04T10:00:00Z"), L(2, "2026-12-04T08:00:00Z")], [P("prop-5", "2026-12-04T07:00:00Z"), P("prop-6", "2026-12-04T09:00:00Z")], true).map((r) => r.id), [1, "prop-6", 2]);
  eq("not held back when all live rows are loaded", mergeClosedRows([L(1, "2026-12-04T10:00:00Z")], [P("prop-5", "2026-12-04T07:00:00Z")], false).map((r) => r.id), [1, "prop-5"]);
  // an undateable row is kept (at the end), not dropped
  eq("undateable row kept last", mergeClosedRows([L(1, "2026-12-04T10:00:00Z")], [P("prop-7", null)], false).map((r) => r.id), [1, "prop-7"]);
  // open rows: bot's merged prop rows win over the fallback
  eq("open: bundled prop wins", mergeOpenRows([{ id: "a" }], [{ id: "prop-1" }], [{ id: "prop-2" }]).map((r) => r.id), ["a", "prop-1"]);
  eq("open: fallback when the bot sent none", mergeOpenRows([{ id: "a" }], [], [{ id: "prop-2" }]).map((r) => r.id), ["a", "prop-2"]);
  eq("open: dedupe", mergeOpenRows([{ id: "prop-2" }], [], [{ id: "prop-2" }]).length, 1);
  // adapter: null stays null (never 0), provenance mapped, id prefixed
  const t = fillToClosedTrade({ id: 12, symbol: "BTCUSDT", account_id: "tradeify_1", direction: "short", pnl: null, provenance: "MEASURED" }, "2026-12-04T09:00:00Z");
  eq("adapter id/class/dir", [t.id, t.accountClass, t.direction, t.side], ["prop-12", "prop", "short", "sell"]);
  eq("adapter null pnl stays null", [t.pnl, t.realizedPnl, t.qty, t.entryPrice], [null, null, null, null]);
  eq("adapter provenance", t.pnlProvenance, "measured");
  eq("adapter unknown provenance is null", fillToClosedTrade({ id: 1 }, null).pnlProvenance, null);
  eq("fill id round trip", [propFillIdOf({ id: "prop-12", accountClass: "prop" }), propFillIdOf({ id: 12, accountClass: "real_money" })], [12, null]);
  return fails;
}

if (process.argv.includes("--self-test")) {
  // Positive control: a merge that forgets to de-duplicate must FAIL the same suite.
  const broken = { ...real, mergeClosedRows: (live, prop) => [...live, ...prop] };
  const f = run(broken);
  if (f.length === 0) { console.error("prop-rows self-test FAILED: a broken merge passed"); process.exit(1); }
  console.log(`prop-rows self-test OK — a broken merge fails ${f.length} check(s).`);
  process.exit(0);
}
const fails = run(real);
if (fails.length) { console.error(`prop-rows: ${fails.length} failure(s)\n` + fails.join("\n")); process.exit(1); }
console.log("prop-rows OK — one newest-first list, de-duplicated by id, paging-safe; null stays null.");
