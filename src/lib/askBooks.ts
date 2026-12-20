import type { Client, FiledQuarter, Income, Receipt, RecurringExpense } from "../types";
import { findDuplicateGroups, findSameDaySameTotal } from "./duplicates";
import { round2 } from "./format";
import { quarterPeriod, quarterStart } from "./quarters";
import { searchReceipts } from "./receipts";
import { taxYearOf, taxYearRange } from "./taxYear";

/**
 * "Ask about your books": Claude picks a lookup, this file runs it on the books already open in
 * the app, and Claude words the answer. Lookups only read. The tools are described to Claude in
 * supabase/functions/ask-books/handler.ts; keep the two in step.
 */

export interface Books {
  client: Client;
  receipts: Receipt[];
  income: Income[];
  categories: string[];
  recurring: RecurringExpense[];
  filedQuarters: FiledQuarter[];
}

export interface ChatBlock {
  type: string;
  [key: string]: unknown;
}
export interface ChatMessage {
  role: "user" | "assistant";
  content: ChatBlock[];
}
export interface ChatReply {
  stop_reason: string | null;
  content: ChatBlock[];
}

type Input = Record<string, unknown>;
type Sort = "largest" | "smallest" | "newest" | "oldest";

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;
/** Most lookups-then-reply rounds for one question. */
export const MAX_ROUNDS = 8;

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const number = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

