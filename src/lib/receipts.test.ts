import { describe, expect, it } from "vitest";
import { emptyReceiptFilter, filterReceipts } from "./receipts";
import type { Receipt } from "../types";

const receipt = (id: string, categoryId: string, total: number): Receipt => ({
  id,
  clientId: "c",
  categoryId,
  category: categoryId,
  name: id,
  total,
  vat: 0,
  vatRate: "standard",
  date: "2026-12-01",
  createdAt: 0,
});
const all = [receipt("a", "fuel", 10), receipt("b", "fuel", 50), receipt("c", "travel", 50.01)];
const ids = (f: Partial<typeof emptyReceiptFilter>) =>
  filterReceipts(all, { ...emptyReceiptFilter, ...f }).map((r) => r.id);

describe("filterReceipts", () => {
  it("shows everything by default", () => {
    expect(ids({})).toEqual(["a", "b", "c"]);
  });

  it("leaves out unticked categories, down to none", () => {
    expect(ids({ hidden: new Set(["fuel"]) })).toEqual(["c"]);
    expect(ids({ hidden: new Set(["fuel", "travel"]) })).toEqual([]);
  });

  it("includes prices equal to the limits, and either limit can be left empty", () => {
    expect(ids({ minTotal: "10", maxTotal: "50" })).toEqual(["a", "b"]);
    expect(ids({ minTotal: "50" })).toEqual(["b", "c"]);
    expect(ids({ maxTotal: "0" })).toEqual([]);
  });

  it("combines categories and prices", () => {
    expect(ids({ hidden: new Set(["travel"]), minTotal: "20" })).toEqual(["b"]);
  });
});
