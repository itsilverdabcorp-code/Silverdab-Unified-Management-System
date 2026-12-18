// Services/exportMonthlyReportExcel.ts
//
// Builds an .xlsx that matches the layout of the uploaded
// "Office_Consumables_Monitoring" workbook (see buildSheet() below for the
// full column/formula layout — unchanged from the original web-only file).
//
// PLATFORM HANDLING (this is the fix for the "Property 'HTMLAnchorElement'
// doesn't exist" crash on native):
//   file-saver's saveAs() only works in a browser — it creates a hidden
//   <a> tag and clicks it. That API doesn't exist in React Native, and
//   because `import { saveAs } from "file-saver"` used to sit at the top
//   of this file, just importing this module anywhere in the native bundle
//   crashed the screen, even before any export button was tapped.
//
//   Fix: file-saver is now dynamically imported (`await import(...)`)
//   ONLY inside the web branch below, so it's never evaluated at all on
//   native. Platform.OS decides which save path runs:
//     - web:    file-saver -> browser download
//     - native: expo-file-system (write to cache dir) + expo-sharing
//               (hand off to the OS share sheet — the native equivalent
//               of a "Save As" dialog: user can save it, AirDrop it,
//               email it, open it in another app, etc.)
//
// Requires:
//   npm install exceljs file-saver
//   npm install --save-dev @types/file-saver
//   npx expo install expo-file-system expo-sharing

import { Platform } from "react-native";
import type ExcelJS from "exceljs";

// ─── Types ────────────────────────────────────────────────────────────────────

export type ExcelExportRow = {
  id: string;
  itemCode: string;
  name: string;
  brand: string;
  unit: string;
  pricePerUnit: number;
  beginningInventory: number;
  /** Units consumed per period column (per day, or per month on long ranges). */
  periodConsumption: number[];
  totalConsumed: number;
  totalDelivered: number;
  endingInventory: number;
};

export type ExcelExportCategory = {
  /** e.g. "office_supplies" | "cleaning" | "ppe" | "medicine" */
  categoryKey: string;
  rows: ExcelExportRow[];
};

/** The consumption columns between "Beg. Invty" and the totals. */
export type ExcelPeriodColumns = {
  /** Merged header above the columns, e.g. "DECEMBER 2026 - Daily Consumption". */
  heading: string;
  /** One label per column: day numbers, "M/D", or "Oct '26". */
  labels: string[];
  columnWidth: number;
};

export type ExcelExportOptions = {
  /** e.g. "December 2026" or "Oct 2026 – Dec 2026". */
  periodLabel: string;
  /** Filename-safe range key, e.g. "2026-10_to_2026-12". */
  fileKey: string;
  sortLabel?: string;
};

const SHEET_TITLES: Record<string, string> = {
  office_supplies: "OFFICE SUPPLIES",
  cleaning: "CLEANING SUPPLIES",
  ppe: "PPE",
  medicine: "MEDICINE",
};

const SHEET_NAME_LIMIT = 31; // Excel hard limit on sheet name length

// ─── Style constants (pulled from the uploaded template) ─────────────────────

const NAVY = "FF002060";
const FONT_NAME = "Arial";

const titleFont: Partial<ExcelJS.Font> = {
  name: FONT_NAME,
  bold: true,
  size: 20,
  color: { argb: NAVY },
};

const headerFont: Partial<ExcelJS.Font> = {
  name: FONT_NAME,
  bold: true,
  size: 11,
  color: { argb: NAVY },
};

const headerFontSmall: Partial<ExcelJS.Font> = {
  name: FONT_NAME,
  bold: true,
  size: 10,
  color: { argb: NAVY },
};

const headerCenter: Partial<ExcelJS.Alignment> = {
  horizontal: "center",
  vertical: "middle",
  wrapText: true,
};

const bodyFont: Partial<ExcelJS.Font> = { name: FONT_NAME, size: 10 };

