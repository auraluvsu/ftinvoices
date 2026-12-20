import { useMemo, useState } from "react";
import type { NewCategory, Receipt, ReceiptDraft } from "../types";
import { useAppData } from "../appData";
import {
  emptyReceiptFilter,
  filterReceipts,
  groupByMonth,
  groupByYear,
  searchReceipts,
  sumTotals,
} from "../lib/receipts";
import { formatMoney } from "../lib/format";
import { ReceiptForm } from "../components/ReceiptForm";
import { MonthSection } from "../components/MonthSection";
import { YearHeader } from "../components/YearHeader";
import { QuarterlyReview } from "../components/QuarterlyReview";
import { ImageModal } from "../components/ImageModal";
import { EditReceiptModal } from "../components/EditReceiptModal";
import { Stat } from "../components/Stat";
import { BulkBar } from "../components/BulkBar";
import { ReceiptFilters, type CategoryOption } from "../components/ReceiptFilters";

const VIEW_KEY = "ftinvoices.view";
type View = "monthly" | "quarterly";

function readView(): View {
  try {
    return localStorage.getItem(VIEW_KEY) === "quarterly" ? "quarterly" : "monthly";
  } catch {
    return "monthly";
  }
}

export function ReceiptsPage() {
  const {
    receipts,
    categories,
    stagger,
    openClientSettings,
    openCategoryManager,
    saveReceipt,
    deleteReceipt,
    exportList,
    notify,
  } = useAppData();
  const [view, setViewState] = useState<View>(readView);
  const [editing, setEditing] = useState<Receipt | null>(null);
  const [viewing, setViewing] = useState<Receipt | null>(null);

  const [query, setQuery] = useState("");
  const searching = query.trim() !== "";

  const [filter, setFilter] = useState(emptyReceiptFilter);
  const [showFilters, setShowFilters] = useState(false);
  // Every category with receipts, "Other" last as elsewhere.
  const categoryOptions = useMemo(() => {
    const byId = new Map<string, CategoryOption>();
    for (const r of receipts) {
      const o = byId.get(r.categoryId) ?? { id: r.categoryId, name: r.category, count: 0 };
      o.count++;
      byId.set(r.categoryId, o);
    }
    return [...byId.values()].sort(
      (a, b) =>
        Number(a.name === "Other") - Number(b.name === "Other") || a.name.localeCompare(b.name),
    );
  }, [receipts]);
  const nFilters =
    (categoryOptions.some((o) => filter.hidden.has(o.id)) ? 1 : 0) +
    (filter.minTotal || filter.maxTotal ? 1 : 0);

  /** True when a search or filter means some receipts may be left out. */
  const narrowed = searching || nFilters > 0;
  const clearAll = () => {
    setQuery("");
    setFilter(emptyReceiptFilter);
  };
  const shown = useMemo(
    () => filterReceipts(searchReceipts(receipts, query), filter),
    [receipts, query, filter],
  );

  // Select mode: pick receipts to move, export or delete together. Only shown ones count.
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const toggleSelected = (r: Receipt) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (!next.delete(r.id)) next.add(r.id);
      return next;
    });
  const selectedReceipts = useMemo(
    () => shown.filter((r) => selected.has(r.id)),
    [shown, selected],
  );
  const shownTotals = useMemo(() => sumTotals(shown), [shown]);

  const years = useMemo(() => groupByYear(groupByMonth(shown)), [shown]);
  const newestMonth = years[0]?.months[0]?.key;
  const grand = useMemo(() => sumTotals(receipts), [receipts]);

  const handleSave = async (draft: ReceiptDraft, newCategory?: NewCategory) => {
    const ok = await saveReceipt(draft, newCategory);
    if (ok) setEditing(null);
    return ok;
  };

  const handleDelete = (receipt: Receipt) => {
    if (editing?.id === receipt.id) setEditing(null);
    deleteReceipt(receipt);
  };

  const setView = (v: View) => {
    setViewState(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* non-essential */
    }
  };

  return (
    <main className="layout">
      <aside className="sidebar">
        <ReceiptForm
          categories={categories}
          editing={null}
          onSave={handleSave}
          onError={(m) => notify(m, "error")}
        />
        <button type="button" className="link-btn sidebar-link" onClick={openCategoryManager}>
          Manage categories
        </button>
      </aside>

      <div className="content">
        <div className="summary">
          <Stat label="All-time total" value={formatMoney(grand.total)} />
          <Stat label="All-time VAT" value={formatMoney(grand.vat)} />
          <Stat label="Receipts" value={String(grand.count)} />
        </div>

        {receipts.length > 0 && (
          <div className="search-row">
            <div className="search">
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden
              >
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Escape" && setQuery("")}
                placeholder="Search all receipts — name, category or amount"
                aria-label="Search all receipts"
              />
              {searching && (
                <button
                  type="button"
                  className="btn btn-ghost btn-icon"
                  onClick={() => setQuery("")}
                  aria-label="Clear search"
                >
                  ✕
                </button>
              )}
            </div>
            <button
              type="button"
              className={`btn btn-secondary${nFilters ? " filter-on" : ""}`}
              onClick={() => setShowFilters((s) => !s)}
              aria-expanded={showFilters}
              aria-controls="receipt-filters"
            >
              Filter{nFilters ? ` (${nFilters})` : ""}
            </button>
          </div>
        )}
        {receipts.length > 0 && showFilters && (
          <ReceiptFilters options={categoryOptions} filter={filter} onChange={setFilter} />
        )}
        {narrowed && (
          <p className="filter-summary" role="status">
            Showing <strong>{shownTotals.count}</strong> of {receipts.length} receipt
            {receipts.length === 1 ? "" : "s"}
            {shownTotals.count > 0 && (
              <>
                {" "}
                · <strong>{formatMoney(shownTotals.total)}</strong> total ·{" "}
                <strong>{formatMoney(shownTotals.vat)}</strong> VAT
              </>
            )}{" "}
            ·{" "}
            <button type="button" className="link-btn" onClick={clearAll}>
              Show all
            </button>
          </p>
        )}

        {narrowed && shown.length === 0 ? (
          <div className="card empty">
            <h3>No matches</h3>
            <p className="muted">
              {nFilters > 0
                ? "No receipts fit these filters. Try ticking more categories or widening the price range."
                : `Nothing matches “${query.trim()}”. Try a supplier, a category or an amount like 49.99.`}
            </p>
          </div>
        ) : years.length === 0 ? (
          <div className="card empty">
            <h3>No receipts yet</h3>
            <p className="muted">
              Add your first receipt using the form. It’ll appear here grouped by month.
            </p>
          </div>
        ) : (
          <>
            <div className="view-row">
              <div className="tabs" role="tablist" aria-label="View">
                {(["monthly", "quarterly"] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    role="tab"
                    aria-selected={view === v}
                    className={`tab${view === v ? " active" : ""}`}
                    onClick={() => setView(v)}
                  >
                    {v === "monthly" ? "Monthly" : "Quarterly review"}
                  </button>
                ))}
              </div>
              {view === "monthly" && !selecting && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setSelecting(true)}
                >
                  Select
                </button>
              )}
            </div>
            {view === "quarterly" ? (
              <QuarterlyReview
                receipts={shown}
                partial={narrowed}
                stagger={stagger}
                onEditSettings={openClientSettings}
                onExport={exportList}
              />
            ) : (
              years.map((y) => (
                <section key={y.year} className="year-group" aria-label={y.year}>
                  <YearHeader year={y.year} receipts={y.receipts} />
                  {y.months.map((m) => (
                    <MonthSection
                      // Remount when a search or filter starts/stops so matching months open automatically.
                      key={`${m.key}-${narrowed}`}
                      monthKey={m.key}
                      receipts={m.receipts}
                      defaultOpen={narrowed || m.key === newestMonth}
                      editingId={editing?.id}
                      onEdit={setEditing}
                      onDelete={handleDelete}
                      onViewImage={setViewing}
                      onExport={exportList}
                      selection={selecting ? { selected, toggle: toggleSelected } : undefined}
                    />
                  ))}
                </section>
              ))
            )}
          </>
        )}
      </div>

      {editing && (
        <EditReceiptModal
          key={editing.id}
          receipt={editing}
          categories={categories}
          onSave={handleSave}
          onClose={() => setEditing(null)}
          onError={(m) => notify(m, "error")}
        />
      )}

      {viewing?.image && <ImageModal receipt={viewing} onClose={() => setViewing(null)} />}

      {selecting && view === "monthly" && (
        <BulkBar
          selected={selectedReceipts}
          shown={shown}
          onSelectAll={() => setSelected(new Set(shown.map((r) => r.id)))}
          onClear={() => setSelected(new Set())}
          onDone={() => {
            setSelecting(false);
            setSelected(new Set());
          }}
        />
      )}
    </main>
  );
}
