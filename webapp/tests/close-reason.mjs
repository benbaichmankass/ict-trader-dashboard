#!/usr/bin/env node
/** Close-reason display helper (CLOSE-REASON-OTHER-UI). --self-test runs a planted helper that must fail. */
import { pathToFileURL, fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
const HERE = dirname(fileURLToPath(import.meta.url));
const real = await import(pathToFileURL(join(HERE, "../src/lib/closeReason.ts")).href);
function run(m) {
  const res = []; const t = (n, ok) => res.push({ name: n, ok: !!ok });
  const v = m.closeReasonView;
  const a = v({ closeReason: "other", closeReasonRaw: "live_review_close", closeReasonLabel: "Closed by live review" });
  t("label shown, raw kept for detail", a.label === "Closed by live review" && a.raw === "live_review_close");
  const b = v({ closeReason: "other", closeReasonRaw: "stale_stop" });
  t("raw but no label: raw shown, never 'other'", b.label === "stale_stop");
  t("old API: falls back to closeReason", v({ closeReason: "sl" }).label === "sl");
  t("old API 'other' renders as dash (null)", v({ closeReason: "other" }).label === null);
  t("null/empty/unknown render null", v({ closeReason: null }).label === null && v({ closeReason: "  " }).label === null && v({ closeReason: "unknown" }).label === null && v(null).label === null);
  t("raw equal to label is not repeated", v({ closeReasonLabel: "sl", closeReasonRaw: "sl" }).raw === null);
  return res;
}
const broken = { closeReasonView: (x) => ({ label: x?.closeReason ?? "other", raw: null }) };
const self = process.argv.includes("--self-test");
const results = run(self ? broken : real); let bad = 0;
for (const r of results) { console.log((r.ok ? "PASS " : "FAIL ") + r.name); if (!r.ok) bad++; }
if (self) { if (!bad) { console.error("SELF-TEST FAILED"); process.exit(1); } console.log(`self-test ok (${bad} failed as required)`); process.exit(0); }
process.exit(bad ? 1 : 0);
