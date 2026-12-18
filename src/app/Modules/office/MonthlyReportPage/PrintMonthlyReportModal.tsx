// app/Modules/office/MonthlyReportPage/PrintMonthlyReportModal.tsx
//
// Web-only print preview for the Monthly Report. Same ink-saving look as the
// Office Inventory printout (see ../Modal/printTheme.ts), with the monthly
// report's columns, grouped into one section per category.
// The preview iframe and the actual print use the same HTML, and the rows
// are passed in already sorted, so each section follows whatever sort is
// chosen on the page (e.g. most consumed first).

import React, { useMemo, useRef } from "react";
import { useTheme } from "../../../../theme/ThemeContext";
import { type MonthlyItemRow } from "./useMonthlyReportData";
import {
  groupByCategory,
  printBaseCss,
  printCategoryColor,
  printSectionLabel,
} from "../Modal/printTheme";

// ─── Printable document ───────────────────────────────────────────────────

const escapeHtml = (value: unknown) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const peso = (n: number) =>
  n
    ? `₱${Math.abs(n).toLocaleString("en-PH", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`
    : "—";

const COL_COUNT = 12;
/** Shared column widths so every section and the grand total line up. */
const COLGROUP = `<colgroup>${[3, 9, 22, 13, 6, 7, 6, 7, 8, 7, 7, 5]
  .map((w) => `<col style="width:${w}%" />`)
  .join("")}</colgroup>`;
/** Columns before "Consumed": #, code, name, brand, unit, price, beg. */
const LEAD_COLS = 7;

type Totals = { consumed: number; consumedAmt: number; delivered: number; deliveredAmt: number };

function sumRows(rows: MonthlyItemRow[]): Totals {
  return rows.reduce(
    (t, r) => ({
      consumed: t.consumed + r.totalConsumed,
      consumedAmt: t.consumedAmt + r.consumptionAmount,
      delivered: t.delivered + r.totalDelivered,
      deliveredAmt: t.deliveredAmt + r.deliveryAmount,
    }),
    { consumed: 0, consumedAmt: 0, delivered: 0, deliveredAmt: 0 },
  );
}

function totalCells(t: Totals): string {
  return `
    <td class="n red">${t.consumed > 0 ? `-${t.consumed}` : "0"}</td>
    <td class="n red">${peso(t.consumedAmt)}</td>
    <td class="n green">${t.delivered > 0 ? `+${t.delivered}` : "0"}</td>
    <td class="n green">${peso(t.deliveredAmt)}</td>
    <td></td>`;
}

function buildRow(r: MonthlyItemRow, i: number): string {
  const endClass = r.endingInventory <= 0 ? "red" : r.endingInventory <= 5 ? "amber" : "";
  return `<tr>
    <td class="num">${i + 1}</td>
    <td class="code">${escapeHtml(r.itemCode)}</td>
    <td>${escapeHtml(r.name)}</td>
    <td>${escapeHtml(r.brand || "—")}</td>
    <td>${escapeHtml(r.unit)}</td>
    <td class="n muted">${peso(r.pricePerUnit)}</td>
    <td class="n">${r.beginningInventory}</td>
    <td class="n ${r.totalConsumed > 0 ? "strong red" : "muted"}">${r.totalConsumed > 0 ? `-${r.totalConsumed}` : "0"}</td>
    <td class="n ${r.consumptionAmount > 0 ? "red" : "muted"}">${peso(r.consumptionAmount)}</td>
    <td class="n ${r.totalDelivered > 0 ? "strong green" : "muted"}">${r.totalDelivered > 0 ? `+${r.totalDelivered}` : "0"}</td>
    <td class="n ${r.deliveryAmount > 0 ? "green" : "muted"}">${peso(r.deliveryAmount)}</td>
    <td class="n strong ${endClass}">${r.endingInventory}</td>
  </tr>`;
}

