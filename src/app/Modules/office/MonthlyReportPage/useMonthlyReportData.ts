// Shared data-fetching, aggregation, and export logic for the Monthly
// Report page — used by both MonthlyReportPage.web.tsx and
// MonthlyReportPage.native.tsx so the two platform UIs never drift out of
// sync on how numbers are computed.

import { useEffect, useState, useMemo, useCallback, useRef } from "react";
import {
  ADUser,
  OfficeInventoryItem,
  StockTransaction,
  SupplyRequest,
} from "../../../../../types";
import { getAllSupplyRequests } from "../../../../services/supplyRequest";
import {
  getAllInventoryItems,
  getAllStockTransactions,
} from "../../../../services/Officeinventory";
import { exportMonthlyReportPdf } from "../../../../services/exportMonthlyReportPdf";
import {
  exportMonthlyReportExcel,
  ExcelExportCategory,
  ExcelPeriodColumns,
} from "../../../../services/exportMonthlyReportExcel";

// ─── Types ────────────────────────────────────────────────────────────────

export type CategoryTab = "office_supplies" | "cleaning" | "ppe" | "medicine" | "pantry";

/** How the report rows are ordered on screen — and in print / Excel. */
export type SortOption = "name" | "most_consumed" | "highest_value";

/** Inclusive date range, both ends as YYYY-MM-DD. */
export type DateRange = { start: string; end: string };

export type PeriodMode = "month" | "last_3" | "last_6" | "this_year" | "custom";

export type ActivityDot = {
  type: "consumed" | "delivered" | "both" | "none";
  /** First day of the bucket (a day, or a week on long ranges). */
  date: string;
  /** Tooltip label, e.g. "Dec 4" or "Dec 1 – Dec 7". */
  label: string;
  deliveredQty: number;
  deliveredAmount: number;
  consumedQty: number;
  consumedAmount: number;
};

export type MonthlyItemRow = {
  id: string;
  itemCode: string;
  name: string;
  brand: string;
  category: string;
  unit: string;
  pricePerUnit: number;
  beginningInventory: number;
  totalConsumed: number;
  consumptionAmount: number;
  totalDelivered: number;
  deliveryAmount: number;
  endingInventory: number;
  activityDots: ActivityDot[];
};

/** One employee's activity on one item within the selected month. */
export type ItemRequester = {
  key: string;
  name: string;
  /** Number of supply requests that included this item. */
  requestCount: number;
  /** Total quantity asked for. */
  qtyRequested: number;
  /** Quantity actually issued (requests that reached "resolved"). */
  qtyIssued: number;
};

// ─── Constants ────────────────────────────────────────────────────────────

export const CATEGORY_TABS: {
  label: string;
  value: CategoryTab | "all";
}[] = [
  { label: "All", value: "all" },
  { label: "Office supplies", value: "office_supplies" },
  { label: "Cleaning", value: "cleaning" },
  { label: "PPE", value: "ppe" },
  { label: "Medicine", value: "medicine" },
  { label: "Pantry", value: "pantry" },
];

export const CATEGORY_MAP: Record<string, string> = {
  office_supplies: "Office Supplies",
  cleaning: "Cleaning",
  ppe: "PPE",
  medicine: "Medicine",
  pantry: "Pantry",
};

export const ACTIVITY_DOT_COLORS = {
  delivered: "#3b82f6",
  consumed: "#dc2626",
  both: "#8b5cf6",
  none: "#3f4a5c",
} as const;

export const PERIOD_OPTIONS: { value: PeriodMode; label: string }[] = [
  { value: "month", label: "Single month" },
  { value: "last_3", label: "Last 3 months" },
  { value: "last_6", label: "Last 6 months" },
  { value: "this_year", label: "This year" },
  { value: "custom", label: "Custom range" },
];

export const SORT_OPTIONS: { value: SortOption; label: string }[] = [
  { value: "name", label: "Item name (A–Z)" },
  { value: "most_consumed", label: "Most consumed (qty)" },
  { value: "highest_value", label: "Highest consumption ₱" },
];

/** Wording used in the printed / exported report header. */
export const SORT_LABELS: Record<SortOption, string> = {
  name: "Item name (A–Z)",
  most_consumed: "Most consumed (quantity)",
  highest_value: "Highest consumption amount",
};