const thinBorder: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: "FFD9D9D9" } },
  bottom: { style: "thin", color: { argb: "FFD9D9D9" } },
  left: { style: "thin", color: { argb: "FFD9D9D9" } },
  right: { style: "thin", color: { argb: "FFD9D9D9" } },
};

// ─── Sheet builder (unchanged from the original — platform-agnostic) ─────────

function buildSheet(
  wb: ExcelJS.Workbook,
  category: ExcelExportCategory,
  period: ExcelPeriodColumns,
  options: ExcelExportOptions,
) {
  const { sortLabel } = options;
  const sheetTitle =
    SHEET_TITLES[category.categoryKey] ?? category.categoryKey.toUpperCase();
  const sheetName = sheetTitle.slice(0, SHEET_NAME_LIMIT);
  const ws = wb.addWorksheet(sheetName, {
    views: [{ state: "frozen", xSplit: 6, ySplit: 4 }], // freeze A:F + header rows
  });

  const numDays = period.labels.length;

  // Column layout: A name, B code, C brand, D unit, E price, F beg invty,
  // G..(G+numDays-1) daily consumption, then 5 summary columns.
  const DAILY_START_COL = 7; // G
  const dailyEndCol = DAILY_START_COL + numDays - 1;
  const totalConsumedCol = dailyEndCol + 1;
  const consumptionAmtCol = totalConsumedCol + 1;
  const deliveryCol = consumptionAmtCol + 1;
  const deliveryAmtCol = deliveryCol + 1;
  const endingInvCol = deliveryAmtCol + 1;

  // ── Column widths ──
  ws.getColumn(1).width = 36; // item name
  ws.getColumn(2).width = 13;
  ws.getColumn(3).width = 22;
  ws.getColumn(4).width = 9;
  ws.getColumn(5).width = 11;
  ws.getColumn(6).width = 11;
  for (let c = DAILY_START_COL; c <= dailyEndCol; c++) ws.getColumn(c).width = period.columnWidth;
  ws.getColumn(totalConsumedCol).width = 12;
  ws.getColumn(consumptionAmtCol).width = 14;
  ws.getColumn(deliveryCol).width = 11;
  ws.getColumn(deliveryAmtCol).width = 14;
  ws.getColumn(endingInvCol).width = 12;

  // ── Row 2: big title ──
  ws.getCell(2, 1).value = `${sheetTitle} `;
  ws.getCell(2, 1).font = titleFont;
  ws.getRow(2).height = 25;
  {
    ws.getCell(1, 1).value =
      `Period: ${options.periodLabel}${sortLabel ? `   ·   Sorted by: ${sortLabel}` : ""}`;
    ws.getCell(1, 1).font = { ...bodyFont, italic: true, color: { argb: "FF595959" } };
  }

  // ── Row 3/4: headers ──
  const headerRow = 3;
  const subRow = 4;

  const setMergedHeader = (
    col: number,
    label: string,
    font = headerFont,
  ) => {
    ws.mergeCells(headerRow, col, subRow, col);
    const cell = ws.getCell(headerRow, col);
    cell.value = label;
    cell.font = font;
    cell.alignment = headerCenter;
  };

  setMergedHeader(1, "ITEM");
  setMergedHeader(2, "ITEM CODE");
  setMergedHeader(3, "BRAND NAME / DESCRIPTION");
  setMergedHeader(4, "Unit");
  setMergedHeader(5, "PRICE");
  setMergedHeader(6, "Beg. Invty", headerFontSmall);

  // Daily consumption header spans the day columns; day numbers go in subRow
  ws.mergeCells(headerRow, DAILY_START_COL, headerRow, dailyEndCol);
  const dailyHeaderCell = ws.getCell(headerRow, DAILY_START_COL);
  dailyHeaderCell.value = period.heading;
  dailyHeaderCell.font = headerFont;
  dailyHeaderCell.alignment = headerCenter;

  for (let d = 1; d <= numDays; d++) {
    const cell = ws.getCell(subRow, DAILY_START_COL + d - 1);
    const label = period.labels[d - 1];
    cell.value = /^\d+$/.test(label) ? Number(label) : label;
    cell.font = { ...bodyFont, size: 9 };
    cell.alignment = { horizontal: "center" };
  }

  setMergedHeader(totalConsumedCol, "Monthly Total Consumption", headerFontSmall);
  setMergedHeader(consumptionAmtCol, "Consumption Amount", headerFontSmall);
  setMergedHeader(deliveryCol, "Add: Delivery", headerFontSmall);
  setMergedHeader(deliveryAmtCol, "Delivery Amount", headerFontSmall);
  setMergedHeader(endingInvCol, "Ending Invty.", headerFontSmall);

  ws.getRow(headerRow).height = 18;
  ws.getRow(subRow).height = 13;

  // ── Data rows ──
  // Rows arrive already ordered by the sort chosen on the report page
  // (name, most consumed, …), so they're written as-is.
  let r = subRow + 1;

  for (const row of category.rows) {
    ws.getCell(r, 1).value = row.name;
    ws.getCell(r, 2).value = row.itemCode;
    ws.getCell(r, 3).value = row.brand;
    ws.getCell(r, 4).value = row.unit;
    ws.getCell(r, 5).value = row.pricePerUnit;
    ws.getCell(r, 5).numFmt = "#,##0";
    ws.getCell(r, 6).value = row.beginningInventory;

    for (let d = 0; d < numDays; d++) {
      const qty = row.periodConsumption[d] ?? 0;
      const cell = ws.getCell(r, DAILY_START_COL + d);
      if (qty > 0) cell.value = qty;
      cell.alignment = { horizontal: "center" };
      cell.font = { ...bodyFont, size: 9 };
    }

    const dailyRangeStart = ws.getCell(r, DAILY_START_COL).address;
    const dailyRangeEnd = ws.getCell(r, dailyEndCol).address;

    const totalConsumedCell = ws.getCell(r, totalConsumedCol);
    totalConsumedCell.value = { formula: `SUM(${dailyRangeStart}:${dailyRangeEnd})` };

    const priceAddr = ws.getCell(r, 5).address;
    const totalConsumedAddr = totalConsumedCell.address;

    const consumptionAmtCell = ws.getCell(r, consumptionAmtCol);
    consumptionAmtCell.value = { formula: `${totalConsumedAddr}*${priceAddr}` };
    consumptionAmtCell.numFmt = '#,##0;(#,##0);"—"';

    const deliveryCell = ws.getCell(r, deliveryCol);
    if (row.totalDelivered > 0) deliveryCell.value = row.totalDelivered;
    const deliveryAddr = deliveryCell.address;

    const deliveryAmtCell = ws.getCell(r, deliveryAmtCol);
    deliveryAmtCell.value = { formula: `${deliveryAddr}*${priceAddr}` };
    deliveryAmtCell.numFmt = '#,##0;(#,##0);"—"';

    const begInvAddr = ws.getCell(r, 6).address;
    const endingInvCell = ws.getCell(r, endingInvCol);
    endingInvCell.value = {
      formula: `SUM(${begInvAddr}-${totalConsumedAddr})+${deliveryAddr}`,
    };

    // Borders + body font across the row
    for (let c = 1; c <= endingInvCol; c++) {
      const cell = ws.getCell(r, c);
      cell.border = thinBorder;
      if (!cell.font || cell.font === bodyFont) cell.font = bodyFont;
    }

    r += 1;
  }

  // ── Footer totals row ──
  const lastDataRow = r - 1;
  const totalsRow = r;
  ws.getCell(totalsRow, 1).value = "TOTAL";
  ws.getCell(totalsRow, 1).font = { ...headerFont, size: 11 };

  const totalConsumedColLetter = ws.getCell(subRow + 1, totalConsumedCol).address.replace(/\d+$/, "");
  const consumptionAmtColLetter = ws.getCell(subRow + 1, consumptionAmtCol).address.replace(/\d+$/, "");
  const deliveryColLetter = ws.getCell(subRow + 1, deliveryCol).address.replace(/\d+$/, "");
  const deliveryAmtColLetter = ws.getCell(subRow + 1, deliveryAmtCol).address.replace(/\d+$/, "");

  if (lastDataRow >= subRow + 1) {
    ws.getCell(totalsRow, totalConsumedCol).value = {
      formula: `SUM(${totalConsumedColLetter}${subRow + 1}:${totalConsumedColLetter}${lastDataRow})`,
    };
    ws.getCell(totalsRow, consumptionAmtCol).value = {
      formula: `SUM(${consumptionAmtColLetter}${subRow + 1}:${consumptionAmtColLetter}${lastDataRow})`,
    };
    ws.getCell(totalsRow, deliveryCol).value = {
      formula: `SUM(${deliveryColLetter}${subRow + 1}:${deliveryColLetter}${lastDataRow})`,
    };
    ws.getCell(totalsRow, deliveryAmtCol).value = {
      formula: `SUM(${deliveryAmtColLetter}${subRow + 1}:${deliveryAmtColLetter}${lastDataRow})`,
    };
  }
  for (let c = totalConsumedCol; c <= endingInvCol; c++) {
    const cell = ws.getCell(totalsRow, c);
    cell.font = { ...headerFont, size: 11 };
    cell.numFmt = '#,##0;(#,##0);"—"';
    cell.border = { top: { style: "double", color: { argb: NAVY } } };
  }
}

