import { describe, expect, it, vi } from "vitest";
import {
  askBooks,
  booksInfo,
  MAX_ROUNDS,
  runLookup,
  type Books,
  type ChatMessage,
  type ChatReply,
} from "./askBooks";
import { TOOLS } from "../../supabase/functions/ask-books/handler.ts";
import type { Income, Receipt } from "../types";

let n = 0;
const receipt = (name: string, date: string, total: number, o: Partial<Receipt> = {}): Receipt => ({
  id: `r${++n}`,
  clientId: "c",
  categoryId: "k",
  category: "Other",
  name,
  total,
  vat: 0,
  vatRate: "standard",
  date,
  createdAt: n,
  ...o,
});
const sale = (customer: string, date: string, net: number, vat = 0): Income => ({
  id: `i${++n}`,
  clientId: "c",
  customer,
  net,
  vat,
  vatRate: "standard",
  date,
  createdAt: n,
});

const books: Books = {
  client: { id: "c", name: "FT", vatNumber: null, stagger: 1 },
  receipts: [
    receipt("Dell", "2026-02-10", 1200, { vat: 200, category: "Equipment", imagePath: "a.jpg" }),
    receipt("Shell", "2026-01-05", 60.1, { vat: 10.02, category: "Fuel" }),
    receipt("shell ", "2026-03-31", 60.2, { vat: 10.03, category: "Fuel" }),
    receipt("Apple", "2026-04-01", 3000, { vat: 500, category: "Equipment" }),
  ],
  income: [sale("Acme", "2026-02-01", 5000, 1000), sale("Bolt", "2026-03-01", 100)],
  categories: ["Equipment", "Fuel", "Other"],
  recurring: [],
  filedQuarters: [],
};
const Q1 = { from: "2026-01-01", to: "2026-03-31" };

describe("query_receipts", () => {
  it("finds the biggest expense in a period, including both end dates", () => {
    expect(runLookup("query_receipts", { ...Q1, limit: 1 }, books)).toEqual({
      matched: { count: 3, total: 1320.3, vat: 220.05, net: 1100.25 },
      shown: 1,
      rows: [
        {
          date: "2026-02-10",
          supplier: "Dell",
          category: "Equipment",
          total: 1200,
          vat: 200,
          has_photo: true,
        },
      ],
    });
  });

  it("totals every match even when the list is cut short", () => {
    const r = runLookup("query_receipts", { limit: 2 }, books);
    expect(r).toMatchObject({ matched: { count: 4, total: 4320.3 }, shown: 2 });
  });

  it("groups by supplier, ignoring case and spacing", () => {
    const r = runLookup("query_receipts", { ...Q1, group_by: "supplier" }, books);
    expect(r).toMatchObject({
      group_count: 2,
      groups: [
        { group: "Dell", count: 1 },
        { group: "Shell", count: 2, total: 120.3 },
      ],
    });
  });

  it("groups by month and by the client's own VAT quarters, oldest first", () => {
    const groups = (by: string) =>
      (
        runLookup("query_receipts", { group_by: by }, books) as { groups: { group: string }[] }
      ).groups.map((g) => g.group);
    expect(groups("month")).toEqual(["2026-01", "2026-02", "2026-03", "2026-04"]);
    expect(groups("vat_quarter")).toEqual(["2025-11-01 to 2026-01-31", "2026-02-01 to 2026-04-30"]);
  });

  it("combines category, amount, search and photo filters", () => {
    const count = (input: object) =>
      (
        runLookup("query_receipts", input as Record<string, unknown>, books) as {
          matched: { count: number };
        }
      ).matched.count;
    expect(count({ category: "equipment" })).toBe(2);
    expect(count({ category: "equipment", missing_photo: true })).toBe(1);
    expect(count({ min_total: 60.2, max_total: 1200 })).toBe(2);
    expect(count({ search: "shell fuel" })).toBe(2);
    expect(count({ search: "nothing" })).toBe(0);
  });

  it("rejects a date it can't compare rather than returning a wrong answer", () => {
    expect(() => runLookup("query_receipts", { from: "1 Jan 2026" }, books)).toThrow(/YYYY-MM-DD/);
  });
});