export function sortMonthlyRows(rows: MonthlyItemRow[], sortBy: SortOption): MonthlyItemRow[] {
  const byName = (a: MonthlyItemRow, b: MonthlyItemRow) => a.name.localeCompare(b.name);
  const sorted = [...rows];
  if (sortBy === "most_consumed") {
    sorted.sort(
      (a, b) =>
        b.totalConsumed - a.totalConsumed ||
        b.consumptionAmount - a.consumptionAmount ||
        byName(a, b),
    );
  } else if (sortBy === "highest_value") {
    sorted.sort(
      (a, b) =>
        b.consumptionAmount - a.consumptionAmount ||
        b.totalConsumed - a.totalConsumed ||
        byName(a, b),
    );
  } else {
    sorted.sort(byName);
  }
  return sorted;
}

const POLL_INTERVAL_MS = 30_000;

// ─── Helpers ──────────────────────────────────────────────────────────────

export function formatPeso(amount: number): string {
  return `₱${Math.abs(amount).toLocaleString("en-PH", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
}

export function getYYYYMM(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function parseYYYYMM(yyyymm: string): { year: number; month: number } {
  const [y, m] = yyyymm.split("-").map(Number);
  return { year: y, month: m };
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

export function formatYearMonthDay(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

export function monthLabel(yyyymm: string): string {
  const { year, month } = parseYYYYMM(yyyymm);
  return new Date(year, month - 1, 1).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });
}

export function daysInMonth(yyyymm: string): number {
  const { year, month } = parseYYYYMM(yyyymm);
  return new Date(year, month, 0).getDate();
}

export function prevMonth(yyyymm: string): string {
  const { year, month } = parseYYYYMM(yyyymm);
  const d = new Date(year, month - 2, 1);
  return getYYYYMM(d);
}

export function nextMonth(yyyymm: string): string {
  const { year, month } = parseYYYYMM(yyyymm);
  const d = new Date(year, month, 1);
  return getYYYYMM(d);
}

export function isFutureMonth(yyyymm: string): boolean {
  return yyyymm > getYYYYMM(new Date());
}

export function normalizeDateString(value: string | undefined): string {
  if (!value) return "";
  return value.slice(0, 10);
}

export function formatDotDate(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

// ─── Date range helpers ─────────────────────────────────────────────────────

function parseISO(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function toISO(date: Date): string {
  return formatYearMonthDay(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

export function todayISO(): string {
  return toISO(new Date());
}

/** Whole calendar month as a range. */
export function monthRange(yyyymm: string): DateRange {
  const { year, month } = parseYYYYMM(yyyymm);
  return {
    start: formatYearMonthDay(year, month, 1),
    end: formatYearMonthDay(year, month, new Date(year, month, 0).getDate()),
  };
}

/** The `count` most recent calendar months, ending with the current one. */
function lastMonthsRange(count: number): DateRange {
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth() - (count - 1), 1);
  return { start: toISO(first), end: monthRange(getYYYYMM(now)).end };
}

export function resolveRange(
  mode: PeriodMode,
  selectedMonth: string,
  custom: DateRange,
): DateRange {
  switch (mode) {
    case "last_3":
      return lastMonthsRange(3);
    case "last_6":
      return lastMonthsRange(6);
    case "this_year": {
      const now = new Date();
      return {
        start: formatYearMonthDay(now.getFullYear(), 1, 1),
        end: monthRange(getYYYYMM(now)).end,
      };
    }
    case "custom": {
      // Tolerate the two ends being picked in either order.
      const [start, end] = custom.start <= custom.end
        ? [custom.start, custom.end]
        : [custom.end, custom.start];
      return { start, end };
    }
    default:
      return monthRange(selectedMonth);
  }
}

/** Every day in the range, as YYYY-MM-DD. */
export function eachDay(range: DateRange): string[] {
  const out: string[] = [];
  const d = parseISO(range.start);
  const end = parseISO(range.end);
  while (d <= end) {
    out.push(toISO(d));
    d.setDate(d.getDate() + 1);
  }
  return out;
}

function isMonthStart(iso: string) {
  return iso.endsWith("-01");
}

function isMonthEnd(iso: string) {
  return monthRange(iso.slice(0, 7)).end === iso;
}

/** Human label for a range: "December 2026", "Oct 2026 – Dec 2026" or
 *  "Oct 5, 2026 – Dec 18, 2026". */
export function formatRangeLabel(range: DateRange): string {
  const startMonth = range.start.slice(0, 7);
  const endMonth = range.end.slice(0, 7);
  if (isMonthStart(range.start) && isMonthEnd(range.end)) {
    if (startMonth === endMonth) return monthLabel(startMonth);
    const short = (ym: string) => {
      const { year, month } = parseYYYYMM(ym);
      return new Date(year, month - 1, 1).toLocaleDateString("en-US", {
        month: "short",
        year: "numeric",
      });
    };
    return `${short(startMonth)} – ${short(endMonth)}`;
  }
  const long = (iso: string) =>
    parseISO(iso).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  return range.start === range.end ? long(range.start) : `${long(range.start)} – ${long(range.end)}`;
}

/** Short, filename-safe version of the range, e.g. "2026-10_to_2026-12". */
export function rangeFileKey(range: DateRange): string {
  if (isMonthStart(range.start) && isMonthEnd(range.end)) {
    const a = range.start.slice(0, 7);
    const b = range.end.slice(0, 7);
    return a === b ? a : `${a}_to_${b}`;
  }
  return `${range.start}_to_${range.end}`;
}

/** Up to this many days the activity strip shows one dot per day; longer
 *  ranges show one dot per week so the column stays readable. */
const DAILY_DOT_LIMIT = 62;

export function buildActivityDots(txs: StockTransaction[], range: DateRange): ActivityDot[] {
  const days = eachDay(range);
  const bucketSize = days.length > DAILY_DOT_LIMIT ? 7 : 1;

  const byDay = new Map<string, StockTransaction[]>();
  txs.forEach((tx) => {
    const key = normalizeDateString(tx.transactionDate ?? tx.createdAt);
    const list = byDay.get(key);
    if (list) list.push(tx);
    else byDay.set(key, [tx]);
  });

  const dots: ActivityDot[] = [];

  for (let i = 0; i < days.length; i += bucketSize) {
    const bucketDays = days.slice(i, i + bucketSize);
    const dayStr = bucketDays[0];
    const lastDay = bucketDays[bucketDays.length - 1];
    const label =
      bucketDays.length === 1
        ? formatDotDate(dayStr)
        : `${formatDotDate(dayStr)} – ${formatDotDate(lastDay)}`;
    const dayTxs = bucketDays.flatMap((d) => byDay.get(d) ?? []);

    const deliveries = dayTxs.filter((tx) => tx.type === "delivery");
    const consumptions = dayTxs.filter(
      (tx) =>
        tx.type === "manual_adjustment" ||
        tx.type === "supply_request_fulfilled" ||
        tx.type === "ticket_deduction",
    );

    const deliveredQty = deliveries.reduce((s, tx) => s + tx.quantityChange, 0);
    const deliveredAmount = deliveries.reduce((s, tx) => s + tx.totalAmount, 0);
    const consumedQty = consumptions.reduce((s, tx) => s + Math.abs(tx.quantityChange), 0);
    const consumedAmount = consumptions.reduce((s, tx) => s + tx.totalAmount, 0);

    let type: ActivityDot["type"] = "none";
    if (deliveredQty > 0 && consumedQty > 0) type = "both";
    else if (deliveredQty > 0) type = "delivered";
    else if (consumedQty > 0) type = "consumed";

    dots.push({
      type,
      date: dayStr,
      label,
      deliveredQty,
      deliveredAmount,
      consumedQty,
      consumedAmount,
    });
  }
  return dots;
}

// Requests the employee withdrew or that were turned down don't reflect real
// demand from that person, so they're left out of the requester ranking.
const EXCLUDED_REQUESTER_STATUSES = new Set(["cancelled", "rejected"]);

/** Groups the selected period's supply requests by item, then by requester,
 *  ranked by quantity requested (highest first). */
export function buildRequestersByItem(
  requests: SupplyRequest[],
  range: DateRange,
): Record<string, ItemRequester[]> {
  const byItem = new Map<string, Map<string, ItemRequester>>();

  requests.forEach((r) => {
    if (EXCLUDED_REQUESTER_STATUSES.has(r.status)) return;
    const created = normalizeDateString(r.createdAt);
    if (created < range.start || created > range.end) return;

    const personKey = r.requestedById || `name:${r.requestedByName ?? ""}`;
    r.items.forEach((i) => {
      if (!i.itemId) return;
      let people = byItem.get(i.itemId);
      if (!people) {
        people = new Map();
        byItem.set(i.itemId, people);
      }
      let stat = people.get(personKey);
      if (!stat) {
        stat = {
          key: personKey,
          name: r.requestedByName || "Unknown",
          requestCount: 0,
          qtyRequested: 0,
          qtyIssued: 0,
        };
        people.set(personKey, stat);
      }
      stat.requestCount += 1;
      stat.qtyRequested += i.quantityRequested || 0;
      if (r.status === "resolved")
        stat.qtyIssued += i.quantityApproved ?? i.quantityRequested ?? 0;
    });
  });

  const out: Record<string, ItemRequester[]> = {};
  byItem.forEach((people, itemId) => {
    out[itemId] = [...people.values()].sort(
      (a, b) =>
        b.qtyRequested - a.qtyRequested ||
        b.requestCount - a.requestCount ||
        a.name.localeCompare(b.name),
    );
  });
  return out;
}

// ─── Export helpers ─────────────────────────────────────────────────────────

/**
 * Consumption columns for the Excel sheet:
 *  - range inside one calendar month → one column per day (day number)
 *  - range of up to 31 days across months → one column per day ("M/D")
 *  - anything longer → one column per month ("Oct '26")
 */
function buildExcelPeriodColumns(range: DateRange): {
  columns: ExcelPeriodColumns;
  indexOf: (iso: string) => number;
} {
  const days = eachDay(range);
  const sameMonth = range.start.slice(0, 7) === range.end.slice(0, 7);
  const label = formatRangeLabel(range).toUpperCase();

  if (sameMonth || days.length <= 31) {
    const pos = new Map(days.map((d, i) => [d, i]));
    return {
      columns: {
        heading: `${label} - Daily Consumption`,
        labels: days.map((d) =>
          sameMonth ? String(Number(d.slice(8))) : `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`,
        ),
        columnWidth: sameMonth ? 4.2 : 5.5,
      },
      indexOf: (iso) => pos.get(iso) ?? -1,
    };
  }

  const months: string[] = [];
  let ym = range.start.slice(0, 7);
  const lastYm = range.end.slice(0, 7);
  while (ym <= lastYm) {
    months.push(ym);
    ym = nextMonth(ym);
  }
  const pos = new Map(months.map((m, i) => [m, i]));
  return {
    columns: {
      heading: `${label} - Monthly Consumption`,
      labels: months.map((m) => {
        const { year, month } = parseYYYYMM(m);
        const name = new Date(year, month - 1, 1).toLocaleDateString("en-US", { month: "short" });
        return `${name} '${String(year).slice(2)}`;
      }),
      columnWidth: 9,
    },
    indexOf: (iso) => pos.get(iso.slice(0, 7)) ?? -1,
  };
}

