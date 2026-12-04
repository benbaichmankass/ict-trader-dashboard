#!/usr/bin/env node
/**
 * Desk sessions grouping check (webapp/src/lib/desk.ts): decisions group by packet, newest session first,
 * and the implemented / outcome text never turns an unknown into "not implemented" or 0. Zero dependencies.
 * Usage: node webapp/tests/desk-sessions.mjs [--self-test]
 */
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
const HERE = dirname(fileURLToPath(import.meta.url));
const real = await import(join(HERE, "..", "src", "lib", "desk.ts"));

function run({ groupSessions, implementedText, implementedSummary, decisionsText }) {
  const fails = [];
  const eq = (n, g, w) => { if (JSON.stringify(g) !== JSON.stringify(w)) fails.push(`${n}: got ${JSON.stringify(g)}, want ${JSON.stringify(w)}`); };
  const R = (id, packet, at, action, extra = {}) => ({ decision_id: id, packet_id: packet, judged_at: at, action, ...extra });
  const rows = [
    R("a", "P1", "2026-12-04T03:12:00Z", "no_trade"),
    R("b", "P2", "2026-12-04T05:00:00Z", "propose_entry", { implemented: true }),
    R("c", "P1", "2026-12-04T03:20:00Z", "propose_entry", { implemented: false }),
    R("d", null, "2026-12-04T04:00:00Z", "no_trade"),
    R("e", null, null, "no_trade"),
  ];
  const s = groupSessions(rows);
  eq("sessions newest first", s.map((x) => x.key), ["P2", "decision:d", "P1", "decision:e"]);
  eq("packet-less rows stand alone", s.filter((x) => x.packet_id === null).length, 2);
  eq("rows inside a session newest first", s.find((x) => x.key === "P1").rows.map((r) => r.decision_id), ["c", "a"]);
  eq("session latest", s.find((x) => x.key === "P1").latest, "2026-12-04T03:20:00Z");
  // null is unknown, never false
  eq("implementedText", [implementedText(true), implementedText(false), implementedText(null), implementedText(undefined)], ["implemented", "not implemented", "—", "—"]);
  eq("unknown outcome is 'unknown', not 'not implemented'", implementedSummary([R("x", "P", null, "propose_entry")]), "1 unknown");
  eq("no trade proposed", implementedSummary([R("x", "P", null, "no_trade")]), "no trade proposed");
  eq("mixed", implementedSummary([R("x", "P", null, "propose_entry", { implemented: true }), R("y", "P", null, "propose_entry", { implemented: false }), R("z", "P", null, "propose_entry")]), "1 implemented · 1 not implemented · 1 unknown");
  eq("decisionsText", decisionsText([R("x", "P", null, "no_trade"), R("y", "P", null, "propose_entry")]), "2 decisions · 1 trade, 1 no-trade");
  return fails;
}

if (process.argv.includes("--self-test")) {
  // Positive control: an implementation that reads an unknown outcome as false must FAIL the suite.
  const broken = { ...real, implementedText: (v) => (v ? "implemented" : "not implemented") };
  const f = run(broken);
  if (f.length === 0) { console.error("desk-sessions self-test FAILED: a broken implementation passed"); process.exit(1); }
  console.log(`desk-sessions self-test OK — a broken implementation fails ${f.length} check(s).`);
  process.exit(0);
}
const fails = run(real);
if (fails.length) { console.error(`desk-sessions: ${fails.length} failure(s)\n` + fails.join("\n")); process.exit(1); }
console.log("desk-sessions OK — sessions group by packet, newest first; an unknown outcome is never 'not implemented'.");
