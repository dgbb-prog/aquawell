import React, { useState } from "react";
import { ArrowDownToLine } from "lucide-react";
import { downloadCSV } from "../../utils/formatters";
import {
  buildInventoryReport, buildOrdersReport, buildSalesReport, buildSalesSummary, buildStockHistoryReport,
  reportFileName, type DateRange, type ReportKind,
} from "../../lib/reports";

const LABELS: Record<ReportKind, string> = {
  orders: "Orders report", sales: "Sales report", inventory: "Inventory report", "stock-history": "Stock history",
};

// Inline styles so the layout works even if the global stylesheet doesn't define the report-* classes.
// The panel's heading and notes are indented ~20px by their own classes, so the rows below match that inset.
const INSET = 20;
const fieldsStyle: React.CSSProperties = { display: "flex", flexWrap: "wrap", gap: 16, padding: `0 ${INSET}px`, margin: "4px 0 16px" };
const fieldStyle: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 6, fontSize: "0.8125rem", fontWeight: 600, color: "#334155" };
const inputStyle: React.CSSProperties = {
  font: "inherit", fontWeight: 400, padding: "9px 12px", minWidth: 170,
  border: "1px solid #d5dbe7", borderRadius: 10, background: "#fff", color: "#0f172a",
};
const actionsStyle: React.CSSProperties = { display: "flex", flexWrap: "wrap", gap: 10, padding: `0 ${INSET}px` };
const alertStyle: React.CSSProperties = { margin: `0 ${INSET}px 12px` };

/** A labelled date input. The label text sits in its own span so it stacks above the field. */
function DateField({ label, value, min, max, onChange }: {
  label: string; value?: string; min?: string; max?: string; onChange: (value: string | undefined) => void;
}) {
  return (
    <label className="report-field" style={fieldStyle}>
      <span>{label}</span>
      <input
        style={inputStyle}
        type="date"
        value={value || ""}
        min={min}
        max={max}
        onChange={e => onChange(e.target.value || undefined)}
      />
    </label>
  );
}

/** Download buttons for the orders / sales / inventory reports, with an optional date range. */
export function ReportExport({ kinds, data, title = "Reports", description }: {
  kinds: ReportKind[]; data: any; title?: string; description?: string;
}) {
  const [range, setRange] = useState<DateRange>({});
  const [notice, setNotice] = useState("");
  const needsRange = kinds.some(k => k !== "inventory");
  const invalid = Boolean(range.from && range.to && range.from > range.to);

  const rowsFor = (kind: ReportKind) => {
    const customers = data.customers || (data.profiles || []).filter((p: any) => p.role === "customer");
    switch (kind) {
      case "orders": return buildOrdersReport(data.orders || [], customers, data.riders || [], range);
      case "sales": return buildSalesReport(data.sales || [], range);
      case "inventory": return buildInventoryReport(data.inventory || []);
      case "stock-history": return buildStockHistoryReport(data.movements || [], range);
    }
  };

  const run = (kind: ReportKind) => {
    const rows = rowsFor(kind);
    if (!rows.length) { setNotice(`No ${LABELS[kind].toLowerCase()} data for this period.`); return; }
    setNotice("");
    downloadCSV(rows, reportFileName(kind, kind === "inventory" ? {} : range));
    if (kind === "sales") {
      const summary = buildSalesSummary(data.sales || [], range);
      if (summary.length) downloadCSV(summary, reportFileName("sales", range).replace("-report-", "-summary-"));
    }
  };

  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <h2>{title}</h2>
          <p>{description || "Download spreadsheet-ready (CSV) reports. Each file ends with a totals row."}</p>
        </div>
      </div>

      {needsRange && (
        <div className="report-fields" style={fieldsStyle}>
          <DateField label="From" value={range.from} max={range.to} onChange={from => setRange(r => ({ ...r, from }))} />
          <DateField label="To" value={range.to} min={range.from} onChange={to => setRange(r => ({ ...r, to }))} />
        </div>
      )}

      {invalid && <div className="alert error" role="alert" style={alertStyle}>The start date must be on or before the end date.</div>}

      <div className="report-actions" style={actionsStyle}>
        {kinds.map(k => (
          <button key={k} className="btn secondary" disabled={invalid} onClick={() => run(k)}>
            <ArrowDownToLine size={16} /> {LABELS[k]}
          </button>
        ))}
      </div>

      {notice && <p className="muted" role="status" style={{ marginTop: 10 }}>{notice}</p>}
      {needsRange && <p className="muted" style={{ marginTop: 10 }}>Leave the dates empty for all time. Inventory is always the current stock snapshot.</p>}
    </section>
  );
}
