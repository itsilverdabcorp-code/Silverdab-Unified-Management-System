// app/Modules/office/Modal/printTheme.ts
//
// Shared colours, CSS and helpers for the office printouts (Office Inventory
// and Monthly Report), so both print previews look like one family.
//
// INK-SAVING: nothing is printed as a solid block of colour. Colour is used
// only for text and thin lines (header rules, section titles, outlined
// badges); every background stays white, with no zebra striping or filled
// total rows.

export const PRINT_COLORS = {
  navy: "#0f2744",
  accentBlue: "#2563eb",
  border: "#d1d5db",
  rowLine: "#e5e7eb",
  text: "#0f172a",
  textMid: "#475569",
  red: "#dc2626",
  green: "#16a34a",
  amber: "#b45309",
  white: "#ffffff",
};

export const PRINT_CATEGORY_COLORS: Record<string, string> = {
  office_supplies: "#1e3f6e",
  cleaning: "#5b21b6",
  ppe: "#7f1d1d",
  medicine: "#b45309",
  pantry: "#065f46",
};

export const PRINT_CATEGORY_ORDER = ["office_supplies", "cleaning", "ppe", "medicine", "pantry"];

export const PRINT_SECTION_LABELS: Record<string, string> = {
  office_supplies: "Office Supplies",
  cleaning: "Cleaning Supplies",
  ppe: "PPE Supplies",
  medicine: "Medicine Supplies",
  pantry: "Pantry Supplies",
};

export function printCategoryColor(category: string): string {
  return PRINT_CATEGORY_COLORS[category] ?? PRINT_COLORS.navy;
}

export function printSectionLabel(category: string): string {
  return PRINT_SECTION_LABELS[category] ?? category.replace(/_/g, " ");
}

/** Groups rows by category in the standard order, keeping each group's rows
 *  in the order they came in (so the page's sort carries into each section). */
export function groupByCategory<T extends { category: string }>(rows: T[]): [string, T[]][] {
  const groups = new Map<string, T[]>();
  rows.forEach((r) => {
    const list = groups.get(r.category);
    if (list) list.push(r);
    else groups.set(r.category, [r]);
  });
  const ordered = [
    ...PRINT_CATEGORY_ORDER.filter((c) => groups.has(c)),
    ...[...groups.keys()].filter((c) => !PRINT_CATEGORY_ORDER.includes(c)),
  ];
  return ordered.map((c) => [c, groups.get(c)!]);
}

/** Outlined pill: coloured text and border, no fill. */
export function printBadge(label: string, color: string): string {
  return `<span class="badge" style="color:${color};border-color:${color}">${label}</span>`;
}

/** Base CSS shared by both printouts, including category sections
 *  (`<table class="section" style="--cat:#hex">`). */
export function printBaseCss(orientation: "portrait" | "landscape"): string {
  const C = PRINT_COLORS;
  const [w, h] = orientation === "portrait" ? ["210mm", "297mm"] : ["297mm", "210mm"];
  return `
  @page { size: A4 ${orientation}; margin: 12mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { margin: 0; font-family: "Segoe UI", Arial, sans-serif; color: ${C.text}; font-size: 11px;
         background: #fff; }
  .page { background: #fff; }

  /* Header: navy text over a single navy rule, no filled band. */
  .header { display: flex; justify-content: space-between; align-items: flex-end;
            border-bottom: 2px solid ${C.navy}; padding-bottom: 8px; margin-bottom: 14px; }
  h1 { font-size: 18px; margin: 0; color: ${C.navy}; letter-spacing: .02em; }
  .sub { color: ${C.accentBlue}; font-size: 11px; margin-top: 3px; font-weight: 600; }
  .meta { text-align: right; color: ${C.textMid}; font-size: 10px; line-height: 1.5; }
  .meta b { color: ${C.text}; }

  table { width: 100%; border-collapse: collapse; }
  thead { display: table-header-group; }
  tfoot { display: table-row-group; }
  tr { page-break-inside: avoid; break-inside: avoid; }

  /* Column headers: coloured text + coloured underline, white background. */
  :root { --cat: ${C.navy}; }
  th { background: #fff; color: var(--cat); text-align: left; font-size: 9.5px;
       text-transform: uppercase; letter-spacing: .03em; padding: 6px 8px;
       border-bottom: 1.5px solid var(--cat); }
  th.n { text-align: right; }
  td { padding: 5px 8px; border-bottom: 1px solid ${C.rowLine}; vertical-align: middle; }
  td.num { width: 32px; text-align: center; color: ${C.textMid}; }
  td.code { white-space: nowrap; color: ${C.textMid}; }
  td.n { text-align: right; white-space: nowrap; }
  td.strong { font-weight: 700; }
  td.muted { color: ${C.textMid}; }
  .red { color: ${C.red}; }
  .green { color: ${C.green}; }
  .amber { color: ${C.amber}; }

  /* Outlined pills. */
  .badge { display: inline-block; padding: 1px 7px; border-radius: 999px; border: 1px solid;
           background: transparent; font-size: 9.5px; font-weight: 600; white-space: nowrap; }

  /* Totals: bold text over a rule, no fill. */
  tfoot td { font-weight: 700; border-top: 1.5px solid ${C.text}; border-bottom: none; }

  /* Category sections: title in the category colour with a thin accent
     line on the left and below — no filled bars. */
  table.section { margin-bottom: 16px; }
  .section th { border-bottom-color: var(--cat); color: var(--cat); }
  .section th.section-title { font-size: 12.5px; letter-spacing: .05em; padding: 4px 8px 5px;
                              border-left: 4px solid var(--cat); border-bottom: 2px solid var(--cat); }
  .section-count { float: right; font-weight: 600; font-size: 10px; color: ${C.textMid};
                   text-transform: none; letter-spacing: 0; }
  .section tr.spacer th { border: none; padding: 2px; }

  /* Grand total: double rule, navy text. */
  table.grand td { border-top: 3px double ${C.navy}; border-bottom: none; color: ${C.navy};
                   font-weight: 700; padding: 7px 8px; }
  table.grand td.n { text-align: right; }
  table.grand td.red { color: ${C.red}; }
  table.grand td.green { color: ${C.green}; }
  table.grand { page-break-inside: avoid; }

  .empty { text-align: center; color: ${C.textMid}; padding: 24px; }

  @media screen {
    html { background: #e5e7eb; }
    body { padding: 24px 0; background: #e5e7eb; }
    .page { width: ${w}; min-height: ${h}; margin: 0 auto; padding: 12mm;
            box-shadow: 0 2px 12px rgba(0,0,0,.15); }
  }`;
}
