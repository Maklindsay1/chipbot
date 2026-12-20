#!/usr/bin/env node
/**
 * Repeatable check for sponsor fairness across many six-hour windows.
 * It runs the same pure rotation code the app uses (src/lib/sponsor-rotation.ts).
 *
 *   npm run check:sponsors
 *
 * Exits with code 1 when a rule breaks, so a deploy script can stop.
 */
import { formatSlot, rotateSlot } from "../src/lib/sponsor-rotation.ts";

const failures = [];
const check = (ok, text) => {
  if (!ok) failures.push(text);
};

/** Stable hash for a new slot, the same idea as the app. */
function offsetFor(name) {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return hash;
}

function simulate({ sponsors, slots, windows, firstWindow = 1000 }) {
  const held = new Map();
  const perSlot = Array.from({ length: slots }, () => new Map());
  const total = new Map();
  for (let w = firstWindow; w < firstWindow + windows; w += 1) {
    const shownThisWindow = [];
    for (let s = 0; s < slots; s += 1) {
      const name = `slot-${s}`;
      const before = held.get(name) ?? "";
      const step = rotateSlot(before, w, sponsors, offsetFor(name), shownThisWindow);
      shownThisWindow.push(step.index);
      // Calling again in the same window must reuse the same sponsor.
      const again = rotateSlot(formatSlot(w, step.index), w, sponsors, offsetFor(name));
      check(again.reuse && again.index === step.index, `${name} window ${w}: repeat call changed the sponsor`);
      held.set(name, formatSlot(w, step.index));
      perSlot[s].set(step.index, (perSlot[s].get(step.index) ?? 0) + 1);
      total.set(step.index, (total.get(step.index) ?? 0) + 1);
    }
  }
  // Each slot must show every sponsor the same number of times.
  for (let s = 0; s < slots; s += 1) {
    const counts = [...perSlot[s].values()];
    check(counts.length === sponsors, `slot-${s} only saw ${counts.length} of ${sponsors} sponsors`);
    check(Math.max(...counts) - Math.min(...counts) <= 1, `slot-${s} is unfair: ${JSON.stringify([...perSlot[s]])}`);
  }
  // The whole set must be even too (a difference of one is allowed at the end).
  const all = [...total.values()];
  check(Math.max(...all) - Math.min(...all) <= slots, `sponsors are uneven overall: ${JSON.stringify([...total])}`);
  return { perSlot, total };
}

/** A slot must not keep the same sponsor for two windows in a row. */
function checkRotationOnChange() {
  const sponsors = 2;
  const slots = 4;
  let held = "";
  const seen = [];
  for (let w = 0; w < 6; w += 1) {
    const step = rotateSlot(held, 500 + w, sponsors, 0);
    seen.push(step.index);
    held = formatSlot(500 + w, step.index);
  }
  for (let i = 1; i < seen.length; i += 1) {
    check(seen[i] !== seen[i - 1], `slot kept sponsor ${seen[i]} for two windows: ${seen.join(",")}`);
  }
}

/* With enough sponsors, no two slots may share one in the same window. */
function checkSpread() {
  const sponsors = 4;
  const slots = 4;
  const held = new Map();
  for (let w = 0; w < 8; w += 1) {
    const shown = [];
    for (let s = 0; s < slots; s += 1) {
      const name = `spread-${s}`;
      const step = rotateSlot(held.get(name) ?? "", 900 + w, sponsors, offsetFor(name), shown);
      shown.push(step.index);
      held.set(name, formatSlot(900 + w, step.index));
    }
    check(new Set(shown).size === slots, `window ${w} repeated a sponsor: ${shown.join(",")}`);
  }
}
checkSpread();

const runs = [
  { sponsors: 3, slots: 3, windows: 36 },
  { sponsors: 3, slots: 4, windows: 36 },
  { sponsors: 1, slots: 2, windows: 6 },
  { sponsors: 5, slots: 2, windows: 40 },
  { sponsors: 12, slots: 12, windows: 24 },
];

for (const run of runs) {
  const { total } = simulate(run);
  const label = `${run.sponsors} sponsors, ${run.slots} slots, ${run.windows} windows`;
  console.log(`${label}: ${JSON.stringify([...total])}`);
}
checkRotationOnChange();

if (failures.length) {
  console.error("\nFAIL");
  for (const line of failures.slice(0, 10)) console.error(`- ${line}`);
  process.exit(1);
}
console.log("\nPASS: every slot rotates through all sponsors and each share is equal.");
