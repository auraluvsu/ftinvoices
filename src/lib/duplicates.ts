import type { Receipt } from "../types";

/** How far apart two receipts' dates can be and still look like the same purchase. */
export const DUPLICATE_DAYS = 3;

const dayNumber = (iso: string) =>
  Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))) /
  86_400_000;

const supplierKey = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");
const toPence = (total: number) => Math.round(total * 100);

/**
 * Finds an existing receipt that looks like the same purchase: same supplier (ignoring case and
 * spacing), same total to the penny, and a date within DUPLICATE_DAYS. The receipt being edited is ignored.
 */
export function findDuplicate(
  receipts: Receipt[],
  candidate: { id: string; name: string; total: number; date: string },
): Receipt | undefined {
  const name = supplierKey(candidate.name);
  const pence = toPence(candidate.total);
  const day = dayNumber(candidate.date);
  return receipts.find(
    (r) =>
      r.id !== candidate.id &&
      toPence(r.total) === pence &&
      supplierKey(r.name) === name &&
      Math.abs(dayNumber(r.date) - day) <= DUPLICATE_DAYS,
  );
}

function groupBy(receipts: Receipt[], keyOf: (r: Receipt) => string): Receipt[][] {
  const map = new Map<string, Receipt[]>();
  for (const r of [...receipts].sort((a, b) => a.date.localeCompare(b.date))) {
    const key = keyOf(r);
    const list = map.get(key);
    if (list) list.push(r);
    else map.set(key, [r]);
  }
  return [...map.values()];
}

/** Every set of receipts that look like the same purchase, by the same rule as findDuplicate. */
export function findDuplicateGroups(receipts: Receipt[]): Receipt[][] {
  return groupBy(receipts, (r) => `${toPence(r.total)}|${supplierKey(r.name)}`).flatMap((same) => {
    const runs: Receipt[][] = [];
    for (const r of same) {
      const run = runs[runs.length - 1];
      if (run && dayNumber(r.date) - dayNumber(run[run.length - 1].date) <= DUPLICATE_DAYS)
        run.push(r);
      else runs.push([r]);
    }
    return runs.filter((run) => run.length > 1);
  });
}

/** Receipts with the same date and total but different supplier names, e.g. "Tesco" and "Tesco Extra". */
export function findSameDaySameTotal(receipts: Receipt[]): Receipt[][] {
  return groupBy(receipts, (r) => `${r.date}|${toPence(r.total)}`).filter(
    (g) => new Set(g.map((r) => supplierKey(r.name))).size > 1,
  );
}
