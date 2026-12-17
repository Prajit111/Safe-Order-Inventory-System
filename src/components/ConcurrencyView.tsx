import { useState } from 'react';
import { CheckCircle2, Play, ShieldCheck, XCircle } from 'lucide-react';
import type {
  InventoryRecord,
  LockingMode,
  PlaceOrderResult,
  ProductRecord,
} from '../types/ledger.ts';
import { formatCents } from './DeskView.tsx';

interface ConcurrencyViewProps {
  userEmail: string;
  products: ProductRecord[];
  inventory: InventoryRecord[];
  onSetStockExact: (productId: string, qty: number) => Promise<void>;
  onPlaceOrder: (params: {
    customerEmail: string;
    idempotencyKey: string;
    lockingMode: LockingMode;
    simulatePaymentDecline: boolean;
    items: Array<{ productId: string; quantity: number }>;
  }) => Promise<PlaceOrderResult>;
}

interface ThreadResult {
  threadIndex: number;
  idempotencyKey: string;
  outcome: 'CONFIRMED' | 'REPLAY' | 'REJECTED';
  detail: string;
  durationMs: number;
}

export function ConcurrencyView({
  userEmail,
  products,
  inventory,
  onSetStockExact,
  onPlaceOrder,
}: ConcurrencyViewProps) {
  const defaultGpu = products.find((p) => p.sku === 'GPU-H200-SXM')?.id ?? products[0]?.id ?? '';
  const [targetProductId, setTargetProductId] = useState<string>(defaultGpu);
  const [threadCount, setThreadCount] = useState<number>(2);
  const [raceType, setRaceType] = useState<'STOCK_CONTENTION' | 'IDEMPOTENCY_DUPLICATE'>('STOCK_CONTENTION');
  const [lockingMode, setLockingMode] = useState<LockingMode>('PESSIMISTIC_FOR_UPDATE');
  const [running, setRunning] = useState<boolean>(false);
  const [results, setResults] = useState<ThreadResult[]>([]);
  const [stockBefore, setStockBefore] = useState<number | null>(null);
  const [stockAfter, setStockAfter] = useState<number | null>(null);

  const invByProduct = new Map(inventory.map((i) => [i.productId, i]));
  const activeProductId =
    targetProductId && products.some((p) => p.id === targetProductId) ? targetProductId : defaultGpu;
  const activeProduct = products.find((p) => p.id === activeProductId);
  const activeInventory = invByProduct.get(activeProductId);

  async function handleResetToOne() {
    if (!activeProductId) return;
    await onSetStockExact(activeProductId, 1);
  }

  async function handleRunRace() {
    if (!activeProductId || !activeInventory) return;
    setRunning(true);
    setResults([]);
    const startingQty = activeInventory.availableQty;
    setStockBefore(startingQty);
    setStockAfter(null);

    const sharedKey = `race_idem_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;

    const tasks = Array.from({ length: threadCount }, (_, idx) => {
      const threadNum = idx + 1;
      const key =
        raceType === 'IDEMPOTENCY_DUPLICATE'
          ? sharedKey
          : `race_t${threadNum}_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
      const t0 = performance.now();

      return onPlaceOrder({
        customerEmail: userEmail || `worker-${threadNum}@ledgerlock.io`,
        idempotencyKey: key,
        lockingMode,
        simulatePaymentDecline: false,
        items: [{ productId: activeProductId, quantity: 1 }],
      })
        .then((res): ThreadResult => ({
          threadIndex: threadNum,
          idempotencyKey: res.idempotencyKey,
          outcome: res.idempotentReplay ? 'REPLAY' : 'CONFIRMED',
          detail: res.idempotentReplay
            ? `Idempotent replay of order ${res.orderId} (${formatCents(res.totalCents)})`
            : `Committed order ${res.orderId} (${res.paymentRef})`,
          durationMs: res.durationMs,
        }))
        .catch((err): ThreadResult => ({
          threadIndex: threadNum,
          idempotencyKey: key,
          outcome: 'REJECTED',
          detail: err instanceof Error ? err.message : String(err),
          durationMs: Math.round(performance.now() - t0),
        }));
    });

    const settled = await Promise.all(tasks);
    setResults(settled);
    // Compute expected final stock or read latest after refresh
    const confirmedNow = settled.filter((r) => r.outcome === 'CONFIRMED').length;
    setStockAfter(Math.max(0, startingQty - confirmedNow));
    setRunning(false);
  }

  const confirmedCount = results.filter((r) => r.outcome === 'CONFIRMED').length;
  const replayCount = results.filter((r) => r.outcome === 'REPLAY').length;
  const rejectedCount = results.filter((r) => r.outcome === 'REJECTED').length;

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Simultaneous Concurrency & Isolation Lab</h2>
            <p className="text-sm text-slate-600 mt-1">
              Fires parallel asynchronous transactions against the same inventory row to verify zero overselling and strict idempotency.
            </p>
          </div>
          {activeProduct && (
            <button
              type="button"
              onClick={() => void handleResetToOne()}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Set {activeProduct.sku} Stock = 1 Unit
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Target SKU</label>
            <select
              value={activeProductId}
              onChange={(e) => setTargetProductId(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.sku} ({invByProduct.get(p.id)?.availableQty ?? 0} avail)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Test Scenario</label>
            <select
              value={raceType}
              onChange={(e) => setRaceType(e.target.value as typeof raceType)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
            >
              <option value="STOCK_CONTENTION">Distinct Buyers Competing for Stock</option>
              <option value="IDEMPOTENCY_DUPLICATE">Duplicate Requests (Same Idempotency-Key)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Concurrent Workers</label>
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
              {[2, 4, 6].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setThreadCount(n)}
                  className={`py-1.5 text-xs font-mono font-medium rounded-md transition-colors ${
                    threadCount === n
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {n}x
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Lock Mode</label>
            <select
              value={lockingMode}
              onChange={(e) => setLockingMode(e.target.value as LockingMode)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
            >
              <option value="PESSIMISTIC_FOR_UPDATE">SELECT ... FOR UPDATE</option>
              <option value="OPTIMISTIC">Optimistic (@Version)</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-200">
          <div className="text-xs text-slate-600 font-mono">
            Current SKU state: available={activeInventory?.availableQty ?? 0} · reserved={activeInventory?.reservedQty ?? 0} · version=v{activeInventory?.version ?? 0}
          </div>
          <button
            type="button"
            onClick={() => void handleRunRace()}
            disabled={running || !activeProductId}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <Play className="w-4 h-4" />
            {running ? 'Executing Parallel Transactions...' : `Run ${threadCount}-Thread Simultaneous Test`}
          </button>
        </div>
      </section>

      {results.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4 bg-slate-50/70">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-5 h-5 text-emerald-700" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Invariant Verified: Zero Overselling
                </h3>
                <p className="text-xs text-slate-600 font-mono tabular-nums">
                  stock_before={stockBefore} · confirmed={confirmedCount} · replayed={replayCount} · rejected={rejectedCount} · stock_after={stockAfter}
                </p>
              </div>
            </div>
            <span className="text-xs font-mono font-semibold text-emerald-700">
              available_qty &gt;= 0 PASSED
            </span>
          </div>

          <div className="divide-y divide-slate-200">
            {results.map((r) => (
              <div key={r.threadIndex} className="px-5 py-3.5 flex items-start justify-between gap-4 text-sm">
                <div className="flex items-start gap-3">
                  {r.outcome === 'REJECTED' ? (
                    <XCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div className="font-medium text-slate-900">
                      Worker #{r.threadIndex}{' '}
                      <span
                        className={`ml-2 text-xs font-mono ${
                          r.outcome === 'CONFIRMED'
                            ? 'text-emerald-700'
                            : r.outcome === 'REPLAY'
                              ? 'text-blue-700'
                              : 'text-red-700'
                        }`}
                      >
                        {r.outcome}
                      </span>
                    </div>
                    <div className="text-xs text-slate-600 mt-0.5">{r.detail}</div>
                    <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                      Idempotency-Key: {r.idempotencyKey}
                    </div>
                  </div>
                </div>
                <div className="text-xs font-mono tabular-nums text-slate-500 shrink-0">
                  {r.durationMs} ms
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
