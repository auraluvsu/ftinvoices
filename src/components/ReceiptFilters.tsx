import type { ReceiptFilter } from "../lib/receipts";
import { useAppData } from "../appData";
import { catVar } from "../lib/color";
import { RangeFilter } from "./RangeFilter";

export interface CategoryOption {
  id: string;
  name: string;
  count: number;
}

interface Props {
  options: CategoryOption[];
  filter: ReceiptFilter;
  onChange: (f: ReceiptFilter) => void;
}

/** Category checklist and price range for the whole receipts page. */
export function ReceiptFilters({ options, filter, onChange }: Props) {
  const { categoryColor } = useAppData();
  const setHidden = (hidden: Iterable<string>) => onChange({ ...filter, hidden: new Set(hidden) });
  const toggle = (id: string) => {
    const next = new Set(filter.hidden);
    if (!next.delete(id)) next.add(id);
    setHidden(next);
  };

  return (
    <div className="filters" id="receipt-filters">
      <fieldset className="filter filter-wide checklist">
        <legend className="field-label">Categories</legend>
        <div className="checklist-links">
          <button type="button" className="link-btn" onClick={() => setHidden([])}>
            Tick all
          </button>
          <button
            type="button"
            className="link-btn"
            onClick={() => setHidden(options.map((o) => o.id))}
          >
            Untick all
          </button>
        </div>
        <div className="checklist-items">
          {options.map((o) => (
            <label key={o.id}>
              <input
                type="checkbox"
                className="receipt-check"
                checked={!filter.hidden.has(o.id)}
                onChange={() => toggle(o.id)}
              />
              <span className="dot" style={catVar(categoryColor(o.name))} aria-hidden />
              <span className="checklist-name">{o.name}</span>
              <span className="muted">{o.count}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <RangeFilter
        label="Price inc. VAT (£)"
        min={filter.minTotal}
        max={filter.maxTotal}
        onMin={(minTotal) => onChange({ ...filter, minTotal })}
        onMax={(maxTotal) => onChange({ ...filter, maxTotal })}
      />
    </div>
  );
}
