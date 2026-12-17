import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Plus,
  RefreshCw,
  Repeat,
  ShoppingCart,
  Trash2,
} from 'lucide-react';
import type {
  InventoryRecord,
  LockingMode,
  OrderItemRecord,
  OrderRecord,
  PaymentRecord,
  PlaceOrderResult,
  ProductRecord,
} from '../types/ledger.ts';

interface DeskViewProps {
  userEmail: string;
  products: ProductRecord[];
  inventory: InventoryRecord[];
  orders: OrderRecord[];
  payments: PaymentRecord[];
  loading: boolean;
  onSeedCatalog: () => Promise<void>;
  onRestock: (productId: string, delta: number) => Promise<void>;
  onPlaceOrder: (params: {
    customerEmail: string;
    idempotencyKey: string;
    lockingMode: LockingMode;
    simulatePaymentDecline: boolean;
    items: Array<{ productId: string; quantity: number }>;
  }) => Promise<PlaceOrderResult>;
  onFetchOrderItems: (orderId: string) => Promise<OrderItemRecord[]>;
  onClearOrders: () => Promise<void>;
}

export function formatCents(cents: number): string {
  return `$${(cents / 100).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function generateIdempotencyKey(): string {
  return `ord_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
}

export function DeskView({
  userEmail,
  products,
  inventory,
  orders,
  payments,
  loading,
  onSeedCatalog,
  onRestock,
  onPlaceOrder,
  onFetchOrderItems,
  onClearOrders,
}: DeskViewProps) {
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [quantity, setQuantity] = useState<number>(1);
  const [customerEmail, setCustomerEmail] = useState<string>(userEmail || 'buyer@ledgerlock.io');
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => generateIdempotencyKey());
  const [lastUsedKey, setLastUsedKey] = useState<string>('');
  const [lockingMode, setLockingMode] = useState<LockingMode>('PESSIMISTIC_FOR_UPDATE');
  const [simulateDecline, setSimulateDecline] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [seeding, setSeeding] = useState<boolean>(false);
  const [restockingId, setRestockingId] = useState<string | null>(null);
  const [lastOutcome, setLastOutcome] = useState<{
    kind: 'created' | 'replay' | 'error';
    message: string;
    detail?: PlaceOrderResult;
  } | null>(null);
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [orderItemsMap, setOrderItemsMap] = useState<Record<string, OrderItemRecord[]>>({});

  const inventoryByProduct = new Map(inventory.map((i) => [i.productId, i]));
  const paymentByOrder = new Map(payments.map((p) => [p.orderId, p]));

  const activeProductId =
    selectedProductId && products.some((p) => p.id === selectedProductId)
      ? selectedProductId
      : products[0]?.id ?? '';

  const totalAvailableUnits = inventory.reduce((sum, i) => sum + i.availableQty, 0);
  const confirmedOrders = orders.filter((o) => o.status === 'CONFIRMED');
  const capturedRevenueCents = confirmedOrders.reduce((sum, o) => sum + o.totalCents, 0);

  async function handleSeed() {
    setSeeding(true);
    try {
      await onSeedCatalog();
    } finally {
      setSeeding(false);
    }
  }

  async function handleRestock(productId: string) {
    setRestockingId(productId);
    try {
      await onRestock(productId, 5);
    } finally {
      setRestockingId(null);
    }
  }

  async function handleSubmitOrder(e: React.FormEvent) {
    e.preventDefault();
    if (!activeProductId) return;
    setSubmitting(true);
    setLastOutcome(null);
    try {
      const res = await onPlaceOrder({
        customerEmail,
        idempotencyKey,
        lockingMode,
        simulatePaymentDecline: simulateDecline,
        items: [{ productId: activeProductId, quantity }],
      });
      setLastUsedKey(res.idempotencyKey);
      setLastOutcome({
        kind: res.idempotentReplay ? 'replay' : 'created',
        message: res.idempotentReplay
          ? `200 OK — Idempotent replay returned existing order ${res.orderId} without deducting stock.`
          : `201 Created — Order ${res.orderId} confirmed and payment captured in ${res.durationMs}ms.`,
        detail: res,
      });
    } catch (err) {
      setLastUsedKey(idempotencyKey);
      setLastOutcome({
        kind: 'error',
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function toggleOrderItems(orderId: string) {
    if (expandedOrderId === orderId) {
      setExpandedOrderId(null);
      return;
    }
    setExpandedOrderId(orderId);
    if (!orderItemsMap[orderId]) {
      const items = await onFetchOrderItems(orderId);
      setOrderItemsMap((prev) => ({ ...prev, [orderId]: items }));
    }
  }

  if (!loading && products.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-2xl mx-auto mt-8 space-y-4">
        <h2 className="text-xl font-semibold text-slate-900">Initialize Catalog & Inventory Ledger</h2>
        <p className="text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
          Your transactional workspace is empty. Seed the 6 enterprise hardware SKUs (including a 1-unit GPU accelerator for race-condition testing) to begin placing ACID orders.
        </p>
        <button
          type="button"
          onClick={handleSeed}
          disabled={seeding}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          {seeding ? 'Seeding Catalog...' : 'Seed Enterprise Catalog (6 SKUs)'}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top 4-column metric strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500">Active SKUs</div>
          <div className="mt-1 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {products.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">1:1 inventory rows</div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500">Available Stock</div>
          <div className="mt-1 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {totalAvailableUnits}
          </div>
          <div className="mt-1 text-xs text-slate-500">Across all warehouses</div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500">Confirmed Orders</div>
          <div className="mt-1 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {confirmedOrders.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {orders.length - confirmedOrders.length} failed or rolled back
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500">Captured Revenue</div>
          <div className="mt-1 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {formatCents(capturedRevenueCents)}
          </div>
          <div className="mt-1 text-xs text-slate-500">Atomic payment ledger</div>
        </div>
      </div>

      {/* Main split: Inventory Grid + Place Order Form */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Catalog & Inventory Locks</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Every stock mutation increments the optimistic lock version and prevents negative inventory.
              </p>
            </div>
            <button
              type="button"
              onClick={handleSeed}
              disabled={seeding}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {seeding ? 'Resetting...' : 'Reset Demo Stock'}
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">SKU / Product</th>
                  <th className="py-2.5 px-3 text-right">Price</th>
                  <th className="py-2.5 px-3 text-right">Avail</th>
                  <th className="py-2.5 px-3 text-right">Rsrv</th>
                  <th className="py-2.5 px-3 text-right">Ver</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {products.map((product) => {
                  const inv = inventoryByProduct.get(product.id);
                  const available = inv?.availableQty ?? 0;
                  const threshold = inv?.reorderThreshold ?? 5;
                  const isLow = available <= threshold;
                  const isOut = available === 0;
                  const isSelected = activeProductId === product.id;

                  return (
                    <tr
                      key={product.id}
                      onClick={() => setSelectedProductId(product.id)}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{product.name}</div>
                        <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5">
                          <span className="font-mono text-slate-700">{product.sku}</span>
                          <span aria-hidden="true">·</span>
                          <span>{product.category}</span>
                          {isOut ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-medium text-red-700">Out of stock</span>
                            </>
                          ) : isLow ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-medium text-amber-700">Low stock</span>
                            </>
                          ) : null}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900">
                        {formatCents(product.priceCents)}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono tabular-nums font-semibold ${
                          isOut ? 'text-red-700' : isLow ? 'text-amber-700' : 'text-emerald-700'
                        }`}
                      >
                        {available}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600">
                        {inv?.reservedQty ?? 0}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-500">
                        v{inv?.version ?? 0}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleRestock(product.id);
                          }}
                          disabled={restockingId === product.id}
                          className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
                        >
                          {restockingId === product.id ? '...' : '+5 Restock'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Right: Place Order Flow */}
        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Place Transactional Order</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Atomic stock reservation, order creation, and payment capture.
              </p>
            </div>
            <ShoppingCart className="w-4 h-4 text-slate-400 shrink-0" />
          </div>

          <form onSubmit={handleSubmitOrder} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Target Product SKU
              </label>
              <select
                value={activeProductId}
                onChange={(e) => setSelectedProductId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {products.map((p) => {
                  const qty = inventoryByProduct.get(p.id)?.availableQty ?? 0;
                  return (
                    <option key={p.id} value={p.id}>
                      {p.sku} — {p.name} ({qty} avail · {formatCents(p.priceCents)})
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Quantity
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={quantity}
                  onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Customer Email
                </label>
                <input
                  type="email"
                  required
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-slate-700">Idempotency-Key</label>
                <div className="flex items-center gap-2">
                  {lastUsedKey && (
                    <button
                      type="button"
                      onClick={() => setIdempotencyKey(lastUsedKey)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
                    >
                      <Repeat className="w-3 h-3" />
                      Replay Last Key
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIdempotencyKey(generateIdempotencyKey())}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
                  >
                    <RefreshCw className="w-3 h-3" />
                    New Key
                  </button>
                </div>
              </div>
              <input
                type="text"
                required
                minLength={4}
                maxLength={128}
                value={idempotencyKey}
                onChange={(e) => setIdempotencyKey(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Locking Strategy
              </label>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setLockingMode('PESSIMISTIC_FOR_UPDATE')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    lockingMode === 'PESSIMISTIC_FOR_UPDATE'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  SELECT FOR UPDATE
                </button>
                <button
                  type="button"
                  onClick={() => setLockingMode('OPTIMISTIC')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    lockingMode === 'OPTIMISTIC'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Optimistic @Version
                </button>
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={simulateDecline}
                onChange={(e) => setSimulateDecline(e.target.checked)}
                className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              Simulate payment gateway decline (verifies atomic stock rollback)
            </label>

            <button
              type="submit"
              disabled={submitting || !activeProductId}
              className="w-full px-4 py-2.5 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {submitting ? 'Executing Transaction...' : 'Place Order'}
            </button>
          </form>

          {lastOutcome && (
            <div
              className={`p-3.5 rounded-lg border text-xs leading-relaxed ${
                lastOutcome.kind === 'created'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : lastOutcome.kind === 'replay'
                    ? 'bg-blue-50 border-blue-200 text-blue-900'
                    : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              <div className="flex items-start gap-2">
                {lastOutcome.kind === 'error' ? (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
                )}
                <div className="space-y-1">
                  <div className="font-medium">{lastOutcome.message}</div>
                  {lastOutcome.detail && (
                    <div className="font-mono text-[11px] opacity-85">
                      key={lastOutcome.detail.idempotencyKey} · total={formatCents(lastOutcome.detail.totalCents)} · mode={lastOutcome.detail.lockingMode}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Orders & Payments Ledger */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Orders & Payment Ledger</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Immutable transaction log recording confirmed orders, idempotency keys, and failed rollbacks.
            </p>
          </div>
          {orders.length > 0 && (
            <button
              type="button"
              onClick={() => void onClearOrders()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear Orders
            </button>
          )}
        </div>

        {orders.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No orders executed yet. Submit an order above or run the Concurrency Lab race test.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Order ID / Idempotency Key</th>
                  <th className="py-2.5 px-3">Customer</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Payment</th>
                  <th className="py-2.5 px-3">Lock Mode</th>
                  <th className="py-2.5 px-4 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {orders.slice(0, 25).map((order) => {
                  const pay = paymentByOrder.get(order.id);
                  const isExpanded = expandedOrderId === order.id;
                  const items = orderItemsMap[order.id] ?? [];

                  return (
                    <tr
                      key={order.id}
                      onClick={() => void toggleOrderItems(order.id)}
                      className="cursor-pointer hover:bg-slate-50 transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5 font-mono text-xs font-medium text-slate-900">
                          {isExpanded ? (
                            <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                          )}
                          <span>{order.id}</span>
                        </div>
                        <div className="text-xs font-mono text-slate-500 mt-0.5 pl-5">
                          key: {order.idempotencyKey}
                        </div>
                        {isExpanded && (
                          <div className="mt-2 ml-5 pl-3 border-l border-slate-200 space-y-1 text-xs text-slate-600">
                            {order.failureReason && (
                              <div className="text-red-700 font-medium">Reason: {order.failureReason}</div>
                            )}
                            {items.length === 0 ? (
                              <div className="text-slate-400">No line items committed (rolled back).</div>
                            ) : (
                              items.map((it) => (
                                <div key={it.id} className="font-mono">
                                  {it.sku} × {it.quantity} @ {formatCents(it.unitPriceCents)} ={' '}
                                  {formatCents(it.lineTotalCents)}
                                </div>
                              ))
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-700">{order.customerEmail}</td>
                      <td className="py-3 px-3">
                        <span
                          className={`text-xs font-semibold ${
                            order.status === 'CONFIRMED' ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {order.status}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-xs font-mono text-slate-600">
                        {pay ? `${pay.status} (${pay.providerRef})` : 'NONE'}
                      </td>
                      <td className="py-3 px-3 text-xs font-mono text-slate-600">
                        {order.lockingMode === 'PESSIMISTIC_FOR_UPDATE' ? 'FOR UPDATE' : 'OPTIMISTIC'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                        {formatCents(order.totalCents)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