function buildSection(category: string, rows: MonthlyItemRow[]): string {
  const color = printCategoryColor(category);
  const label = printSectionLabel(category);
  return `
  <table class="section" style="--cat:${color}">
    ${COLGROUP}
    <thead>
      <tr><th colspan="${COL_COUNT}" class="section-title">
        ${escapeHtml(label.toUpperCase())}
        <span class="section-count">${rows.length} item${rows.length === 1 ? "" : "s"}</span>
      </th></tr>
      <tr class="cols">
        <th>#</th>
        <th>Item Code</th>
        <th>Item Name</th>
        <th>Brand</th>
        <th>Unit</th>
        <th class="n">Price/Unit</th>
        <th class="n">Beg. Invty</th>
        <th class="n">Consumed</th>
        <th class="n">Consumed ₱</th>
        <th class="n">Delivered</th>
        <th class="n">Delivery ₱</th>
        <th class="n">End Invty</th>
      </tr>
    </thead>
    <tbody>
      ${rows.map(buildRow).join("")}
    </tbody>
    <tfoot>
      <tr>
        <td colspan="${LEAD_COLS}">Section total</td>
        ${totalCells(sumRows(rows))}
      </tr>
    </tfoot>
  </table>`;
}

export function buildMonthlyReportPrintHtml(
  rows: MonthlyItemRow[],
  title: string,
  periodLabel: string,
  sortLabel: string,
) {
  const printedOn = new Date().toLocaleString("en-PH", {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

  // Group by category; rows keep the order they came in (the page's sort).
  const groups = groupByCategory(rows);
  const sections = groups.map(([c, list]) => buildSection(c, list)).join("");
  const grand = sumRows(rows);

  const grandTotal =
    groups.length > 1
      ? `
  <table class="grand">
    ${COLGROUP}
    <tbody>
      <tr>
        <td colspan="${LEAD_COLS}">GRAND TOTAL · ${rows.length} items</td>
        ${totalCells(grand)}
      </tr>
    </tbody>
  </table>`
      : "";

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<style>${printBaseCss("landscape")}
  table.section, table.grand { table-layout: fixed; }
  td { overflow-wrap: anywhere; }
</style>
</head>
<body>
  <div class="page">
    <div class="header">
      <div>
        <h1>${escapeHtml(title)}</h1>
        <div class="sub">Consumables report · ${escapeHtml(periodLabel)}</div>
      </div>
      <div class="meta">
        Printed: <b>${escapeHtml(printedOn)}</b><br />
        Sorted by: <b>${escapeHtml(sortLabel)}</b><br />
        Total items: <b>${rows.length}</b>
      </div>
    </div>
    ${sections || `<table><tbody><tr><td class="empty">No items to print.</td></tr></tbody></table>`}
    ${grandTotal}
  </div>
</body>
</html>`;
}

// ─── Preview modal ─────────────────────────────────────────────────────────

type Props = {
  visible: boolean;
  rows: MonthlyItemRow[];
  title: string;
  periodLabel: string;
  sortLabel: string;
  onClose: () => void;
};

const PrintMonthlyReportModal: React.FC<Props> = ({
  visible,
  rows,
  title,
  periodLabel,
  sortLabel,
  onClose,
}) => {
  const { theme } = useTheme();
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const html = useMemo(
    () => (visible ? buildMonthlyReportPrintHtml(rows, title, periodLabel, sortLabel) : ""),
    [visible, rows, title, periodLabel, sortLabel],
  );

  if (!visible) return null;

  const handlePrint = () => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.focus();
    win.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div
        style={{ backgroundColor: theme.surface, borderColor: theme.border }}
        className="flex flex-col w-full max-w-6xl h-[90vh] rounded-xl border overflow-hidden"
      >
        <div
          style={{ borderBottom: `1px solid ${theme.border}` }}
          className="flex items-center justify-between gap-3 px-5 py-3"
        >
          <div>
            <h3 style={{ color: theme.text }} className="text-sm font-semibold">
              Print Preview
            </h3>
            <p style={{ color: theme.subtext }} className="text-xs mt-0.5">
              {rows.length} item{rows.length === 1 ? "" : "s"} · {periodLabel} · Sorted by{" "}
              {sortLabel}
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              style={{ backgroundColor: theme.surface, color: theme.text, borderColor: theme.border }}
              className="px-3 py-2 text-sm font-medium rounded-lg border"
            >
              Close
            </button>
            <button
              type="button"
              onClick={handlePrint}
              disabled={rows.length === 0}
              style={{
                backgroundColor: theme.primary,
                color: theme.primaryText,
                opacity: rows.length === 0 ? 0.5 : 1,
              }}
              className="px-4 py-2 text-sm font-medium rounded-lg"
            >
              Print
            </button>
          </div>
        </div>

        <iframe
          ref={iframeRef}
          title="Monthly report print preview"
          srcDoc={html}
          className="flex-1 w-full border-0"
          style={{ backgroundColor: "#e5e7eb" }}
        />
      </div>
    </div>
  );
};

export default PrintMonthlyReportModal;
