import React, { useMemo, useRef } from "react";
import { OfficeInventoryItem } from "../../../../../types";
import { useTheme } from "../../../../theme/ThemeContext";
import { STOCK_STATUS_STYLE } from "../OfficeInventoryPage/useOfficeInventoryData";
import {
  groupByCategory,
  printBadge,
  printBaseCss,
  printCategoryColor,
  printSectionLabel,
  PRINT_COLORS,
} from "./printTheme";

// ─── Printable document ───────────────────────────────────────────────────
// The preview iframe and the actual print use the same HTML, so what you
// see in the preview is exactly what comes out of the printer.
// Items are grouped into one section per category (same layout as the
// Monthly Report printout) and the ink-saving style from printTheme is used:
// coloured text and thin lines only, no solid fills.
// Price is intentionally left out.

const escapeHtml = (value: unknown) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const COL_COUNT = 7;
/** Shared column widths so every section lines up. */
const COLGROUP = `<colgroup>${[5, 14, 33, 20, 9, 8, 11]
  .map((w) => `<col style="width:${w}%" />`)
  .join("")}</colgroup>`;

function statusCounts(items: OfficeInventoryItem[]) {
  return {
    low: items.filter((i) => i.stockStatus === "low_stock").length,
    out: items.filter((i) => i.stockStatus === "out_of_stock").length,
  };
}

function countSummary(items: OfficeInventoryItem[]): string {
  const { low, out } = statusCounts(items);
  const parts = [`${items.length} item${items.length === 1 ? "" : "s"}`];
  if (low) parts.push(`<span class="amber">${low} low</span>`);
  if (out) parts.push(`<span class="red">${out} out</span>`);
  return parts.join(" · ");
}

function buildRow(item: OfficeInventoryItem, i: number): string {
  const s = STOCK_STATUS_STYLE[item.stockStatus];
  const stockClass =
    item.stockStatus === "out_of_stock" ? "red" : item.stockStatus === "low_stock" ? "amber" : "";
  return `<tr>
    <td class="num">${i + 1}</td>
    <td class="code">${escapeHtml(item.itemCode)}</td>
    <td>${escapeHtml(item.name)}</td>
    <td>${escapeHtml(item.brand || "—")}</td>
    <td>${escapeHtml(item.unit)}</td>
    <td class="n strong ${stockClass}">${escapeHtml(item.currentStock)}</td>
    <td>${printBadge(escapeHtml(s.label), s.text)}</td>
  </tr>`;
}

function buildSection(category: string, items: OfficeInventoryItem[]): string {
  return `
  <table class="section" style="--cat:${printCategoryColor(category)}">
    ${COLGROUP}
    <thead>
      <tr><th colspan="${COL_COUNT}" class="section-title">
        ${escapeHtml(printSectionLabel(category).toUpperCase())}
        <span class="section-count">${countSummary(items)}</span>
      </th></tr>
      <tr>
        <th>#</th>
        <th>Item Code</th>
        <th>Item Name</th>
        <th>Brand</th>
        <th>Unit</th>
        <th class="n">Stock</th>
        <th>Status</th>
      </tr>
    </thead>
    <tbody>
      ${items.map(buildRow).join("")}
    </tbody>
  </table>`;
}

export function buildInventoryPrintHtml(items: OfficeInventoryItem[], title: string) {
  const printedOn = new Date().toLocaleString("en-PH", {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

  // Rows keep the order they came in (the page's sort) inside each section.
  const groups = groupByCategory(items);
  const sections = groups.map(([c, list]) => buildSection(c, list)).join("");

  const { low, out } = statusCounts(items);
  const grandTotal =
    groups.length > 1
      ? `
  <table class="grand">
    <tbody>
      <tr>
        <td>TOTAL · ${items.length} items in ${groups.length} categories</td>
        <td class="n">
          <span style="color:${PRINT_COLORS.green}">${items.length - low - out} in stock</span> ·
          <span class="amber">${low} low</span> ·
          <span class="red">${out} out of stock</span>
        </td>
      </tr>
    </tbody>
  </table>`
      : "";

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<style>${printBaseCss("portrait")}
  table.section { table-layout: fixed; }
  td { overflow-wrap: anywhere; }
</style>
</head>
<body>
  <div class="page">
    <div class="header">
      <div>
        <h1>${escapeHtml(title)}</h1>
        <div class="sub">Inventory stock list</div>
      </div>
      <div class="meta">
        Printed: <b>${escapeHtml(printedOn)}</b><br />
        Total items: <b>${items.length}</b>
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
  items: OfficeInventoryItem[];
  title: string;
  onClose: () => void;
};

const PrintInventoryModal: React.FC<Props> = ({ visible, items, title, onClose }) => {
  const { theme } = useTheme();
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const html = useMemo(
    () => (visible ? buildInventoryPrintHtml(items, title) : ""),
    [visible, items, title],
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
        className="flex flex-col w-full max-w-5xl h-[90vh] rounded-xl border overflow-hidden"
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
              {items.length} item{items.length === 1 ? "" : "s"} · Item code, name, brand, unit,
              stock and status (price not included)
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
              disabled={items.length === 0}
              style={{
                backgroundColor: theme.primary,
                color: theme.primaryText,
                opacity: items.length === 0 ? 0.5 : 1,
              }}
              className="px-4 py-2 text-sm font-medium rounded-lg"
            >
              Print
            </button>
          </div>
        </div>

        <iframe
          ref={iframeRef}
          title="Inventory print preview"
          srcDoc={html}
          className="flex-1 w-full border-0"
          style={{ backgroundColor: "#e5e7eb" }}
        />
      </div>
    </div>
  );
};

export default PrintInventoryModal;
