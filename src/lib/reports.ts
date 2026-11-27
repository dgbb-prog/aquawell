// Report builders for the three project objectives: orders, sales and inventory.
// Pure functions: they turn dashboard data into flat, human-readable rows that downloadCSV can export.
import { orderRef } from "./documents";

export type ReportKind = "orders" | "sales" | "inventory" | "stock-history";
export interface DateRange { from?: string; to?: string } // yyyy-mm-dd, inclusive

const PH_OFFSET = "+08:00";
const day = (v: any) => (v ? new Date(v).toLocaleDateString("en-CA", { timeZone: "Asia/Manila" }) : "");
const stamp = (v: any) => (v ? new Date(v).toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" }) : "");
const num = (v: any) => Number(v || 0);
const peso = (v: any) => Math.round(num(v) * 100) / 100;

/** Keep rows whose date falls inside the (inclusive) Manila-time range. */
export function inRange<T>(rows: T[], range: DateRange, pick: (r: T) => any): T[] {
  const from = range.from ? new Date(`${range.from}T00:00:00${PH_OFFSET}`).getTime() : -Infinity;
  const to = range.to ? new Date(`${range.to}T23:59:59.999${PH_OFFSET}`).getTime() : Infinity;
  return rows.filter(r => {
    const t = new Date(pick(r) || 0).getTime();
    return Number.isFinite(t) && t >= from && t <= to;
  });
}

export function rangeLabel(range: DateRange) {
  if (range.from && range.to) return `${range.from}_to_${range.to}`;
  if (range.from) return `from_${range.from}`;
  if (range.to) return `until_${range.to}`;
  return "all-time";
}

export const reportFileName = (kind: ReportKind, range: DateRange) =>
  `aquawell-${kind}-report-${rangeLabel(range)}.csv`;

/** Appends a TOTAL row so the exported file can be read without a spreadsheet formula. */
function withTotals(rows: Record<string, any>[], blank: Record<string, any>, totals: Record<string, any>) {
  if (!rows.length) return rows;
  return [...rows, { ...blank, ...totals }];
}

export function buildOrdersReport(orders: any[], customers: any[], riders: any[], range: DateRange = {}) {
  const customerName = (id: any) => {
    const c = customers.find(x => (x.customer_id || x.id) === id);
    return c?.full_name || c?.name || "";
  };
  const riderName = (id: any) => riders.find(r => r.profile_id === id)?.full_name || "";
  const rows = inRange(orders, range, o => o.created_at)
    .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
    .map(o => ({
      "Order reference": orderRef(o),
      "Date ordered": stamp(o.created_at),
      "Date completed": stamp(o.completed_at),
      Customer: o.customer_name || o.walk_in_customer_name || customerName(o.customer_id) || "Walk-in customer",
      Fulfillment: o.type,
      Status: o.status,
      "Payment status": o.payment_status,
      Rider: riderName(o.rider_id),
      "Total (PHP)": peso(o.total),
    }));
  const total = rows.reduce((n, r) => n + r["Total (PHP)"], 0);
  return withTotals(rows, Object.fromEntries(Object.keys(rows[0] || {}).map(k => [k, ""])),
    { "Order reference": `TOTAL (${rows.length} orders)`, "Total (PHP)": peso(total) });
}

export function buildSalesReport(sales: any[], range: DateRange = {}) {
  const rows = inRange(sales, range, s => s.created_at || s.date)
    .sort((a, b) => new Date(a.created_at || a.date).getTime() - new Date(b.created_at || b.date).getTime())
    .map(s => ({
      "Transaction ID": s.transaction_id,
      "Order reference": s.order_id ? orderRef({ id: s.order_id }) : "",
      Date: s.date || day(s.created_at),
      Customer: s.customer_name || "",
      Items: s.item_name || "",
      Quantity: num(s.quantity),
      "Payment method": s.payment_method || "",
      "Total (PHP)": peso(s.total_amount),
    }));
  const qty = rows.reduce((n, r) => n + r.Quantity, 0);
  const total = rows.reduce((n, r) => n + r["Total (PHP)"], 0);
  return withTotals(rows, Object.fromEntries(Object.keys(rows[0] || {}).map(k => [k, ""])),
    { "Transaction ID": `TOTAL (${rows.length} sales)`, Quantity: qty, "Total (PHP)": peso(total) });
}

/** Sales rolled up per payment method – a quick summary alongside the ledger. */
export function buildSalesSummary(sales: any[], range: DateRange = {}) {
  const map = new Map<string, { Transactions: number; Quantity: number; Revenue: number }>();
  inRange(sales, range, s => s.created_at || s.date).forEach(s => {
    const key = s.payment_method || "Unspecified";
    const cur = map.get(key) || { Transactions: 0, Quantity: 0, Revenue: 0 };
    cur.Transactions += 1; cur.Quantity += num(s.quantity); cur.Revenue += num(s.total_amount);
    map.set(key, cur);
  });
  return [...map.entries()].map(([method, v]) => ({
    "Payment method": method, Transactions: v.Transactions, Quantity: v.Quantity, "Revenue (PHP)": peso(v.Revenue),
  }));
}

/** Current stock snapshot (not date-filtered: stock is a point-in-time figure). */
export function buildInventoryReport(inventory: any[]) {
  const rows = [...inventory]
    .sort((a, b) => String(a.category).localeCompare(String(b.category)) || String(a.name).localeCompare(String(b.name)))
    .map(i => {
      const stock = num(i.stock), min = num(i.min_stock);
      return {
        Item: i.name,
        Category: i.category,
        "Unit price (PHP)": peso(i.price),
        "In stock": stock,
        "Alert level": min,
        Status: stock === 0 ? "Out of stock" : stock <= min ? "Low stock" : "In stock",
        "Stock value (PHP)": peso(stock * num(i.price)),
        "Units to restock": stock <= min ? Math.max(0, min - stock + 1) : 0,
      };
    });
  const units = rows.reduce((n, r) => n + r["In stock"], 0);
  const value = rows.reduce((n, r) => n + r["Stock value (PHP)"], 0);
  return withTotals(rows, Object.fromEntries(Object.keys(rows[0] || {}).map(k => [k, ""])),
    { Item: `TOTAL (${rows.length} items)`, "In stock": units, "Stock value (PHP)": peso(value) });
}

export function buildStockHistoryReport(movements: any[], range: DateRange = {}) {
  return inRange(movements, range, m => m.created_at)
    .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
    .map(m => ({
      When: stamp(m.created_at),
      Item: m.item_name,
      Change: num(m.delta),
      "Stock before": num(m.stock_before),
      "Stock after": num(m.stock_after),
      Reason: m.reason || "",
      "Recorded by": m.actor_name || "System",
    }));
}
