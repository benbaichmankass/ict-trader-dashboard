#!/usr/bin/env node
/**
 * Open-trades table keeps its "Opened" age and "Account" columns: present, right after Symbol, NOT hidden on a
 * phone (#293 had hidden it and left it last), and the body cell count matches the header.
 * Usage: node webapp/tests/open-age.mjs [--self-test]
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
const HERE = dirname(fileURLToPath(import.meta.url));
const file = join(HERE, "..", "src", "components", "ExecSummary.svelte");

export function check(src) {
  const fails = [];
  const th = src.match(/<thead><tr>(.*?)<\/tr><\/thead>/s)?.[1] ?? "";
  const cols = [...th.matchAll(/<th([^>]*)>(.*?)<\/th>/g)].map((m) => ({ attrs: m[1], name: m[2] }));
  const i = cols.findIndex((c) => c.name === "Opened");
  if (i < 0) fails.push("no Opened header");
  else {
    if (i !== 1) fails.push(`Opened at index ${i}, want 1 (right after Symbol)`);
    if (/hide-sm/.test(cols[i].attrs)) fails.push("Opened is hidden on phone");
  }
  const a = cols.findIndex((c) => c.name === "Account");
  if (a < 0) fails.push("no Account header");
  else if (/hide-sm/.test(cols[a].attrs)) fails.push("Account is hidden on phone");
  if (!/agoFromIso\(p\.openedAt\)/.test(src)) fails.push("body cell does not render agoFromIso(p.openedAt)");
  const lrCol = cols.findIndex((c) => c.name === "Last review");
  if (lrCol < 0) fails.push("no Last review header");
  else if (/hide-sm/.test(cols[lrCol].attrs)) fails.push("Last review is hidden on phone");
  if (!/lastReviewView\(p\.lastLtrReview\)/.test(src)) fails.push("body cell does not render lastReviewView(p.lastLtrReview)");
  const row = src.match(/<tr class="click"[\s\S]*?<\/tr>/)?.[0] ?? "";
  const tds = (row.match(/<td[ >]/g) ?? []).length;
  if (tds !== cols.length) fails.push(`body has ${tds} cells, header ${cols.length}`);
  return fails;
}

if (process.argv.includes("--self-test")) {
  const bad = check(readFileSync(file, "utf8").replace('<th>Opened</th>', ""));
  if (!bad.length) { console.error("self-test: negative control passed unexpectedly"); process.exit(1); }
  console.log("self-test ok (negative control fails as expected)");
} else {
  const f = check(readFileSync(file, "utf8"));
  if (f.length) { console.error("FAIL\n" + f.join("\n")); process.exit(1); }
  console.log("open-age ok");
}
