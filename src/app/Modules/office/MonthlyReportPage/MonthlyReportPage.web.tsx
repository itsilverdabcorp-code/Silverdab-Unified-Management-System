// app/Modules/office/MonthlyReportPage/MonthlyReportPage.web.tsx
//
// Web-only rendering for the Monthly Report page (DOM/table-based UI).
// All data-fetching, aggregation math, and export logic live in
// useMonthlyReportData.ts, shared with MonthlyReportPage.native.tsx, so the
// two platform UIs can never drift out of sync on how numbers are computed.

import React, { useState, useRef, useEffect } from "react";
import { useTheme } from "../../../../theme/ThemeContext";
import { ADUser } from "../../../../../types";
import {
  useMonthlyReportData,
  CATEGORY_TABS,
  ACTIVITY_DOT_COLORS,
  formatPeso,
  monthLabel,
  prevMonth,
  nextMonth,
  isFutureMonth,
  getYYYYMM,
  exportExcelReport,
  PERIOD_OPTIONS,
  type DateRange,
  type PeriodMode,
  SORT_OPTIONS,
  SORT_LABELS,
  type SortOption,
  type ActivityDot,
  type MonthlyItemRow,
  type ItemRequester,
} from "./useMonthlyReportData";
import PrintMonthlyReportModal from "./PrintMonthlyReportModal";

// ─── Sort selector ───────────────────────────────────────────────────────────

function SortSelect({
  value,
  onChange,
  theme,
}: {
  value: SortOption;
  onChange: (v: SortOption) => void;
  theme: any;
}) {
  return (
    <label className="flex items-center gap-1.5">
      <span style={{ color: theme.subtext }} className="text-xs font-medium whitespace-nowrap">
        Sort by
      </span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as SortOption)}
        style={{
          backgroundColor: theme.surface,
          borderColor: value === "name" ? theme.border : theme.primary,
          color: theme.text,
        }}
        className="h-9 px-3 text-sm font-medium border rounded-lg focus:outline-none"
      >
        {SORT_OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </label>
  );
}

// ─── Activity Sparkline ────────────────────────────────────────────────────

