import { useMemo, useState } from "react";
import { Link } from "react-router";
import type { Receipt } from "../types";
import { useAppData } from "../appData";
import { daysBetween, formatDate, formatMoney, todayIso } from "../lib/format";
import { sumTotals } from "../lib/receipts";
import {
  categoryBreakdown,
  quarterEndExclusive,
  quarterPeriod,
  recentQuarters,
  type CategoryTotal,
} from "../lib/quarters";
import { vatReturnBoxes } from "../lib/vatReturn";
import { AskBooks } from "../components/AskBooks";
import { QuarterChart } from "../components/QuarterChart";
import { ImageModal } from "../components/ImageModal";
import { EditReceiptModal } from "../components/EditReceiptModal";
import { catVar, NEUTRAL_COLOR } from "../lib/color";
import { taxYearLabel, taxYearOf } from "../lib/taxYear";
import { ExportMenu } from "../components/ExportMenu";

type Period = "quarter" | "year" | "taxyear" | "all";
const PERIODS: { value: Period; label: string }[] = [
  { value: "quarter", label: "This quarter" },
  { value: "year", label: "This year" },
  { value: "taxyear", label: "This tax year" },
  { value: "all", label: "All time" },
];

type YearMode = "calendar" | "tax";
const YEAR_MODE_KEY = "ftinvoices.yearMode";
const readYearMode = (): YearMode => {
  try {
    return localStorage.getItem(YEAR_MODE_KEY) === "tax" ? "tax" : "calendar";
  } catch {
    return "calendar";
  }
};
const MAX_CATEGORIES = 8;
const TOP_BILLS = 5;