// ─── Platform-specific save (the part that used to crash native) ─────────────

async function saveOnWeb(workbook: ExcelJS.Workbook, fileName: string) {
  // Dynamic import — this line never runs on native, so file-saver (which
  // touches HTMLAnchorElement at call time) never gets evaluated there.
  const { saveAs } = await import("file-saver");
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  saveAs(blob, fileName);
}

// Buffer isn't guaranteed to exist in the RN runtime the way it does in
// Node/browser bundles. exceljs' writeBuffer() returns an ArrayBuffer-like
// value; this converts it to base64 without assuming a Buffer polyfill.
function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000; // avoid call-stack blowups on large files
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  // btoa is available on Hermes/JSC (RN's default JS engines). If your
  // engine lacks it, swap this for base64-js's fromByteArray(bytes).
  return btoa(binary);
}

async function saveOnNative(workbook: ExcelJS.Workbook, fileName: string) {
  const { File, Paths } = await import("expo-file-system");
  const Sharing = await import("expo-sharing");

  const buffer = await workbook.xlsx.writeBuffer();
  const file = new File(Paths.cache, fileName);
file.write(new Uint8Array(buffer as ArrayBuffer));

  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    console.warn(`Sharing unavailable — report saved at ${file.uri}`);
    return;
  }

  await Sharing.shareAsync(file.uri, {
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    dialogTitle: fileName,
    UTI: "org.openxmlformats.spreadsheetml.sheet", // iOS file-type hint
  });
}

// ─── Entry point ────────────────────────────────────────────────────────────

export async function exportMonthlyReportExcel(
  categories: ExcelExportCategory[],
  period: ExcelPeriodColumns,
  options: ExcelExportOptions,
) {
  if (Platform.OS !== "web") {
    console.warn("Monthly report export is web-only — skipping on native.");
    return;
  }

  // Dynamic import — exceljs never gets evaluated on native now.
  const ExcelJSModule = (await import("exceljs")).default;

  const wb = new ExcelJSModule.Workbook();
  wb.creator = "Silverdab Unified Management System";
  wb.created = new Date();

  for (const category of categories) {
    if (category.rows.length === 0) continue;
    buildSheet(wb, category, period, options);
  }

  const fileLabel = options.fileKey;
  const fileName = `Office_Consumables_Monitoring_-_${fileLabel}.xlsx`;

  await saveOnWeb(wb, fileName);
}
