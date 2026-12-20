/** A pair of min / max number boxes. Empty means no limit. */
export function RangeFilter({
  label,
  min,
  max,
  onMin,
  onMax,
}: {
  label: string;
  min: string;
  max: string;
  onMin: (v: string) => void;
  onMax: (v: string) => void;
}) {
  return (
    <div className="filter">
      <span className="field-label">{label}</span>
      <div className="range">
        <input
          type="number"
          inputMode="decimal"
          min="0"
          step="0.01"
          placeholder="Min"
          value={min}
          onChange={(e) => onMin(e.target.value)}
          aria-label={`${label} minimum`}
        />
        <span className="muted">–</span>
        <input
          type="number"
          inputMode="decimal"
          min="0"
          step="0.01"
          placeholder="Max"
          value={max}
          onChange={(e) => onMax(e.target.value)}
          aria-label={`${label} maximum`}
        />
      </div>
    </div>
  );
}