function isoDate(v: unknown, field: string): string {
  const s = text(v);
  if (s && !/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new Error(`${field} must be YYYY-MM-DD`);
  return s;
}

const limitOf = (input: Input) =>
  Math.min(MAX_LIMIT, Math.max(1, Math.floor(number(input.limit) ?? DEFAULT_LIMIT)));

function inDates<T extends { date: string }>(list: T[], input: Input): T[] {
  const from = isoDate(input.from, "from");
  const to = isoDate(input.to, "to");
  return list.filter((r) => (!from || r.date >= from) && (!to || r.date <= to));
}

function sorted<T>(list: T[], sort: Sort, amount: (t: T) => number, when: (t: T) => string): T[] {
  const byAmount = (a: T, b: T) => amount(a) - amount(b);
  const byDate = (a: T, b: T) => when(a).localeCompare(when(b));
  return [...list].sort((a, b) =>
    sort === "largest"
      ? byAmount(b, a)
      : sort === "smallest"
        ? byAmount(a, b)
        : sort === "newest"
          ? byDate(b, a)
          : byDate(a, b),
  );
}

/** Splits records into groups; `label` is the first spelling seen, `latest` the newest date. */
function grouped<T extends { date: string }>(list: T[], labelOf: (t: T) => string) {
  const map = new Map<string, { label: string; latest: string; items: T[] }>();
  for (const item of list) {
    const label = labelOf(item).trim();
    const key = label.toLowerCase().replace(/\s+/g, " ");
    const g = map.get(key) ?? { label, latest: "", items: [] };
    g.items.push(item);
    if (item.date > g.latest) g.latest = item.date;
    map.set(key, g);
  }
  return [...map.values()];
}

const sum = <T>(list: T[], of: (t: T) => number) => round2(list.reduce((n, t) => n + of(t), 0));

const spend = (list: Receipt[]) => {
  const total = sum(list, (r) => r.total);
  const vat = sum(list, (r) => r.vat);
  return { count: list.length, total, vat, net: round2(total - vat) };
};
const sales = (list: Income[]) => {
  const net = sum(list, (i) => i.net);
  const vat = sum(list, (i) => i.vat);
  return { count: list.length, net, vat, gross: round2(net + vat) };
};

/** Shared by receipts and income: totals for every match, then either groups or the records. */
function report<T extends { date: string }, S extends { count: number }>(
  list: T[],
  input: Input,
  opts: {
    stagger: Client["stagger"];
    totals: (list: T[]) => S;
    amount: (t: T) => number;
    nameGroups: Record<string, (t: T) => string>;
    row: (t: T) => object;
  },
) {
  const limit = limitOf(input);
  const by = text(input.group_by);
  const timed = by === "month" || by === "vat_quarter";
  const sort = (text(input.sort) || (timed ? "oldest" : "largest")) as Sort;
  const matched = opts.totals(list);

  if (!by) {
    const rows = sorted(list, sort, opts.amount, (t) => t.date);
    return {
      matched,
      shown: Math.min(limit, rows.length),
      rows: rows.slice(0, limit).map(opts.row),
    };
  }
  const labelOf =
    by === "month"
      ? (t: T) => t.date.slice(0, 7)
      : by === "vat_quarter"
        ? (t: T) => {
            const { from, to } = quarterPeriod(quarterStart(t.date, opts.stagger));
            return `${from} to ${to}`;
          }
        : opts.nameGroups[by];
  if (!labelOf) throw new Error(`Can't group by ${by}`);
  const groups = sorted(
    grouped(list, labelOf),
    sort,
    (g) => g.items.reduce((n, t) => n + opts.amount(t), 0),
    (g) => g.latest,
  );
  return {
    matched,
    group_count: groups.length,
    shown: Math.min(limit, groups.length),
    groups: groups.slice(0, limit).map((g) => ({ group: g.label, ...opts.totals(g.items) })),
  };
}

const receiptRow = (r: Receipt) => ({
  date: r.date,
  supplier: r.name,
  category: r.category,
  total: r.total,
  vat: r.vat,
  has_photo: Boolean(r.imagePath),
});

function queryReceipts(books: Books, input: Input) {
  const category = text(input.category).toLowerCase();
  const min = number(input.min_total);
  const max = number(input.max_total);
  const list = searchReceipts(inDates(books.receipts, input), text(input.search)).filter(
    (r) =>
      (!category || r.category.toLowerCase() === category) &&
      (min === null || r.total >= min) &&
      (max === null || r.total <= max) &&
      (input.missing_photo !== true || !r.imagePath),
  );
  return report(list, input, {
    stagger: books.client.stagger,
    totals: spend,
    amount: (r) => r.total,
    nameGroups: { category: (r) => r.category, supplier: (r) => r.name },
    row: receiptRow,
  });
}

function queryIncome(books: Books, input: Input) {
  const words = text(input.search).toLowerCase().split(/\s+/).filter(Boolean);
  const list = inDates(books.income, input).filter((i) => {
    const hay = `${i.customer} ${i.reference ?? ""} ${i.description ?? ""}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
  return report(list, input, {
    stagger: books.client.stagger,
    totals: sales,
    amount: (i) => i.net,
    nameGroups: { customer: (i) => i.customer },
    row: ({ date, customer, reference, description, net, vat }) => ({
      date,
      customer,
      reference,
      description,
      net,
      vat,
    }),
  });
}

function duplicates(books: Books, input: Input) {
  const list = inDates(books.receipts, input);
  const part = (groups: Receipt[][]) => ({
    group_count: groups.length,
    groups: groups.slice(0, DEFAULT_LIMIT).map((g) => g.map(receiptRow)),
  });
  return {
    checked: list.length,
    likely: part(findDuplicateGroups(list)),
    same_day_same_total: part(findSameDaySameTotal(list)),
  };
}

/** Runs one lookup. Throws, with a message Claude can act on, if the request makes no sense. */
export function runLookup(name: string, input: Input, books: Books): object {
  if (name === "query_receipts") return queryReceipts(books, input);
  if (name === "query_income") return queryIncome(books, input);
  if (name === "find_duplicate_receipts") return duplicates(books, input);
  throw new Error(`Unknown lookup ${name}`);
}

/** What Claude is told up front about the open client's books. */
export function booksInfo(books: Books, today: string) {
  const dates = books.receipts.map((r) => r.date).sort();
  return {
    today,
    business: books.client.name,
    current_vat_quarter: quarterPeriod(quarterStart(today, books.client.stagger)),
    current_tax_year: taxYearRange(taxYearOf(today)),
    categories: books.categories,
    receipts: { count: dates.length, first: dates[0], last: dates[dates.length - 1] },
    income_records: books.income.length,
    recurring_expenses: books.recurring.map((r) => ({
      name: r.name,
      total: r.total,
      frequency: r.frequency,
      next_date: r.nextDate,
    })),
    filed_vat_quarters: books.filedQuarters.map((f) => ({ from: f.start, to: f.end })),
  };
}

/**
 * Answers one question, running lookups until Claude replies. Returns the answer and the longer
 * conversation; `history` is untouched, so a failed question can simply be asked again.
 * Replies are kept exactly as received, which Claude needs to carry on the conversation.
 */
export async function askBooks(
  history: ChatMessage[],
  question: string,
  opts: {
    today: string;
    /** Read for every lookup, so answers use the latest records. */
    getBooks: () => Books;
    send: (messages: ChatMessage[]) => Promise<ChatReply>;
  },
): Promise<{ answer: string; history: ChatMessage[] }> {
  const content: ChatBlock[] = [{ type: "text", text: question }];
  if (!history.length) {
    const info = JSON.stringify(booksInfo(opts.getBooks(), opts.today));
    content.unshift({ type: "text", text: `<books_info>${info}</books_info>` });
  }
  const messages: ChatMessage[] = [...history, { role: "user", content }];

  for (let round = 0; round < MAX_ROUNDS; round++) {
    const reply = await opts.send([...messages]);
    const calls = reply.content.filter((b) => b.type === "tool_use");
    if (!calls.length) {
      const answer = reply.content
        .filter((b) => b.type === "text")
        .map((b) => text(b.text))
        .filter(Boolean)
        .join("\n\n");
      if (!answer) throw new Error("No answer came back — try asking again");
      messages.push({ role: "assistant", content: reply.content });
      return { answer, history: messages };
    }
    messages.push({ role: "assistant", content: reply.content });
    messages.push({
      role: "user",
      content: calls.map((call) => {
        const result = { type: "tool_result", tool_use_id: call.id };
        try {
          const out = runLookup(String(call.name), (call.input ?? {}) as Input, opts.getBooks());
          return { ...result, content: JSON.stringify(out) };
        } catch (e) {
          return {
            ...result,
            is_error: true,
            content: e instanceof Error ? e.message : String(e),
          };
        }
      }),
    });
  }
  throw new Error("That took too many lookups — try a narrower question");
}
