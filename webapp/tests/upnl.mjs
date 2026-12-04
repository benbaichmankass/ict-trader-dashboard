#!/usr/bin/env node
/**
 * uPnL resolution check: one value per open trade, its source labelled, "—" only when truly
 * unread, never 0 for unknown. Loads webapp/src/lib/upnl.ts straight into node (type stripping).
 * The cases are the live rows measured 2026-12-04 (bybit_2 timed_out null; alpaca_live broker).
 *
 * Usage: node webapp/tests/upnl.mjs [--self-test]
 */
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
const HERE = dirname(fileURLToPath(import.meta.url));
const real = await import(join(HERE, "..", "src", "lib", "upnl.ts"));

const bybitTimedOut = { unrealizedPnl: null, unrealizedPnlSource: "unavailable", unrealizedPnlReadState: "timed_out" };
const alpaca = { unrealizedPnl: -1.7, unrealizedPnlSource: "broker", unrealizedPnlReadState: "read" };

function run({ upnlView, upnlTotal, upnlCaption }) {
  const fails = [];
  const eq = (name, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) fails.push(`${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); };
  // The reported defect: payload null AND a live mark -> ONE value (the mark), labelled an estimate.
  const a = upnlView(bybitTimedOut, -0.99);
  eq("null payload + live mark -> the mark, labelled", [a.value, a.kind, a.label], [-0.99, "live_mark", "estimate · Bybit last"]);
  // No mark either -> null with the reason, never 0.
  const b = upnlView(bybitTimedOut, null);
  eq("null payload, no mark -> null + reason", [b.value, b.kind, b.label], [null, "unread", "broker read timed out"]);
  // A payload number wins over a mark (never two values).
  eq("broker number wins over a mark", upnlView(alpaca, 5).value, -1.7);
  eq("broker label", upnlView(alpaca, null).label, "broker");
  // A real 0 is data.
  eq("real 0 stays 0", upnlView({ unrealizedPnl: 0, unrealizedPnlSource: "broker" }, null).value, 0);
  eq("markprice_local is an estimate (backend #31445), not 'other'", upnlView({ unrealizedPnl: -0.99, unrealizedPnlSource: "markprice_local", unrealizedPnlReadState: "timed_out" }, null).kind, "estimate");
  eq("markprice_local payload wins over a browser mark (one value)", upnlView({ unrealizedPnl: -0.99, unrealizedPnlSource: "markprice_local" }, -5).value, -0.99);
  eq("prop venue_snapshot is a venue figure", upnlView({ unrealizedPnl: 2, unrealizedPnlSource: "venue_snapshot" }, null).kind, "broker");
  eq("estimate source", upnlView({ unrealizedPnl: 3, unrealizedPnlSource: "estimate" }, null).kind, "estimate");
  eq("unknown source is stated, not called broker", upnlView({ unrealizedPnl: 3, unrealizedPnlSource: "weird" }, null).kind, "other");
  eq("NaN mark is not a value", upnlView(bybitTimedOut, NaN).value, null);
  // Totals: sum resolved only, say how many were read / estimated.
  const t = upnlTotal([upnlView(bybitTimedOut, -0.99), upnlView(alpaca, null), upnlView(bybitTimedOut, null)]);
  eq("total sums resolved only", [Number(t.sum.toFixed(2)), t.read, t.total, t.estimated], [-2.69, 2, 3, 1]);
  eq("caption", upnlCaption(t), "2 of 3 trades read · 1 estimated");
  eq("no rows resolved -> null sum", upnlTotal([upnlView(bybitTimedOut, null)]).sum, null);
  eq("all read, none estimated -> no caption", upnlCaption(upnlTotal([upnlView(alpaca, null)])), null);
  return fails;
}

if (process.argv.includes("--self-test")) {
  // Positive control: a broken implementation (ignores the live mark, so the row stays "—")
  // must FAIL the same suite, or the checker proves nothing.
  const broken = { ...real, upnlView: (row, _mark) => real.upnlView(row, null) };
  const f = run(broken);
  if (f.length === 0) { console.error("upnl self-test FAILED: a broken implementation passed"); process.exit(1); }
  console.log(`upnl self-test OK — a broken implementation fails ${f.length} check(s).`);
  process.exit(0);
}
const fails = run(real);
if (fails.length) { console.error(`upnl: ${fails.length} failure(s)\n` + fails.join("\n")); process.exit(1); }
console.log("upnl OK — one value per row, labelled; null only when unread; totals say how many were read/estimated.");