export function HomePage() {
  const {
    receipts,
    income,
    stagger,
    categories: allCategories,
    categoryColor,
    saveReceipt,
    notify,
    exportList,
  } = useAppData();
  const [period, setPeriod] = useState<Period>("quarter");
  const [viewing, setViewing] = useState<Receipt | null>(null);
  const [editing, setEditing] = useState<Receipt | null>(null);
  const today = todayIso();
  const year = today.slice(0, 4);

  const quarters = useMemo(
    () => recentQuarters(receipts, stagger, today),
    [receipts, stagger, today],
  );
  const current = quarters[quarters.length - 1];
  const previous = quarters[quarters.length - 2];
  const qt = sumTotals(current.receipts);
  const prevTotal = sumTotals(previous.receipts).total;
  const change = prevTotal ? ((qt.total - prevTotal) / prevTotal) * 100 : null;
  const daysLeft = daysBetween(new Date(today + "T00:00:00"), quarterEndExclusive(current.start));

  // The year tiles show the calendar year or the UK tax year (6 Apr – 5 Apr), remembered per device.
  const taxYear = taxYearOf(today);
  const [yearMode, setYearModeState] = useState<YearMode>(readYearMode);
  const setYearMode = (m: YearMode) => {
    setYearModeState(m);
    try {
      localStorage.setItem(YEAR_MODE_KEY, m);
    } catch {
      /* not remembered */
    }
  };
  const yearName = yearMode === "tax" ? `tax year ${taxYearLabel(taxYear)}` : year;
  const ytd = useMemo(
    () =>
      sumTotals(
        receipts.filter((r) =>
          yearMode === "tax" ? taxYearOf(r.date) === taxYear : r.date.startsWith(year),
        ),
      ),
    [receipts, year, yearMode, taxYear],
  );

  // Money in, for profit and the VAT to pay this quarter.
  const inYear = (date: string) =>
    yearMode === "tax" ? taxYearOf(date) === taxYear : date.startsWith(year);
  const { from: qFrom, to: qTo } = quarterPeriod(current.start);
  const qIncome = income.filter((i) => i.date >= qFrom && i.date <= qTo);
  const qSales = qIncome.reduce((n, i) => n + i.net, 0);
  const qBoxes = vatReturnBoxes(current.receipts, qIncome);
  const ySales = income.filter((i) => inYear(i.date)).reduce((n, i) => n + i.net, 0);

  const periodReceipts = useMemo(
    () =>
      period === "quarter"
        ? current.receipts
        : period === "year"
          ? receipts.filter((r) => r.date.startsWith(year))
          : period === "taxyear"
            ? receipts.filter((r) => taxYearOf(r.date) === taxYear)
            : receipts,
    [period, current.receipts, receipts, year, taxYear],
  );
  const periodTotal = sumTotals(periodReceipts).total;

  const categories = useMemo((): (CategoryTotal & { folded?: boolean })[] => {
    const all = categoryBreakdown(periodReceipts);
    if (all.length <= MAX_CATEGORIES) return all;
    // Fold the long tail into one row rather than inventing more rows.
    const head = all.slice(0, MAX_CATEGORIES - 1);
    const tail = all.slice(MAX_CATEGORIES - 1);
    return [
      ...head,
      tail.reduce<CategoryTotal & { folded?: boolean }>(
        (acc, c) => ({
          ...acc,
          count: acc.count + c.count,
          total: acc.total + c.total,
          vat: acc.vat + c.vat,
        }),
        { category: `${tail.length} other categories`, count: 0, total: 0, vat: 0, folded: true },
      ),
    ];
  }, [periodReceipts]);
  const maxCat = categories[0]?.total ?? 0;

  const biggest = useMemo(
    () => [...periodReceipts].sort((a, b) => b.total - a.total).slice(0, TOP_BILLS),
    [periodReceipts],
  );

  const periodName = PERIODS.find((p) => p.value === period)!.label.toLowerCase();
  const periodFileLabel =
    period === "quarter"
      ? `quarter-${current.label.toLowerCase().replace(/\W+/g, "-")}`
      : period === "year"
        ? `year-${year}`
        : period === "taxyear"
          ? `tax-year-${taxYearLabel(taxYear).replace("/", "-")}`
          : "receipts";

  if (!receipts.length) {
    return (
      <main className="page">
        <div className="card empty welcome">
          <h2>Welcome to your bookkeeping</h2>
          <p className="muted">
            Once you add receipts, this page shows your VAT quarters, spending by category and
            biggest bills.
          </p>
          <Link to="/receipts" className="btn btn-primary">
            Add your first receipt
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="page">
      <div className="page-head">
        <div>
          <h2>Overview</h2>
          <p className="muted">
            Current VAT quarter:{" "}
            <strong>
              {current.label === current.range
                ? current.range
                : `${current.label} (${current.range})`}
            </strong>
            {" · "}
            {daysLeft} day{daysLeft === 1 ? "" : "s"} left
          </p>
        </div>
        <Link to="/receipts" className="btn btn-primary">
          + Add receipt
        </Link>
      </div>

      <div className="tiles">
        <div className="stat">
          <span className="muted">Spend this quarter</span>
          <strong>{formatMoney(qt.total)}</strong>
          <small className="muted">
            {change === null ? (
              `${qt.count} receipt${qt.count === 1 ? "" : "s"}`
            ) : (
              <>
                <span className={change > 0 ? "trend-up" : "trend-down"}>
                  {change > 0 ? "▲" : change < 0 ? "▼" : "■"} {Math.abs(change).toFixed(0)}%
                </span>{" "}
                vs last quarter
              </>
            )}
          </small>
        </div>
        <div className="stat stat-accent">
          <span className="muted">VAT paid this quarter</span>
          <strong>{formatMoney(qt.vat)}</strong>
          <small className="muted">For your next VAT return</small>
        </div>
        <div className="stat">
          <span className="muted">Spend in {yearName}</span>
          <strong>{formatMoney(ytd.total)}</strong>
          <small className="muted">
            {ytd.count} receipts ·{" "}
            <button
              type="button"
              className="link-btn"
              onClick={() => setYearMode(yearMode === "tax" ? "calendar" : "tax")}
            >
              {yearMode === "tax" ? "Show calendar year" : "Show tax year"}
            </button>
          </small>
        </div>
        <div className="stat">
          <span className="muted">VAT paid in {yearName}</span>
          <strong>{formatMoney(ytd.vat)}</strong>
          <small className="muted">Net {formatMoney(ytd.net)}</small>
        </div>
      </div>

      {income.length > 0 && (
        <div className="tiles">
          <div className="stat">
            <span className="muted">Income this quarter</span>
            <strong>{formatMoney(qSales)}</strong>
            <small className="muted">
              Excluding VAT · {qIncome.length} record{qIncome.length === 1 ? "" : "s"}
            </small>
          </div>
          <div className="stat stat-accent">
            <span className="muted">
              {qBoxes.box5 >= 0 ? "VAT to pay this quarter" : "VAT due back this quarter"}
            </span>
            <strong>{formatMoney(Math.abs(qBoxes.box5))}</strong>
            <small className="muted">VAT charged minus VAT paid so far (Box 5)</small>
          </div>
          <div className="stat">
            <span className="muted">Income in {yearName}</span>
            <strong>{formatMoney(ySales)}</strong>
            <small className="muted">Excluding VAT</small>
          </div>
          <div className="stat">
            <span className="muted">Profit in {yearName}</span>
            <strong>{formatMoney(ySales - ytd.net)}</strong>
            <small className="muted">Income minus spending, both ex. VAT, before tax</small>
          </div>
        </div>
      )}

      <AskBooks />

      <QuarterChart quarters={quarters} stagger={stagger} />

      <div className="period-row">
        <div className="tabs" role="tablist" aria-label="Period">
          {PERIODS.map((p) => (
            <button
              key={p.value}
              type="button"
              role="tab"
              aria-selected={period === p.value}
              className={`tab${period === p.value ? " active" : ""}`}
              onClick={() => setPeriod(p.value)}
            >
              {p.label}
            </button>
          ))}
        </div>
        <ExportMenu
          small
          label="Export period"
          disabled={!periodReceipts.length}
          onExport={(fmt) => exportList(periodReceipts, fmt, periodFileLabel)}
        />
      </div>

      <div className="home-grid">
        <section className="card panel">
          <header className="chart-head">
            <div>
              <h3>Spend by category</h3>
              <span className="muted">
                {formatMoney(periodTotal)} {periodName}
              </span>
            </div>
          </header>
          {categories.length === 0 ? (
            <p className="empty-small">No receipts {periodName} yet.</p>
          ) : (
            <ul className="hbars">
              {categories.map((c, i) => {
                const share = periodTotal ? (c.total / periodTotal) * 100 : 0;
                const color = c.folded ? NEUTRAL_COLOR : categoryColor(c.category);
                return (
                  <li
                    key={c.category}
                    title={`${c.count} receipt${c.count === 1 ? "" : "s"} · VAT ${formatMoney(c.vat)}`}
                  >
                    <div className="hbar-label">
                      <span className="hbar-name">
                        <span className="dot" style={catVar(color)} aria-hidden />
                        {c.category}
                      </span>
                      <span className="hbar-value">
                        <strong>{formatMoney(c.total)}</strong>{" "}
                        <span className="muted">{share.toFixed(0)}%</span>
                      </span>
                    </div>
                    <div className="hbar-track">
                      <span
                        style={catVar(color, {
                          width: `${maxCat ? (c.total / maxCat) * 100 : 0}%`,
                          "--i": i,
                        } as React.CSSProperties)}
                      />
                    </div>
                    <span className="hbar-sub muted">
                      {c.count} receipt{c.count === 1 ? "" : "s"} · VAT {formatMoney(c.vat)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="card panel">
          <header className="chart-head">
            <div>
              <h3>Biggest bills</h3>
              <span className="muted">
                Top {TOP_BILLS} {periodName}
              </span>
            </div>
            <Link to="/receipts" className="link-btn">
              All receipts →
            </Link>
          </header>
          {biggest.length === 0 ? (
            <p className="empty-small">No receipts {periodName} yet.</p>
          ) : (
            <ol className="bills">
              {biggest.map((r, i) => (
                <li
                  key={r.id}
                  className="clickable"
                  title="Click to edit"
                  onClick={(e) => {
                    if (!(e.target as HTMLElement).closest("button, a")) setEditing(r);
                  }}
                >
                  <span className="bill-rank">{i + 1}</span>
                  {r.image ? (
                    <button
                      type="button"
                      className="thumb"
                      onClick={() => setViewing(r)}
                      aria-label={`View receipt image for ${r.name}`}
                    >
                      <img src={r.image} alt="" loading="lazy" />
                    </button>
                  ) : (
                    <div className="thumb thumb-empty" aria-hidden>
                      <svg
                        width="18"
                        height="18"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.6"
                      >
                        <path d="M6 2h12v20l-3-2-3 2-3-2-3 2zM9 7h6M9 11h6M9 15h4" />
                      </svg>
                    </div>
                  )}
                  <div className="receipt-main">
                    <span className="receipt-name">{r.name}</span>
                    <span className="receipt-meta">
                      <span className="tag" style={catVar(categoryColor(r.category))}>
                        {r.category}
                      </span>
                      <span className="muted">{formatDate(r.date)}</span>
                    </span>
                  </div>
                  <div className="receipt-amounts">
                    <strong>{formatMoney(r.total)}</strong>
                    <span className="muted">VAT {formatMoney(r.vat)}</span>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>

      {viewing?.image && <ImageModal receipt={viewing} onClose={() => setViewing(null)} />}
      {editing && (
        <EditReceiptModal
          key={editing.id}
          receipt={editing}
          categories={allCategories}
          onSave={async (r, newCategory) => {
            const ok = await saveReceipt(r, newCategory);
            if (ok) setEditing(null);
            return ok;
          }}
          onClose={() => setEditing(null)}
          onError={(m) => notify(m, "error")}
        />
      )}
    </main>
  );
}