describe("other lookups", () => {
  it("sums income", () => {
    expect(runLookup("query_income", { ...Q1, group_by: "customer" }, books)).toMatchObject({
      matched: { count: 2, net: 5100, vat: 1000, gross: 6100 },
      groups: [{ group: "Acme" }, { group: "Bolt" }],
    });
  });

  it("finds likely duplicates and same-day look-alikes separately", () => {
    const receipts = [
      receipt("Tesco", "2026-05-01", 20),
      receipt("tesco", "2026-05-03", 20),
      receipt("Tesco", "2026-05-20", 20),
      receipt("Tesco Extra", "2026-05-20", 20),
      receipt("Tesco", "2026-05-20", 21),
    ];
    const r = runLookup("find_duplicate_receipts", {}, { ...books, receipts }) as {
      likely: { groups: { date: string }[][] };
      same_day_same_total: { groups: { supplier: string }[][] };
    };
    expect(r.likely.groups.map((g) => g.map((x) => x.date))).toEqual([
      ["2026-05-01", "2026-05-03"],
    ]);
    expect(r.same_day_same_total.groups.map((g) => g.map((x) => x.supplier))).toEqual([
      ["Tesco", "Tesco Extra"],
    ]);
  });

  it("can run every tool and grouping offered to Claude", () => {
    for (const t of TOOLS) {
      const { group_by } = t.input_schema.properties as { group_by?: { enum: string[] } };
      for (const by of [undefined, ...(group_by?.enum ?? [])])
        expect(() => runLookup(t.name, by ? { group_by: by } : {}, books)).not.toThrow();
    }
  });

  it("copes with a client that has no records", () => {
    const none = { ...books, receipts: [], income: [] };
    expect(booksInfo(none, "2026-12-20").receipts.count).toBe(0);
    for (const t of TOOLS) expect(() => runLookup(t.name, {}, none)).not.toThrow();
  });
});

describe("askBooks", () => {
  const say = (text: string): ChatReply => ({
    stop_reason: "end_turn",
    content: [{ type: "text", text }],
  });
  const call = (id: string, name: string, input: object) => ({ type: "tool_use", id, name, input });
  const opts = (send: (m: ChatMessage[]) => Promise<ChatReply>) => ({
    today: "2026-12-20",
    getBooks: () => books,
    send,
  });

  it("runs all lookups, returns them together, and keeps replies exactly as received", async () => {
    const first: ChatReply = {
      stop_reason: "tool_use",
      content: [
        { type: "thinking", thinking: "", signature: "sig" },
        call("a", "query_receipts", Q1),
        call("b", "query_receipts", { from: "soon" }),
      ],
    };
    const send = vi.fn<(m: ChatMessage[]) => Promise<ChatReply>>();
    send.mockResolvedValueOnce(first).mockResolvedValueOnce(say("Dell, £1,200.00."));
    const r = await askBooks([], "Biggest expense in Q1?", opts(send));

    expect(r.answer).toBe("Dell, £1,200.00.");
    const sent = send.mock.calls[1][0];
    expect(sent).toHaveLength(3);
    expect(String(sent[0].content[0].text)).toContain("<books_info>");
    expect(sent[1].content).toBe(first.content);
    expect(sent[2].content).toMatchObject([
      { type: "tool_result", tool_use_id: "a" },
      { type: "tool_result", tool_use_id: "b", is_error: true },
    ]);
    expect(r.history).toHaveLength(4);
  });

  it("carries on a conversation without repeating the summary", async () => {
    const send = vi.fn(async () => say("ok"));
    const { history } = await askBooks([], "one", opts(send));
    const next = await askBooks(history, "two", opts(send));
    expect(next.history[2].content).toEqual([{ type: "text", text: "two" }]);
    expect(next.history.slice(0, 2)).toEqual(history);
  });

  it("leaves the conversation as it was when a question fails", async () => {
    const history: ChatMessage[] = [];
    const fail = async () => Promise.reject(new Error("offline"));
    await expect(askBooks(history, "q", opts(fail))).rejects.toThrow("offline");
    expect(history).toEqual([]);
  });

  it("gives up after too many lookups", async () => {
    const send = vi.fn(async () => ({
      stop_reason: "tool_use",
      content: [call("x", "find_duplicate_receipts", {})],
    }));
    await expect(askBooks([], "q", opts(send))).rejects.toThrow(/too many lookups/);
    expect(send).toHaveBeenCalledTimes(MAX_ROUNDS);
  });
});