function buildExcelCategories(
  rows: MonthlyItemRow[],
  txs: StockTransaction[],
  range: DateRange,
  indexOf: (iso: string) => number,
  columnCount: number,
): ExcelExportCategory[] {
  const startISO = range.start;
  const endISO = range.end;

  const normalizedTxs = txs.map((tx) => ({
    ...tx,
    transactionDate: normalizeDateString(tx.transactionDate ?? tx.createdAt),
    createdAt: normalizeDateString(tx.createdAt),
  }));

  const categories: ExcelExportCategory[] = [
    "office_supplies",
    "cleaning",
    "ppe",
    "medicine",
  ].map((categoryKey) => {
    const rowsForCategory = rows.filter((row) => row.category === categoryKey);
    return {
      categoryKey,
      rows: rowsForCategory.map((row) => {
        const periodConsumption = Array(columnCount).fill(0);
        normalizedTxs
          .filter(
            (tx) =>
              tx.itemId === row.id &&
              tx.transactionDate >= startISO &&
              tx.transactionDate <= endISO &&
              [
                "manual_adjustment",
                "supply_request_fulfilled",
                "ticket_deduction",
              ].includes(tx.type),
          )
          .forEach((tx) => {
            const idx = indexOf(tx.transactionDate);
            if (idx >= 0) periodConsumption[idx] += Math.abs(tx.quantityChange);
          });

        return {
          id: row.id,
          itemCode: row.itemCode,
          name: row.name,
          brand: row.brand,
          unit: row.unit,
          pricePerUnit: row.pricePerUnit,
          beginningInventory: row.beginningInventory,
          periodConsumption,
          totalConsumed: row.totalConsumed,
          totalDelivered: row.totalDelivered,
          endingInventory: row.endingInventory,
        };
      }),
    };
  });

  return categories.filter((category) => category.rows.length > 0);
}

