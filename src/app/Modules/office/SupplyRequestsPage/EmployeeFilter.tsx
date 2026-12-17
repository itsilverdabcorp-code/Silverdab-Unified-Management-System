import React, { useEffect, useMemo, useRef, useState } from "react";
import { SupplyRequest } from "../../../../../types";

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Stable key for grouping requests by requester. Falls back to the name
 *  for older rows that were saved without a requested_by_id. */
export function employeeKey(r: SupplyRequest): string {
  return r.requestedById || `name:${r.requestedByName ?? ""}`;
}

export type EmployeeOption = {
  key: string;
  name: string;
  requestCount: number;
};

export function buildEmployeeOptions(requests: SupplyRequest[]): EmployeeOption[] {
  const map = new Map<string, EmployeeOption>();
  requests.forEach((r) => {
    const key = employeeKey(r);
    const existing = map.get(key);
    if (existing) existing.requestCount += 1;
    else
      map.set(key, {
        key,
        name: r.requestedByName || "Unknown",
        requestCount: 1,
      });
  });
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
}

type ItemSummaryRow = {
  itemId: string;
  itemName: string;
  itemCode: string;
  category: string;
  requestCount: number;
  qtyRequested: number;
  qtyIssued: number;
  qtyPending: number;
  lastRequestedAt: string;
};

const OPEN_STATUSES = new Set(["pending", "awaiting_stock", "out_for_delivery"]);

/** Aggregates one employee's requests into per-item totals.
 *  - Requested: everything they asked for, any status.
 *  - Issued: approved qty (or requested qty if not partially approved) on
 *    requests that reached "resolved".
 *  - Open: same, on requests still pending / awaiting stock / out for delivery. */
function summarizeItems(requests: SupplyRequest[]): ItemSummaryRow[] {
  const map = new Map<string, ItemSummaryRow>();
  requests.forEach((r) => {
    r.items.forEach((i) => {
      const key = i.itemId || i.itemCode || i.itemName;
      let row = map.get(key);
      if (!row) {
        row = {
          itemId: i.itemId,
          itemName: i.itemName,
          itemCode: i.itemCode,
          category: i.category,
          requestCount: 0,
          qtyRequested: 0,
          qtyIssued: 0,
          qtyPending: 0,
          lastRequestedAt: "",
        };
        map.set(key, row);
      }
      const approvedOrAsked = i.quantityApproved ?? i.quantityRequested;
      row.requestCount += 1;
      row.qtyRequested += i.quantityRequested || 0;
      if (r.status === "resolved") row.qtyIssued += approvedOrAsked || 0;
      else if (OPEN_STATUSES.has(r.status)) row.qtyPending += approvedOrAsked || 0;
      if (
        r.createdAt &&
        (!row.lastRequestedAt ||
          new Date(r.createdAt).getTime() > new Date(row.lastRequestedAt).getTime())
      )
        row.lastRequestedAt = r.createdAt;
    });
  });
  return [...map.values()].sort((a, b) => b.qtyRequested - a.qtyRequested);
}

