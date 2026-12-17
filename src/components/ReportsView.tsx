import type { InventoryRecord, OrderRecord, ProductRecord } from '../types/ledger.ts';
import { formatCents } from './DeskView.tsx';

interface ReportsViewProps {
  products: ProductRecord[];
  inventory: InventoryRecord[];
  orders: OrderRecord[];
}

const LOW_STOCK_SQL = `SELECT p.id, p.sku, p.name, i.available_qty, i.reserved_qty, i.reorder_threshold
FROM inventory i
JOIN products p ON p.id = i.product_id
WHERE p.active = TRUE
  AND i.available_qty <= i.reorder_threshold
ORDER BY i.available_qty ASC, p.sku ASC;`;

const ORDER_TOTALS_SQL = `SELECT status,
       COUNT(*) AS order_count,
       COALESCE(SUM(total_cents), 0) AS total_revenue_cents,
       COALESCE(ROUND(AVG(total_cents))::BIGINT, 0) AS avg_order_cents
FROM orders
GROUP BY status
ORDER BY status ASC;`;

const FAILED_ORDERS_SQL = `SELECT id, customer_email, idempotency_key, total_cents, failure_reason, created_at
FROM orders
WHERE status = 'FAILED'
ORDER BY created_at DESC
LIMIT 100;`;

export function ReportsView({ products, inventory, orders }: ReportsViewProps) {
  const productById = new Map(products.map((p) => [p.id, p]));

  const lowStockRows = inventory
    .filter((i) => i.availableQty <= i.reorderThreshold)
    .sort((a, b) => a.availableQty - b.availableQty || a.sku.localeCompare(b.sku))
    .map((i) => ({
      ...i,
      name: productById.get(i.productId)?.name ?? i.sku,
    }));

  const statusBuckets = ['CONFIRMED', 'FAILED', 'PENDING', 'CANCELLED'] as const;
  const orderTotalsRows = statusBuckets
    .map((status) => {
      const group = orders.filter((o) => o.status === status);
      const totalCents = group.reduce((s, o) => s + o.totalCents, 0);
      const avgCents = group.length > 0 ? Math.round(totalCents / group.length) : 0;
      return {
        status,
        orderCount: group.length,
        totalCents,
        avgCents,
      };
    })
    .filter((r) => r.orderCount > 0 || r.status === 'CONFIRMED' || r.status === 'FAILED');

  const failedOrders = orders.filter((o) => o.status === 'FAILED');

  return (
    <div className="space-y-6">
      {/* Report 1: Low Stock */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">01. Low Stock Alert Report</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Backed by partial index <code className="font-mono text-slate-700">idx_inventory_low_stock</code> in PostgreSQL.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500">GET /api/reports/low-stock</span>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
          <div className="lg:col-span-7 overflow-x-auto">
            {lowStockRows.length === 0 ? (
              <div className="p-6 text-sm text-slate-500">All SKUs are above reorder thresholds.</div>
            ) : (
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-4">SKU</th>
                    <th className="py-2.5 px-3">Product</th>
                    <th className="py-2.5 px-3 text-right">Avail</th>
                    <th className="py-2.5 px-4 text-right">Threshold</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {lowStockRows.map((row) => (
                    <tr key={row.id}>
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-900">{row.sku}</td>
                      <td className="py-2.5 px-3 text-slate-700">{row.name}</td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold ${
                          row.availableQty === 0 ? 'text-red-700' : 'text-amber-700'
                        }`}
                      >
                        {row.availableQty}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-500">
                        {row.reorderThreshold}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <div className="lg:col-span-5 bg-slate-950 text-slate-100 p-4 overflow-x-auto">
            <pre className="text-xs font-mono leading-relaxed">{LOW_STOCK_SQL}</pre>
          </div>
        </div>
      </section>

      {/* Report 2: Order Totals */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">02. Order Totals & Revenue Summary</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Aggregated order counts, captured totals, and average order value grouped by status.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500">GET /api/reports/order-totals</span>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
          <div className="lg:col-span-7 overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-3 text-right">Orders</th>
                  <th className="py-2.5 px-3 text-right">Total Value</th>
                  <th className="py-2.5 px-4 text-right">Average</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {orderTotalsRows.map((row) => (
                  <tr key={row.status}>
                    <td className="py-2.5 px-4 font-mono text-xs font-semibold text-slate-900">
                      {row.status}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">
                      {row.orderCount}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">
                      {formatCents(row.totalCents)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                      {formatCents(row.avgCents)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="lg:col-span-5 bg-slate-950 text-slate-100 p-4 overflow-x-auto">
            <pre className="text-xs font-mono leading-relaxed">{ORDER_TOTALS_SQL}</pre>
          </div>
        </div>
      </section>

      {/* Report 3: Failed Orders */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">03. Failed & Rolled-Back Orders Audit</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Persisted via <code className="font-mono text-slate-700">Propagation.REQUIRES_NEW</code> so stock rollbacks remain auditable.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500">GET /api/reports/failed-orders</span>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
          <div className="lg:col-span-7 overflow-x-auto">
            {failedOrders.length === 0 ? (
              <div className="p-6 text-sm text-slate-500">
                No failed orders recorded yet. Trigger a race condition or simulate a payment decline to observe failure auditing.
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-4">Idempotency Key</th>
                    <th className="py-2.5 px-3">Customer</th>
                    <th className="py-2.5 px-4">Failure Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {failedOrders.slice(0, 20).map((ord) => (
                    <tr key={ord.id}>
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-900">
                        {ord.idempotencyKey}
                      </td>
                      <td className="py-2.5 px-3 text-xs text-slate-600">{ord.customerEmail}</td>
                      <td className="py-2.5 px-4 text-xs text-red-700">{ord.failureReason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <div className="lg:col-span-5 bg-slate-950 text-slate-100 p-4 overflow-x-auto">
            <pre className="text-xs font-mono leading-relaxed">{FAILED_ORDERS_SQL}</pre>
          </div>
        </div>
      </section>
    </div>
  );
}