function ActivitySparkline({
  dots,
  theme,
}: {
  dots: ActivityDot[];
  theme: any;
}) {
  return (
    <div
      className="flex items-center gap-[2px] flex-wrap"
      style={{ maxWidth: 220 }}
    >
      {dots.map((dot, i) => (
        <div key={i} className="relative group" style={{ width: 5, height: 5 }}>
          <span
            style={{
              width: 5,
              height: 5,
              borderRadius: "50%",
              display: "block",
              backgroundColor:
                dot.type === "both"
                  ? ACTIVITY_DOT_COLORS.both
                  : dot.type === "delivered"
                    ? ACTIVITY_DOT_COLORS.delivered
                    : dot.type === "consumed"
                      ? ACTIVITY_DOT_COLORS.consumed
                      : ACTIVITY_DOT_COLORS.none,
              opacity: dot.type === "none" ? 0.6 : 1,
              cursor: dot.type === "none" ? "default" : "pointer",
            }}
          />

          {dot.type !== "none" && (
            <div
              className="absolute z-20 hidden group-hover:block"
              style={{
                bottom: "calc(100% + 6px)",
                left: "50%",
                transform: "translateX(-50%)",
                backgroundColor: theme.surfaceRaised ?? theme.surface,
                color: theme.text,
                border: `1px solid ${theme.border}`,
                borderRadius: 6,
                padding: "6px 8px",
                fontSize: 11,
                lineHeight: 1.4,
                whiteSpace: "nowrap",
                boxShadow: "0 4px 12px rgba(0,0,0,0.18)",
                pointerEvents: "none",
              }}
            >
              <div
                style={{ fontWeight: 700, marginBottom: 2, color: theme.text }}
              >
                {dot.label}
              </div>
              {dot.deliveredQty > 0 && (
                <div style={{ color: "#3b82f6" }}>
                  +{dot.deliveredQty} delivered ·{" "}
                  {formatPeso(dot.deliveredAmount)}
                </div>
              )}
              {dot.consumedQty > 0 && (
                <div style={{ color: "#dc2626" }}>
                  -{dot.consumedQty} consumed · {formatPeso(dot.consumedAmount)}
                </div>
              )}
              <div
                style={{
                  position: "absolute",
                  top: "100%",
                  left: "50%",
                  transform: "translateX(-50%)",
                  width: 0,
                  height: 0,
                  borderLeft: "4px solid transparent",
                  borderRight: "4px solid transparent",
                  borderTop: `5px solid ${theme.surfaceRaised ?? theme.surface}`,
                }}
              />
              <div
                style={{
                  position: "absolute",
                  top: "calc(100% + 1px)",
                  left: "50%",
                  transform: "translateX(-50%)",
                  width: 0,
                  height: 0,
                  borderLeft: "4px solid transparent",
                  borderRight: "4px solid transparent",
                  borderTop: `4px solid ${theme.border}`,
                  zIndex: -1,
                }}
              />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

// ─── Summary KPI cards ───────────────────────────────────────────────────────

function KpiCard({
  label,
  value,
  sub,
  valueColor,
  theme,
}: {
  label: string;
  value: string;
  sub?: string;
  valueColor?: string;
  theme: any;
}) {
  return (
    <div
      style={{
        backgroundColor: theme.surface,
        borderColor: theme.border,
      }}
      className="rounded-xl border p-3 lg:p-4 lg:flex-1 lg:min-w-[160px]"
    >
      <p
        style={{ color: theme.subtext }}
        className="text-[10px] font-semibold uppercase tracking-wide mb-1 truncate"
      >
        {label}
      </p>
      <p
        style={{ color: valueColor ?? theme.text }}
        className="text-lg lg:text-2xl font-bold leading-none mb-1"
      >
        {value}
      </p>
      {sub && (
        <p
          style={{ color: theme.subtext }}
          className="text-[10px] lg:text-xs mt-1 truncate"
        >
          {sub}
        </p>
      )}
    </div>
  );
}

// ─── Month selector ──────────────────────────────────────────────────────────

function MonthSelector({
  value,
  onChange,
  theme,
}: {
  value: string;
  onChange: (v: string) => void;
  theme: any;
}) {
  const options: string[] = [];
  const now = new Date();
  for (let i = 0; i < 24; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    options.push(getYYYYMM(d));
  }

  return (
    <div className="flex items-center gap-1">
      <button
        onClick={() => onChange(prevMonth(value))}
        style={{
          backgroundColor: theme.surface,
          borderColor: theme.border,
          color: theme.text,
        }}
        className="w-8 h-9 flex items-center justify-center rounded-lg border text-sm"
      >
        ‹
      </button>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{
          backgroundColor: theme.surface,
          borderColor: theme.border,
          color: theme.text,
        }}
        className="h-9 px-3 text-sm font-medium border rounded-lg focus:outline-none"
      >
        {options.map((m) => (
          <option key={m} value={m}>
            {monthLabel(m)}
          </option>
        ))}
      </select>
      <button
        onClick={() => onChange(nextMonth(value))}
        disabled={isFutureMonth(nextMonth(value))}
        style={{
          backgroundColor: theme.surface,
          borderColor: theme.border,
          color: theme.text,
          opacity: isFutureMonth(nextMonth(value)) ? 0.35 : 1,
        }}
        className="w-8 h-9 flex items-center justify-center rounded-lg border text-sm"
      >
        ›
      </button>
    </div>
  );
}

// ─── Period picker (single month, presets, or custom date range) ────────────

function PeriodPicker({
  mode,
  onModeChange,
  month,
  onMonthChange,
  customRange,
  onCustomRangeChange,
  periodLabel,
  theme,
}: {
  mode: PeriodMode;
  onModeChange: (m: PeriodMode) => void;
  month: string;
  onMonthChange: (m: string) => void;
  customRange: DateRange;
  onCustomRangeChange: (r: DateRange) => void;
  periodLabel: string;
  theme: any;
}) {
  const fieldStyle = {
    backgroundColor: theme.surface,
    borderColor: theme.border,
    color: theme.text,
  } as React.CSSProperties;

  return (
    <div className="flex items-center gap-2 flex-wrap">
      <select
        value={mode}
        onChange={(e) => onModeChange(e.target.value as PeriodMode)}
        title="Report period"
        style={fieldStyle}
        className="h-9 px-3 text-sm font-medium border rounded-lg focus:outline-none"
      >
        {PERIOD_OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>

      {mode === "month" && (
        <MonthSelector value={month} onChange={onMonthChange} theme={theme} />
      )}

      {mode === "custom" && (
        <div className="flex items-center gap-1.5">
          <input
            type="date"
            value={customRange.start}
            max={customRange.end}
            onChange={(e) =>
              e.target.value && onCustomRangeChange({ ...customRange, start: e.target.value })
            }
            aria-label="From date"
            style={fieldStyle}
            className="h-9 px-2 text-sm border rounded-lg focus:outline-none"
          />
          <span style={{ color: theme.subtext }} className="text-xs">
            to
          </span>
          <input
            type="date"
            value={customRange.end}
            min={customRange.start}
            onChange={(e) =>
              e.target.value && onCustomRangeChange({ ...customRange, end: e.target.value })
            }
            aria-label="To date"
            style={fieldStyle}
            className="h-9 px-2 text-sm border rounded-lg focus:outline-none"
          />
        </div>
      )}

      {mode !== "month" && mode !== "custom" && (
        <span
          style={{ color: theme.subtext, borderColor: theme.border }}
          className="h-9 px-3 flex items-center text-sm border rounded-lg whitespace-nowrap"
        >
          {periodLabel}
        </span>
      )}
    </div>
  );
}

// ─── Search bar ──────────────────────────────────────────────────────────────

function SearchBar({
  value,
  onChange,
  theme,
}: {
  value: string;
  onChange: (v: string) => void;
  theme: any;
}) {
  return (
    <div className="relative flex-1 min-w-[160px] max-w-xs">
      <svg
        width="13"
        height="13"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        style={{
          color: theme.subtext,
          position: "absolute",
          left: 10,
          top: "50%",
          transform: "translateY(-50%)",
        }}
      >
        <circle cx="11" cy="11" r="8" />
        <line x1="21" y1="21" x2="16.65" y2="16.65" />
      </svg>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Search items…"
        style={{
          backgroundColor: theme.surface,
          borderColor: theme.border,
          color: theme.text,
        }}
        className="w-full h-9 pl-8 pr-3 text-sm border rounded-lg focus:outline-none"
      />
    </div>
  );
}

// ─── Activity filter button ──────────────────────────────────────────────────

const ACTIVITY_FILTER_OPTIONS: { value: ActivityDot["type"]; label: string }[] = [
  { value: "delivered", label: "Delivery" },
  { value: "consumed", label: "Consumed" },
  { value: "both", label: "Delivered + Consumed" },
  { value: "none", label: "No activity" },
];

function ActivityFilterButton({
  selected,
  onChange,
  theme,
}: {
  selected: ActivityDot["type"][];
  onChange: (v: ActivityDot["type"][]) => void;
  theme: any;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  function toggle(value: ActivityDot["type"]) {
    onChange(
      selected.includes(value)
        ? selected.filter((v) => v !== value)
        : [...selected, value],
    );
  }

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        style={{
          backgroundColor: theme.surface,
          color: theme.text,
          borderColor: theme.border,
        }}
        className="flex items-center gap-1.5 h-9 px-3 text-sm font-medium rounded-lg border whitespace-nowrap"
      >
        <svg
          width="13"
          height="13"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
        </svg>
        Filter
        {selected.length > 0 && (
          <span
            style={{ backgroundColor: theme.primary, color: theme.primaryText }}
            className="flex items-center justify-center rounded-full text-[10px] font-semibold w-4 h-4"
          >
            {selected.length}
          </span>
        )}
      </button>

      {open && (
        <div
          style={{
            backgroundColor: theme.surfaceRaised ?? theme.surface,
            borderColor: theme.border,
          }}
          className="absolute right-0 mt-1 w-72 rounded-xl border shadow-lg z-30 p-4"
        >
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-1.5">
              <svg
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                style={{ color: theme.text }}
              >
                <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
              </svg>
              <span style={{ color: theme.text }} className="text-sm font-semibold">
                Filter
              </span>
            </div>
            {selected.length > 0 && (
              <button
                onClick={() => onChange([])}
                style={{ color: theme.primary }}
                className="text-xs font-medium"
              >
                Clear all
              </button>
            )}
          </div>

          <p
            style={{ color: theme.subtext }}
            className="text-[10px] font-semibold uppercase tracking-wide mb-2"
          >
            Activity
          </p>

          <div className="flex flex-wrap gap-2">
            {ACTIVITY_FILTER_OPTIONS.map((opt) => {
              const isSelected = selected.includes(opt.value);
              return (
                <button
                  key={opt.value}
                  onClick={() => toggle(opt.value)}
                  style={{
                    backgroundColor: isSelected ? theme.primarySubtle : theme.surface,
                    color: isSelected ? theme.primarySubtleText : theme.text,
                    borderColor: isSelected ? theme.primary : theme.border,
                  }}
                  className="px-3 py-1.5 text-xs font-medium rounded-full border whitespace-nowrap transition-colors"
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Mobile item card (used inside the web page's own small-viewport view) ──

// ─── Requesters (who asked for this item this month) ─────────────────────────

function RequestersSummary({
  requesters,
  expanded,
  onToggle,
  theme,
}: {
  requesters: ItemRequester[];
  expanded: boolean;
  onToggle: () => void;
  theme: any;
}) {
  if (requesters.length === 0) {
    return (
      <span style={{ color: theme.subtext }} className="text-xs">
        —
      </span>
    );
  }
  const top = requesters[0];
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      title="Show everyone who requested this item"
      className="flex items-center gap-1.5 text-left focus:outline-none"
    >
      <span className="min-w-0">
        <span
          style={{ color: theme.text }}
          className="block text-sm font-medium truncate max-w-[160px]"
        >
          {top.name}
        </span>
        <span style={{ color: theme.subtext }} className="block text-[11px]">
          {top.qtyRequested} requested
          {requesters.length > 1 ? ` · +${requesters.length - 1} more` : ""}
        </span>
      </span>
      <span style={{ color: theme.subtext }} className="text-[10px] flex-shrink-0">
        {expanded ? "▲" : "▼"}
      </span>
    </button>
  );
}

function RequestersList({
  requesters,
  unit,
  theme,
}: {
  requesters: ItemRequester[];
  unit: string;
  theme: any;
}) {
  const maxQty = Math.max(1, ...requesters.map((r) => r.qtyRequested));
  return (
    <div className="py-1">
      <p
        style={{ color: theme.subtext }}
        className="text-[10px] font-semibold uppercase tracking-wide mb-1.5"
      >
        Requested by ({requesters.length}) · ranked by quantity requested
      </p>
      <div className="flex flex-col gap-1">
        {requesters.map((r, idx) => (
          <div key={r.key} className="flex items-center gap-3 text-xs">
            <span style={{ color: theme.subtext }} className="w-5 text-right">
              {idx + 1}.
            </span>
            <span
              style={{ color: theme.text }}
              className="w-48 truncate font-medium"
              title={r.name}
            >
              {r.name}
            </span>
            <div
              style={{ backgroundColor: theme.border }}
              className="h-1.5 rounded-full flex-1 max-w-[200px] overflow-hidden"
            >
              <div
                style={{
                  width: `${(r.qtyRequested / maxQty) * 100}%`,
                  backgroundColor: theme.primary,
                }}
                className="h-full rounded-full"
              />
            </div>
            <span style={{ color: theme.text }} className="w-28 whitespace-nowrap">
              {r.qtyRequested} {unit} requested
            </span>
            <span style={{ color: theme.subtext }} className="w-20 whitespace-nowrap">
              {r.qtyIssued} issued
            </span>
            <span style={{ color: theme.subtext }} className="whitespace-nowrap">
              {r.requestCount} {r.requestCount === 1 ? "request" : "requests"}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function MonthlyItemCard({
  row,
  requesters,
  theme,
}: {
  row: MonthlyItemRow;
  requesters: ItemRequester[];
  theme: any;
}) {
  const [showRequesters, setShowRequesters] = useState(false);
  return (
    <div
      style={{ backgroundColor: theme.surface, borderColor: theme.border }}
      className="rounded-lg border px-3 py-2.5 mb-2"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p
            style={{ color: theme.text }}
            className="text-sm font-medium truncate"
          >
            {row.name}
          </p>
          <p style={{ color: theme.subtext }} className="text-[11px]">
            {formatPeso(row.pricePerUnit)} per unit
          </p>
        </div>
        <span
          style={{
            color:
              row.endingInventory === 0
                ? "#dc2626"
                : row.endingInventory <= 5
                  ? "#d97706"
                  : theme.text,
          }}
          className="text-base font-bold flex-shrink-0"
        >
          {row.endingInventory}
        </span>
      </div>

      <div
        style={{ borderColor: theme.border }}
        className="flex items-center justify-between gap-2 mt-2 pt-2 border-t text-[11px]"
      >
        <span style={{ color: theme.subtext }}>
          Beg. {row.beginningInventory}
        </span>
        <span
          style={{ color: row.totalConsumed > 0 ? "#dc2626" : theme.subtext }}
        >
          {row.totalConsumed > 0
            ? `-${row.totalConsumed} (${formatPeso(row.consumptionAmount)})`
            : "No consumption"}
        </span>
        <span
          style={{ color: row.totalDelivered > 0 ? "#16a34a" : theme.subtext }}
        >
          {row.totalDelivered > 0 ? `+${row.totalDelivered}` : "Delivered 0"}
        </span>
      </div>

      {requesters.length > 0 && (
        <div
          style={{ borderColor: theme.border }}
          className="mt-2 pt-2 border-t"
        >
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span style={{ color: theme.subtext }}>Top requester</span>
            <RequestersSummary
              requesters={requesters}
              expanded={showRequesters}
              onToggle={() => setShowRequesters((v) => !v)}
              theme={theme}
            />
          </div>
          {showRequesters && (
            <div className="mt-2 overflow-x-auto">
              <RequestersList requesters={requesters} unit={row.unit} theme={theme} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────

type Props = { user?: ADUser };

export default function MonthlyReportPage({ user }: Props) {
  const { theme } = useTheme();
  const {
    selectedMonth,
    setSelectedMonth,
    periodMode,
    setPeriodMode,
    customRange,
    setCustomRange,
    range,
    periodLabel,
    activeTab,
    setActiveTab,
    searchQuery,
    setSearchQuery,
    activityFilter,
    setActivityFilter,
    sortBy,
    setSortBy,
    transactions,
    loading,
    refreshing,
    error,
    loadData,
    tabCounts,
    filteredRows,
    requestersByItem,
    kpi,
    tabTotals,
  } = useMonthlyReportData({ user });
  const [expandedItemId, setExpandedItemId] = useState<string | null>(null);
  const [showPrint, setShowPrint] = useState(false);
  const toggleExpanded = (id: string) =>
    setExpandedItemId((cur) => (cur === id ? null : id));

  return (
    <div
      style={{ backgroundColor: theme.background }}
      className="flex flex-col h-full overflow-hidden"
    >
      {/* ── Header ── */}
      <div className="flex-shrink-0 px-4 pt-4 pb-0">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3 lg:gap-4 mb-4">
          <div>
            <h1
              style={{ color: theme.text }}
              className="text-xl lg:text-2xl font-bold leading-tight"
            >
              Monthly consumables report
            </h1>
            <p style={{ color: theme.subtext }} className="text-xs mt-0.5">
              Generated{" "}
              {new Date().toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
                year: "numeric",
              })}
              {` · ${periodLabel}`}
              {user ? ` · ${user.displayName}` : ""}
              {refreshing ? " · Refreshing…" : ""}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap lg:justify-end">
            <PeriodPicker
              mode={periodMode}
              onModeChange={setPeriodMode}
              month={selectedMonth}
              onMonthChange={setSelectedMonth}
              customRange={customRange}
              onCustomRangeChange={setCustomRange}
              periodLabel={periodLabel}
              theme={theme}
            />

            <button
              onClick={() => void loadData()}
              disabled={refreshing}
              title="Refresh"
              style={{
                backgroundColor: theme.surface,
                color: theme.text,
                borderColor: theme.border,
              }}
              className="flex items-center justify-center w-9 h-9 rounded-lg border disabled:opacity-50"
              onMouseEnter={(e) =>
                (e.currentTarget.style.backgroundColor = theme.bgHover)
              }
              onMouseLeave={(e) =>
                (e.currentTarget.style.backgroundColor = theme.surface)
              }
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                style={{
                  animation: refreshing
                    ? "spin 0.8s linear infinite"
                    : undefined,
                }}
              >
                <polyline points="23 4 23 10 17 10" />
                <polyline points="1 20 1 14 7 14" />
                <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
              </svg>
            </button>

            <button
              onClick={() =>
                void exportExcelReport(
                  filteredRows,
                  transactions,
                  range,
                  sortBy,
                )
              }
              disabled={filteredRows.length === 0}
              style={{
                backgroundColor: theme.surface,
                color: theme.text,
                borderColor: theme.border,
              }}
              className="flex items-center gap-1.5 h-9 px-3 text-sm font-medium rounded-lg border disabled:opacity-50 whitespace-nowrap"
              onMouseEnter={(e) =>
                (e.currentTarget.style.backgroundColor = theme.bgHover)
              }
              onMouseLeave={(e) =>
                (e.currentTarget.style.backgroundColor = theme.surface)
              }
            >
              <svg
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              Excel
            </button>

            <button
              onClick={() => setShowPrint(true)}
              disabled={filteredRows.length === 0}
              style={{
                backgroundColor: theme.surface,
                color: theme.text,
                borderColor: theme.border,
              }}
              className="flex items-center gap-1.5 h-9 px-3 text-sm font-medium rounded-lg border disabled:opacity-50 whitespace-nowrap"
              onMouseEnter={(e) =>
                (e.currentTarget.style.backgroundColor = theme.bgHover)
              }
              onMouseLeave={(e) =>
                (e.currentTarget.style.backgroundColor = theme.surface)
              }
            >
              <svg
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polyline points="6 9 6 2 18 2 18 9" />
                <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
                <rect x="6" y="14" width="12" height="8" />
              </svg>
              Print
            </button>
          </div>
        </div>

        {/* ── KPI Cards ── */}
        {!loading && (
          <div className="grid grid-cols-2 lg:flex gap-2 lg:gap-3 mb-4">
            <KpiCard
              label="Total Consumption Value"
              value={formatPeso(kpi.totalConsumptionValue)}
              sub="Office + Cleaning + PPE + Medicine"
              theme={theme}
            />
            <KpiCard
              label="Total Delivery Value"
              value={formatPeso(kpi.totalDeliveryValue)}
              sub="Restocked in this period"
              valueColor="#16a34a"
              theme={theme}
            />
            <KpiCard
              label="Items Consumed"
              value={String(kpi.itemsConsumed)}
              sub="Unique items moved"
              theme={theme}
            />
            <KpiCard
              label="Net Stock Change"
              value={`${kpi.netStockChange >= 0 ? "+" : "−"}${formatPeso(kpi.netStockChange)}`}
              sub="Consumed minus restocked"
              valueColor={kpi.netStockChange >= 0 ? "#16a34a" : "#dc2626"}
              theme={theme}
            />
          </div>
        )}

        {/* ── Search + activity filter ── */}
        <div className="flex items-center gap-2 mb-4 flex-wrap justify-between">
          <SearchBar value={searchQuery} onChange={setSearchQuery} theme={theme} />
          <div className="flex items-center gap-2">
            <SortSelect value={sortBy} onChange={setSortBy} theme={theme} />
            <ActivityFilterButton
              selected={activityFilter}
              onChange={setActivityFilter}
              theme={theme}
            />
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-xs px-3 py-2 mb-3">
            ⚠ {error}
          </div>
        )}

        {/* ── Category tabs ── */}
        <div
          style={{ borderBottom: `1px solid ${theme.border}` }}
          className="flex items-end gap-0 -mb-px overflow-x-auto"
        >
          {CATEGORY_TABS.map((tab) => {
            const isActive = activeTab === tab.value;
            const count = tabCounts[tab.value] ?? 0;
            return (
              <button
                key={tab.value}
                onClick={() => setActiveTab(tab.value)}
                style={{
                  color: isActive ? theme.primary : theme.subtext,
                  borderBottom: isActive
                    ? `2px solid ${theme.primary}`
                    : "2px solid transparent",
                  backgroundColor: "transparent",
                  flexShrink: 0,
                }}
                className="px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors focus:outline-none"
                onMouseEnter={(e) => {
                  if (!isActive) e.currentTarget.style.color = theme.text;
                }}
                onMouseLeave={(e) => {
                  if (!isActive) e.currentTarget.style.color = theme.subtext;
                }}
              >
                {tab.label}
                <span
                  style={{
                    backgroundColor: isActive ? theme.primary : theme.inputBg,
                    color: isActive ? theme.primaryText : theme.subtext,
                  }}
                  className="ml-1.5 px-1.5 py-0.5 rounded-full text-[10px] font-semibold"
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ── Table ── */}
      {loading ? (
        <div className="flex flex-1 items-center justify-center py-20">
          <div
            style={{ borderColor: theme.primary }}
            className="w-8 h-8 border-4 border-t-transparent rounded-full animate-spin"
          />
        </div>
      ) : filteredRows.length === 0 ? (
        <div className="flex flex-1 items-center justify-center py-20">
          <p style={{ color: theme.subtext }} className="text-sm">
            No data for this period.
          </p>
        </div>
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden lg:block flex-1 overflow-y-auto overflow-x-auto px-4 pb-4">
            <table
              className="min-w-full text-sm"
              style={{ borderCollapse: "separate", borderSpacing: 0 }}
            >
              <thead>
                <tr>
                  {[
                    { label: "ITEM", align: "left" },
                    { label: "BEG. INVTY", align: "right" },
                    { label: "ACTIVITY", align: "left" },
                    { label: "CONSUMED", align: "right" },
                    { label: "CONSUMED ₱", align: "right" },
                    { label: "DELIVERED", align: "right" },
                    { label: "DELIVERY ₱", align: "right" },
                    { label: "END INVTY", align: "right" },
                    { label: "REQUESTED BY", align: "left" },
                  ].map(({ label, align }) => (
                    <th
                      key={label}
                      style={{
                        color: theme.subtext,
                        borderBottom: `1px solid ${theme.border}`,
                        backgroundColor: theme.surfaceRaised,
                        position: "sticky",
                        top: 0,
                        zIndex: 10,
                        textAlign: align as any,
                      }}
                      className="px-3 py-2 text-xs font-semibold uppercase tracking-wide whitespace-nowrap"
                    >
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((row, index) => {
                  const requesters = requestersByItem[row.id] ?? [];
                  const isExpanded = expandedItemId === row.id;
                  const rowBg = index % 2 === 0 ? theme.surface : theme.background;
                  return (
                  <React.Fragment key={row.id}>
                  <tr
                    onClick={
                      requesters.length > 0 ? () => toggleExpanded(row.id) : undefined
                    }
                    style={{
                      backgroundColor: rowBg,
                      borderBottom: `1px solid ${theme.border}`,
                      cursor: requesters.length > 0 ? "pointer" : undefined,
                    }}
                  >
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <div>
                        <p
                          style={{ color: theme.text }}
                          className="text-sm font-medium"
                        >
                          {row.name}
                        </p>
                        <p
                          style={{ color: theme.subtext }}
                          className="text-[11px]"
                        >
                          {formatPeso(row.pricePerUnit)}
                        </p>
                      </div>
                    </td>

                    <td className="px-3 py-2.5 whitespace-nowrap text-right">
                      <span
                        style={{ color: theme.text }}
                        className="text-sm font-medium"
                      >
                        {row.beginningInventory}
                      </span>
                    </td>

                    <td className="px-3 py-2.5" style={{ minWidth: 220 }}>
                      <ActivitySparkline
                        dots={row.activityDots}
                        theme={theme}
                      />
                    </td>

                    <td className="px-3 py-2.5 whitespace-nowrap text-right">
                      <span
                        style={{
                          color:
                            row.totalConsumed > 0 ? "#dc2626" : theme.subtext,
                        }}
                        className="text-sm font-semibold"
                      >
                        {row.totalConsumed > 0 ? `-${row.totalConsumed}` : "0"}
                      </span>
                    </td>

                    <td className="px-3 py-2.5 whitespace-nowrap text-right">
                      <span
                        style={{
                          color:
                            row.consumptionAmount > 0
                              ? "#dc2626"
                              : theme.subtext,
                        }}
                        className="text-sm"
                      >
                        {row.consumptionAmount > 0
                          ? formatPeso(row.consumptionAmount)
                          : "—"}
                      </span>
                    </td>

                    <td className="px-3 py-2.5 whitespace-nowrap text-right">
                      <span
                        style={{
                          color:
                            row.totalDelivered > 0 ? "#16a34a" : theme.subtext,
                        }}
                        className="text-sm font-semibold"
                      >
                        {row.totalDelivered > 0
                          ? `+${row.totalDelivered}`
                          : "0"}
                      </span>
                    </td>

                    <td className="px-3 py-2.5 whitespace-nowrap text-right">
                      <span
                        style={{
                          color:
                            row.deliveryAmount > 0 ? "#16a34a" : theme.subtext,
                        }}
                        className="text-sm"
                      >
                        {row.deliveryAmount > 0
                          ? formatPeso(row.deliveryAmount)
                          : "—"}
                      </span>
                    </td>

                    <td className="px-3 py-2.5 whitespace-nowrap text-right">
                      <span
                        style={{
                          color:
                            row.endingInventory === 0
                              ? "#dc2626"
                              : row.endingInventory <= 5
                                ? "#d97706"
                                : theme.text,
                        }}
                        className="text-sm font-semibold"
                      >
                        {row.endingInventory}
                      </span>
                    </td>

                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <RequestersSummary
                        requesters={requesters}
                        expanded={isExpanded}
                        onToggle={() => toggleExpanded(row.id)}
                        theme={theme}
                      />
                    </td>
                  </tr>
                  {isExpanded && requesters.length > 0 && (
                    <tr style={{ backgroundColor: rowBg }}>
                      <td
                        colSpan={9}
                        className="px-6 pb-3"
                        style={{ borderBottom: `1px solid ${theme.border}` }}
                      >
                        <RequestersList
                          requesters={requesters}
                          unit={row.unit}
                          theme={theme}
                        />
                      </td>
                    </tr>
                  )}
                  </React.Fragment>
                  );
                })}

                {/* ── Footer totals row ── */}
                <tr
                  style={{
                    backgroundColor: theme.surfaceRaised,
                    borderTop: `2px solid ${theme.border}`,
                    position: "sticky",
                    bottom: 0,
                  }}
                >
                  <td colSpan={3} className="px-3 py-2.5">
                    <div className="flex items-center gap-3 flex-wrap">
                      <span
                        style={{ color: theme.subtext }}
                        className="text-[10px] font-semibold uppercase tracking-wide"
                      >
                        Activity legend:
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span
                          style={{
                            width: 7,
                            height: 7,
                            borderRadius: "50%",
                            backgroundColor: ACTIVITY_DOT_COLORS.delivered,
                            display: "inline-block",
                          }}
                        />
                        <span style={{ color: theme.subtext }} className="text-[11px]">
                          Delivery
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span
                          style={{
                            width: 7,
                            height: 7,
                            borderRadius: "50%",
                            backgroundColor: ACTIVITY_DOT_COLORS.consumed,
                            display: "inline-block",
                          }}
                        />
                        <span style={{ color: theme.subtext }} className="text-[11px]">
                          Consumed
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span
                          style={{
                            width: 7,
                            height: 7,
                            borderRadius: "50%",
                            backgroundColor: ACTIVITY_DOT_COLORS.both,
                            display: "inline-block",
                          }}
                        />
                        <span style={{ color: theme.subtext }} className="text-[11px]">
                          Delivered + Consumed
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span
                          style={{
                            width: 7,
                            height: 7,
                            borderRadius: "50%",
                            backgroundColor: ACTIVITY_DOT_COLORS.none,
                            display: "inline-block",
                            opacity: 0.6,
                          }}
                        />
                        <span style={{ color: theme.subtext }} className="text-[11px]">
                          No activity
                        </span>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <span
                      style={{ color: "#dc2626" }}
                      className="text-sm font-bold"
                    >
                      -{filteredRows.reduce((s, r) => s + r.totalConsumed, 0)}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <span
                      style={{ color: "#dc2626" }}
                      className="text-sm font-bold"
                    >
                      {formatPeso(tabTotals.totalConsumedP)}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <span
                      style={{ color: "#16a34a" }}
                      className="text-sm font-bold"
                    >
                      +{filteredRows.reduce((s, r) => s + r.totalDelivered, 0)}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <span
                      style={{ color: "#16a34a" }}
                      className="text-sm font-bold"
                    >
                      {tabTotals.totalDeliveredP > 0
                        ? formatPeso(tabTotals.totalDeliveredP)
                        : "—"}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-right" />
                  <td className="px-3 py-2.5" />
                </tr>
              </tbody>
            </table>
          </div>

          {/* Mobile cards (small-viewport web, e.g. narrow browser window) */}
          <div className="lg:hidden flex-1 overflow-y-auto px-4 pb-4">
            {filteredRows.map((row) => (
              <MonthlyItemCard
                key={row.id}
                row={row}
                requesters={requestersByItem[row.id] ?? []}
                theme={theme}
              />
            ))}

            <div
              style={{
                backgroundColor: theme.surfaceRaised,
                borderColor: theme.border,
              }}
              className="rounded-lg border px-3 py-2.5 mt-1"
            >
              <div className="flex items-center justify-between text-xs font-bold">
                <span style={{ color: theme.text }}>Total</span>
                <span style={{ color: "#dc2626" }}>
                  -{filteredRows.reduce((s, r) => s + r.totalConsumed, 0)} (
                  {formatPeso(tabTotals.totalConsumedP)})
                </span>
              </div>
              <div className="flex items-center justify-between text-xs font-bold mt-1">
                <span style={{ color: theme.text }}>Delivered</span>
                <span style={{ color: "#16a34a" }}>
                  +{filteredRows.reduce((s, r) => s + r.totalDelivered, 0)}
                  {tabTotals.totalDeliveredP > 0
                    ? ` (${formatPeso(tabTotals.totalDeliveredP)})`
                    : ""}
                </span>
              </div>
            </div>
          </div>
        </>
      )}

      <PrintMonthlyReportModal
        visible={showPrint}
        rows={filteredRows}
        title={(() => {
          const tabLabel = CATEGORY_TABS.find((t) => t.value === activeTab)?.label ?? "All";
          return tabLabel === "All" ? "Monthly Report" : `Monthly Report · ${tabLabel}`;
        })()}
        periodLabel={periodLabel}
        sortLabel={SORT_LABELS[sortBy]}
        onClose={() => setShowPrint(false)}
      />

      <style>{`
        @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
      `}</style>
    </div>
  );
}