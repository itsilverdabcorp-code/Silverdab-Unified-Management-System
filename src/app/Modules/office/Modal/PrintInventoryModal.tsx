import React, { useMemo, useRef } from "react";
import { OfficeInventoryItem } from "../../../../../types";
import { useTheme } from "../../../../theme/ThemeContext";
import { STOCK_STATUS_STYLE } from "../OfficeInventoryPage/useOfficeInventoryData";

// ─── Printable document ───────────────────────────────────────────────────
// The preview iframe and the actual print use the same HTML, so what you
// see in the preview is exactly what comes out of the printer.
// Price is intentionally left out.

const escapeHtml = (value: unknown) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

export function buildInventoryPrintHtml(items: OfficeInventoryItem[], title: string) {
  const printedOn = new Date().toLocaleString("en-PH", {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

  const rows = items
    .map((item, i) => {
      const s = STOCK_STATUS_STYLE[item.stockStatus];
      return `<tr>
        <td class="num">${i + 1}</td>
        <td class="code">${escapeHtml(item.itemCode)}</td>
        <td>${escapeHtml(item.name)}</td>
        <td>${escapeHtml(item.brand || "—")}</td>
        <td>${escapeHtml(item.unit)}</td>
        <td class="stock">${escapeHtml(item.currentStock)}</td>
        <td><span class="badge" style="background:${s.bg};color:${s.text}">${escapeHtml(s.label)}</span></td>
      </tr>`;
    })
    .join("");

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<style>
  @page { size: A4 portrait; margin: 12mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { margin: 0; font-family: "Segoe UI", Arial, sans-serif; color: #111827; font-size: 11px; }
  .page { background: #fff; }
  .header { display: flex; justify-content: space-between; align-items: flex-end;
            border-bottom: 2px solid #111827; padding-bottom: 8px; margin-bottom: 12px; }
  h1 { font-size: 18px; margin: 0; }
  .sub { color: #4b5563; font-size: 11px; margin-top: 2px; }
  .meta { text-align: right; color: #4b5563; font-size: 10px; line-height: 1.5; }
  table { width: 100%; border-collapse: collapse; }
  thead { display: table-header-group; }
  tr { page-break-inside: avoid; break-inside: avoid; }
  th { background: #f3f4f6; text-align: left; font-size: 10px; text-transform: uppercase;
       letter-spacing: .03em; color: #374151; padding: 6px 8px; border: 1px solid #d1d5db; }
  td { padding: 5px 8px; border: 1px solid #e5e7eb; vertical-align: middle; }
  tbody tr:nth-child(even) td { background: #fafafa; }
  td.num { width: 32px; text-align: center; color: #6b7280; }
  td.code { white-space: nowrap; color: #374151; }
  td.stock { text-align: right; font-weight: 600; width: 60px; }
  th.stock { text-align: right; }
  .badge { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 10px;
           font-weight: 600; white-space: nowrap; }
  .empty { text-align: center; color: #6b7280; padding: 24px; }

  @media screen {
    html { background: #e5e7eb; }
    body { padding: 24px 0; }
    .page { width: 210mm; min-height: 297mm; margin: 0 auto; padding: 12mm;
            box-shadow: 0 2px 12px rgba(0,0,0,.15); }
  }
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
        Printed: ${escapeHtml(printedOn)}<br />
        Total items: ${items.length}
      </div>
    </div>
    <table>
      <thead>
        <tr>
          <th>#</th>
          <th>Item Code</th>
          <th>Item Name</th>
          <th>Brand</th>
          <th>Unit</th>
          <th class="stock">Stock</th>
          <th>Status</th>
        </tr>
      </thead>
      <tbody>
        ${rows || `<tr><td colspan="7" class="empty">No items to print.</td></tr>`}
      </tbody>
    </table>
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