function formatShortDate(iso: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

// ─── Employee filter button + dropdown ────────────────────────────────────────

export function EmployeeFilterButton({
  options,
  selectedKey,
  onSelect,
  theme,
}: {
  options: EmployeeOption[];
  selectedKey: string | null;
  onSelect: (key: string | null) => void;
  theme: any;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const selected = options.find((o) => o.key === selectedKey) ?? null;
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? options.filter((o) => o.name.toLowerCase().includes(q)) : options;
  }, [options, query]);

  return (
    <div ref={wrapRef} className="relative flex-shrink-0">
      <div className="flex items-center">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          style={{
            backgroundColor: selected ? theme.primary : theme.inputBg,
            borderColor: selected ? theme.primary : theme.inputBorder,
            color: selected ? theme.primaryText : theme.text,
          }}
          className={`flex items-center gap-2 px-3 py-2.5 text-sm border focus:outline-none whitespace-nowrap ${
            selected ? "rounded-l-lg" : "rounded-lg"
          }`}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
            <circle cx="12" cy="7" r="4" />
          </svg>
          <span className="max-w-[180px] truncate">
            {selected ? selected.name : "Employee"}
          </span>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
        {selected && (
          <button
            type="button"
            title="Clear employee filter"
            onClick={() => onSelect(null)}
            style={{
              backgroundColor: theme.primary,
              borderColor: theme.primary,
              color: theme.primaryText,
            }}
            className="px-2.5 py-2.5 text-sm border border-l-0 rounded-r-lg focus:outline-none"
          >
            ✕
          </button>
        )}
      </div>

      {open && (
        <div
          style={{ backgroundColor: theme.surface, borderColor: theme.border }}
          className="absolute right-0 mt-1 w-72 rounded-lg border shadow-lg z-30"
        >
          <div className="p-2 border-b" style={{ borderColor: theme.border }}>
            <input
              autoFocus
              type="text"
              placeholder="Find employee…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              style={{
                backgroundColor: theme.inputBg,
                borderColor: theme.inputBorder,
                color: theme.inputText,
              }}
              className="w-full px-3 py-2 text-sm border rounded-md focus:outline-none"
            />
          </div>
          <div className="max-h-72 overflow-y-auto py-1">
            <button
              type="button"
              onClick={() => {
                onSelect(null);
                setOpen(false);
              }}
              style={{ color: selectedKey === null ? theme.primary : theme.text }}
              className="w-full text-left px-3 py-2 text-sm hover:opacity-80"
            >
              All employees
            </button>
            {visible.length === 0 ? (
              <p style={{ color: theme.subtext }} className="px-3 py-3 text-xs">
                No employees match.
              </p>
            ) : (
              visible.map((o) => {
                const active = o.key === selectedKey;
                return (
                  <button
                    key={o.key}
                    type="button"
                    onClick={() => {
                      onSelect(o.key);
                      setOpen(false);
                      setQuery("");
                    }}
                    style={{
                      color: active ? theme.primary : theme.text,
                      backgroundColor: active ? theme.surfaceRaised : "transparent",
                    }}
                    className="w-full flex items-center justify-between gap-2 text-left px-3 py-2 text-sm hover:opacity-80"
                  >
                    <span className="truncate">{o.name}</span>
                    <span style={{ color: theme.subtext }} className="text-xs flex-shrink-0">
                      {o.requestCount} {o.requestCount === 1 ? "request" : "requests"}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Employee summary panel ───────────────────────────────────────────────────

export function EmployeeSummaryPanel({
  employeeName,
  requests,
  search,
  theme,
}: {
  employeeName: string;
  /** All of this employee's requests (not status-filtered). */
  requests: SupplyRequest[];
  search: string;
  theme: any;
}) {
  const [expanded, setExpanded] = useState(true);
  const rows = useMemo(() => summarizeItems(requests), [requests]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) =>
      [r.itemName, r.itemCode, r.category].join(" ").toLowerCase().includes(q),
    );
  }, [rows, search]);

  const totals = useMemo(
    () => ({
      requests: requests.length,
      issuedRequests: requests.filter((r) => r.status === "resolved").length,
      qtyRequested: rows.reduce((s, r) => s + r.qtyRequested, 0),
      qtyIssued: rows.reduce((s, r) => s + r.qtyIssued, 0),
      distinctItems: rows.length,
    }),
    [requests, rows],
  );

  const stat = (label: string, value: number | string) => (
    <div
      style={{ backgroundColor: theme.surfaceRaised, borderColor: theme.border }}
      className="rounded-md border px-3 py-2 min-w-[110px]"
    >
      <p style={{ color: theme.subtext }} className="text-[11px] uppercase tracking-wide">
        {label}
      </p>
      <p style={{ color: theme.text }} className="text-base font-semibold">
        {value}
      </p>
    </div>
  );

  return (
    <div
      style={{ backgroundColor: theme.surface, borderColor: theme.border }}
      className="rounded-lg border mb-3"
    >
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center justify-between px-3 py-2 focus:outline-none"
      >
        <span style={{ color: theme.text }} className="text-sm font-semibold">
          Supplies summary · {employeeName}
        </span>
        <span style={{ color: theme.subtext }} className="text-xs">
          {expanded ? "Hide ▲" : "Show ▼"}
        </span>
      </button>

      {expanded && (
        <div className="px-3 pb-3">
          <div className="flex flex-wrap gap-2 mb-3">
            {stat("Requests", totals.requests)}
            {stat("Issued requests", totals.issuedRequests)}
            {stat("Distinct items", totals.distinctItems)}
            {stat("Qty requested", totals.qtyRequested)}
            {stat("Qty issued", totals.qtyIssued)}
          </div>

          <div
            style={{ borderColor: theme.border }}
            className="rounded-md border max-h-56 overflow-y-auto"
          >
            <table className="min-w-full text-sm" style={{ borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  {["Item", "Code", "Times requested", "Qty requested", "Qty issued", "Open qty", "Last requested"].map(
                    (h) => (
                      <th
                        key={h}
                        style={{
                          color: theme.subtext,
                          borderColor: theme.border,
                          backgroundColor: theme.surfaceRaised,
                          position: "sticky",
                          top: 0,
                        }}
                        className="px-3 py-1.5 text-left text-[11px] font-medium uppercase tracking-wide whitespace-nowrap border-b"
                      >
                        {h}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-3 py-6 text-center">
                      <p style={{ color: theme.subtext }} className="text-xs">
                        {search.trim()
                          ? `No supplies matching "${search.trim()}" for ${employeeName}.`
                          : "No supplies requested."}
                      </p>
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((r) => (
                    <tr
                      key={r.itemId || r.itemCode || r.itemName}
                      style={{ borderColor: theme.border }}
                      className="border-b last:border-b-0"
                    >
                      <td style={{ color: theme.text }} className="px-3 py-1.5">
                        {r.itemName}
                        {r.category && (
                          <span style={{ color: theme.subtext }} className="ml-1.5 text-xs">
                            · {r.category}
                          </span>
                        )}
                      </td>
                      <td style={{ color: theme.subtext }} className="px-3 py-1.5 whitespace-nowrap">
                        {r.itemCode || "—"}
                      </td>
                      <td style={{ color: theme.text }} className="px-3 py-1.5">{r.requestCount}</td>
                      <td style={{ color: theme.text }} className="px-3 py-1.5">{r.qtyRequested}</td>
                      <td style={{ color: theme.text }} className="px-3 py-1.5">{r.qtyIssued}</td>
                      <td style={{ color: theme.text }} className="px-3 py-1.5">{r.qtyPending}</td>
                      <td style={{ color: theme.subtext }} className="px-3 py-1.5 whitespace-nowrap">
                        {formatShortDate(r.lastRequestedAt)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