export function exportCsv(rows: MonthlyItemRow[], range: DateRange) {
  const headers = [
    "Item Code", "Item Name", "Brand", "Category", "Unit", "Price/Unit",
    "Beg. Inventory", "Consumed", "Consumption Value", "Delivered",
    "Delivery Value", "Ending Inventory",
  ];
  const lines = rows.map((r) =>
    [
      r.itemCode, r.name, r.brand, CATEGORY_MAP[r.category] ?? r.category,
      r.unit, r.pricePerUnit, r.beginningInventory, r.totalConsumed,
      r.consumptionAmount, r.totalDelivered, r.deliveryAmount, r.endingInventory,
    ]
      .map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`)
      .join(","),
  );
  const csv = [headers.join(","), ...lines].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `consumables_report_${rangeFileKey(range)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportPdfReport(
  rows: MonthlyItemRow[],
  range: DateRange,
  sortBy: SortOption = "name",
) {
  exportMonthlyReportPdf(rows, formatRangeLabel(range), SORT_LABELS[sortBy], rangeFileKey(range));
}

/** Rows are written in the order given — pass the already-sorted rows. */
export async function exportExcelReport(
  rows: MonthlyItemRow[],
  txs: StockTransaction[],
  range: DateRange,
  sortBy: SortOption = "name",
) {
  const { columns, indexOf } = buildExcelPeriodColumns(range);
  const categories = buildExcelCategories(rows, txs, range, indexOf, columns.labels.length);
  await exportMonthlyReportExcel(categories, columns, {
    periodLabel: formatRangeLabel(range),
    fileKey: rangeFileKey(range),
    sortLabel: SORT_LABELS[sortBy],
  });
}

// ─── The shared hook ────────────────────────────────────────────────────────

type Props = { user?: ADUser };

export function useMonthlyReportData({ user }: Props) {
  const [selectedMonth, setSelectedMonth] = useState<string>(getYYYYMM(new Date()));
  const [activeTab, setActiveTab] = useState<CategoryTab | "all">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [activityFilter, setActivityFilter] = useState<ActivityDot["type"][]>([]);
  const [sortBy, setSortBy] = useState<SortOption>("name");
  const [periodMode, setPeriodMode] = useState<PeriodMode>("month");
  const [customRange, setCustomRange] = useState<DateRange>(() => ({
    start: monthRange(getYYYYMM(new Date())).start,
    end: todayISO(),
  }));
  const range = useMemo(
    () => resolveRange(periodMode, selectedMonth, customRange),
    [periodMode, selectedMonth, customRange],
  );
  const periodLabel = useMemo(() => formatRangeLabel(range), [range]);
  const [items, setItems] = useState<OfficeInventoryItem[]>([]);
  const [transactions, setTransactions] = useState<StockTransaction[]>([]);
  const [supplyRequests, setSupplyRequests] = useState<SupplyRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const isFirstLoad = useRef(true);

  const loadData = useCallback(async () => {
    if (isFirstLoad.current) setLoading(true);
    else setRefreshing(true);
    setError("");

    try {
      const [inv, txs, reqs] = await Promise.all([
        getAllInventoryItems(),
        getAllStockTransactions(),
        // Requester breakdown is a nice-to-have — never let it break the report.
        getAllSupplyRequests().catch((err) => {
          console.warn("MonthlyReportPage: could not load supply requests:", err);
          return [] as SupplyRequest[];
        }),
      ]);
      setItems(inv);
      setTransactions(txs);
      setSupplyRequests(reqs);
    } catch (err) {
      console.error("MonthlyReportPage loadData failed:", err);
      setError("Couldn't load the latest data. Showing last known values.");
    } finally {
      isFirstLoad.current = false;
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData, range.start, range.end]);

  // Background polling + refetch on focus is a web-only concept (window
  // events), so it's guarded here rather than duplicated in each platform
  // file.
  useEffect(() => {
    const intervalId = setInterval(loadData, POLL_INTERVAL_MS);
    let removeFocusListener: (() => void) | undefined;
    if (typeof window !== "undefined" && window.addEventListener) {
      const onFocus = () => loadData();
      window.addEventListener("focus", onFocus);
      removeFocusListener = () => window.removeEventListener("focus", onFocus);
    }
    return () => {
      clearInterval(intervalId);
      removeFocusListener?.();
    };
  }, [loadData]);

  const monthlyRows = useMemo((): MonthlyItemRow[] => {
    const startISO = range.start;
    const endISO = range.end;

    const normalizedTransactions = transactions.map((tx) => ({
      ...tx,
      transactionDate: normalizeDateString(tx.transactionDate ?? tx.createdAt),
      createdAt: normalizeDateString(tx.createdAt),
    }));

    const monthTxs = normalizedTransactions.filter((tx) => {
      const d = tx.transactionDate;
      return d >= startISO && d <= endISO;
    });

    return items
      .map((item) => {
        const monthForItem = monthTxs.filter((tx) => tx.itemId === item.id);

        const sumFromStart = normalizedTransactions
          .filter((tx) => tx.transactionDate >= startISO && tx.itemId === item.id)
          .reduce((acc, tx) => acc + tx.quantityChange, 0);

        const beginningInventory = Math.max(0, item.currentStock - sumFromStart);

        const totalConsumed = monthForItem
          .filter(
            (tx) =>
              tx.type === "manual_adjustment" ||
              tx.type === "supply_request_fulfilled" ||
              tx.type === "ticket_deduction",
          )
          .reduce((acc, tx) => acc + Math.abs(tx.quantityChange), 0);

        const consumptionAmount = monthForItem
          .filter(
            (tx) =>
              tx.type === "manual_adjustment" ||
              tx.type === "supply_request_fulfilled" ||
              tx.type === "ticket_deduction",
          )
          .reduce((acc, tx) => acc + tx.totalAmount, 0);

        const totalDelivered = monthForItem
          .filter((tx) => tx.type === "delivery")
          .reduce((acc, tx) => acc + tx.quantityChange, 0);

        const deliveryAmount = monthForItem
          .filter((tx) => tx.type === "delivery")
          .reduce((acc, tx) => acc + tx.totalAmount, 0);

        const endingInventory = beginningInventory - totalConsumed + totalDelivered;

        const activityDots = buildActivityDots(monthForItem, range);

        return {
          id: item.id,
          itemCode: item.itemCode,
          name: item.name,
          brand: item.brand ?? "",
          category: item.category,
          unit: item.unit,
          pricePerUnit: item.pricePerUnit,
          beginningInventory,
          totalConsumed,
          consumptionAmount,
          totalDelivered,
          deliveryAmount,
          endingInventory,
          activityDots,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [items, transactions, range]);

  const requestersByItem = useMemo(
    () => buildRequestersByItem(supplyRequests, range),
    [supplyRequests, range],
  );

  const tabCounts = useMemo(() => {
    const counts: Record<string, number> = { all: monthlyRows.length };
    monthlyRows.forEach((r) => {
      counts[r.category] = (counts[r.category] ?? 0) + 1;
    });
    return counts;
  }, [monthlyRows]);

  const filteredRows = useMemo(() => {
    let rows = activeTab === "all" ? monthlyRows : monthlyRows.filter((r) => r.category === activeTab);

    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      rows = rows.filter(
        (r) =>
          r.name.toLowerCase().includes(q) ||
          r.itemCode.toLowerCase().includes(q) ||
          r.brand.toLowerCase().includes(q),
      );
    }

    if (activityFilter.length > 0) {
      rows = rows.filter((r) => r.activityDots.some((dot) => activityFilter.includes(dot.type)));
    }

    return sortMonthlyRows(rows, sortBy);
  }, [monthlyRows, activeTab, searchQuery, activityFilter, sortBy]);

  const kpi = useMemo(() => {
    const totalConsumptionValue = monthlyRows.reduce((s, r) => s + r.consumptionAmount, 0);
    const totalDeliveryValue = monthlyRows.reduce((s, r) => s + r.deliveryAmount, 0);
    const itemsConsumed = monthlyRows.filter((r) => r.totalConsumed > 0).length;
    const netStockChange = totalDeliveryValue - totalConsumptionValue;
    return { totalConsumptionValue, totalDeliveryValue, itemsConsumed, netStockChange };
  }, [monthlyRows]);

  const tabTotals = useMemo(() => {
    const totalConsumedP = filteredRows.reduce((s, r) => s + r.consumptionAmount, 0);
    const totalDeliveredP = filteredRows.reduce((s, r) => s + r.deliveryAmount, 0);
    return { totalConsumedP, totalDeliveredP };
  }, [filteredRows]);

  return {
    user,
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
    monthlyRows,
    requestersByItem,
    tabCounts,
    filteredRows,
    kpi,
    tabTotals,
  };
}