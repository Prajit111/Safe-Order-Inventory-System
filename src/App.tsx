/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Activity,
  BarChart3,
  Code2,
  Database,
  LogIn,
  LogOut,
  Package,
} from 'lucide-react';
import { auth, logOut, signInWithGoogle } from './lib/firebase.ts';
import {
  clearTestOrders,
  ensureUserProfile,
  fetchOrderItems,
  fetchWorkspaceSnapshot,
  placeOrderTransactional,
  restockInventoryItem,
  seedDemoCatalog,
  setInventoryStockExact,
} from './lib/ledgerStore.ts';
import type {
  InventoryRecord,
  JavaProjectFile,
  LockingMode,
  OrderRecord,
  PaymentRecord,
  PlaceOrderResult,
  ProductRecord,
} from './types/ledger.ts';
import { DeskView } from './components/DeskView.tsx';
import { ConcurrencyView } from './components/ConcurrencyView.tsx';
import { ReportsView } from './components/ReportsView.tsx';
import { SchemaView } from './components/SchemaView.tsx';
import { JavaCodeView } from './components/JavaCodeView.tsx';

type TabId = 'desk' | 'concurrency' | 'reports' | 'schema' | 'java';

const NAV_ITEMS: Array<{ id: TabId; label: string }> = [
  { id: 'desk', label: 'Desk' },
  { id: 'concurrency', label: 'Concurrency' },
  { id: 'reports', label: 'Reports' },
  { id: 'schema', label: 'Schema' },
  { id: 'java', label: 'Java Code' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('desk');
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [inventory, setInventory] = useState<InventoryRecord[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const [javaFiles, setJavaFiles] = useState<JavaProjectFile[]>([]);
  const [javaLoading, setJavaLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function loadJavaSource() {
      try {
        const res = await fetch('/api/java-project/files');
        if (!res.ok) throw new Error('Failed to load Java source files');
        const json = (await res.json()) as { files: JavaProjectFile[] };
        if (!cancelled) setJavaFiles(json.files);
      } catch (err) {
        console.error(err);
      } finally {
        if (!cancelled) setJavaLoading(false);
      }
    }
    void loadJavaSource();
    return () => {
      cancelled = true;
    };
  }, []);

  const refreshWorkspace = useCallback(async (uid: string) => {
    setDataLoading(true);
    setDataError(null);
    try {
      const snap = await fetchWorkspaceSnapshot(uid);
      setProducts(snap.products);
      setInventory(snap.inventory);
      setOrders(snap.orders);
      setPayments(snap.payments);
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Unable to load workspace records.');
    } finally {
      setDataLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setProducts([]);
      setInventory([]);
      setOrders([]);
      setPayments([]);
      return;
    }
    void (async () => {
      await ensureUserProfile(user.uid, user.email ?? '', user.displayName ?? '');
      await refreshWorkspace(user.uid);
    })();
  }, [authReady, user, refreshWorkspace]);

  async function handleSignIn() {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in failed.');
    }
  }

  async function handleSignOut() {
    await logOut();
  }

  async function handleSeedCatalog() {
    if (!user) return;
    await seedDemoCatalog(user.uid);
    await refreshWorkspace(user.uid);
  }

  async function handleRestock(productId: string, delta: number) {
    if (!user) return;
    await restockInventoryItem(user.uid, productId, delta);
    await refreshWorkspace(user.uid);
  }

  async function handleSetStockExact(productId: string, qty: number) {
    if (!user) return;
    await setInventoryStockExact(user.uid, productId, qty);
    await refreshWorkspace(user.uid);
  }

  async function handlePlaceOrder(params: {
    customerEmail: string;
    idempotencyKey: string;
    lockingMode: LockingMode;
    simulatePaymentDecline: boolean;
    items: Array<{ productId: string; quantity: number }>;
  }): Promise<PlaceOrderResult> {
    if (!user) {
      throw new Error('Please sign in first to execute transactions.');
    }
    try {
      const res = await placeOrderTransactional(user.uid, params);
      await refreshWorkspace(user.uid);
      return res;
    } catch (err) {
      await refreshWorkspace(user.uid);
      throw err;
    }
  }

  async function handleClearOrders() {
    if (!user) return;
    await clearTestOrders(user.uid, orders, payments);
    await refreshWorkspace(user.uid);
  }

  const requiresAuthForTab =
    activeTab === 'desk' || activeTab === 'concurrency' || activeTab === 'reports';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Three-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-6 h-16 flex items-center justify-between gap-8">
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('desk');
          }}
          className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
        >
          LedgerLock
        </a>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                activeTab === item.id
                  ? 'text-slate-900 border-blue-700'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="flex items-center shrink-0">
          <a
            href="/api/java-project/download"
            download="ledgerlock-java-sql.zip"
            className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
          >
            Download Java + SQL
          </a>
        </div>
      </header>

      {/* Mobile Tab Strip */}
      <div className="md:hidden bg-white border-b border-slate-200 px-4 py-2 flex items-center gap-2 overflow-x-auto">
        {NAV_ITEMS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setActiveTab(item.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
              activeTab === item.id ? 'bg-blue-700 text-white' : 'text-slate-600 bg-slate-100'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Workspace Body with Fixed 250px Sidebar on Desktop */}
      <div className="flex-1 max-w-[1440px] w-full mx-auto flex flex-col lg:flex-row">
        <aside className="hidden lg:flex w-64 shrink-0 border-r border-slate-200 bg-white flex-col justify-between p-4">
          <div className="space-y-1">
            <div className="px-3 py-2 text-xs font-medium text-slate-400">Workbench Modules</div>
            <button
              type="button"
              onClick={() => setActiveTab('desk')}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm rounded-lg transition-colors whitespace-nowrap ${
                activeTab === 'desk'
                  ? 'bg-slate-100 text-slate-900 font-semibold'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <Package className="w-4 h-4 shrink-0" />
              Order & Inventory Desk
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('concurrency')}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm rounded-lg transition-colors whitespace-nowrap ${
                activeTab === 'concurrency'
                  ? 'bg-slate-100 text-slate-900 font-semibold'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <Activity className="w-4 h-4 shrink-0" />
              Concurrency Lab
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('reports')}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm rounded-lg transition-colors whitespace-nowrap ${
                activeTab === 'reports'
                  ? 'bg-slate-100 text-slate-900 font-semibold'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <BarChart3 className="w-4 h-4 shrink-0" />
              SQL Reporting
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('schema')}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm rounded-lg transition-colors whitespace-nowrap ${
                activeTab === 'schema'
                  ? 'bg-slate-100 text-slate-900 font-semibold'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <Database className="w-4 h-4 shrink-0" />
              PostgreSQL & Flyway
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('java')}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm rounded-lg transition-colors whitespace-nowrap ${
                activeTab === 'java'
                  ? 'bg-slate-100 text-slate-900 font-semibold'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <Code2 className="w-4 h-4 shrink-0" />
              Spring Boot & Docker
            </button>
          </div>

          <div className="pt-4 border-t border-slate-200 space-y-3">
            {!authReady ? (
              <div className="text-xs text-slate-500 px-2">Checking session...</div>
            ) : user ? (
              <div className="space-y-2.5 px-1">
                <div>
                  <div className="text-xs font-medium text-slate-900 truncate">
                    {user.displayName || 'Authenticated Engineer'}
                  </div>
                  <div className="text-xs text-slate-500 truncate">{user.email}</div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign Out
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void handleSignIn()}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5" />
                Sign In with Google
              </button>
            )}
          </div>
        </aside>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 space-y-6 min-w-0">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4">
            <div>
              <div className="text-xs font-medium text-slate-500">
                Transaction-Safe Order & Inventory System · Java + SQL
              </div>
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight mt-0.5 text-balance">
                {activeTab === 'desk' && '01. Order & Inventory Transaction Desk'}
                {activeTab === 'concurrency' && '02. Concurrency & Race-Condition Lab'}
                {activeTab === 'reports' && '03. Low Stock, Totals & Failed Order Reports'}
                {activeTab === 'schema' && '04. Relational Constraints, Indexes & Flyway'}
                {activeTab === 'java' && '05. Spring Boot, Testcontainers & Docker Repo'}
              </h1>
            </div>
            {!user && authReady && (
              <button
                type="button"
                onClick={() => void handleSignIn()}
                className="lg:hidden inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5" />
                Sign In with Google
              </button>
            )}
          </div>

          {authError && (
            <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              {authError}
            </div>
          )}

          {dataError && (
            <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 font-mono break-words">
              {dataError}
            </div>
          )}

          {requiresAuthForTab && authReady && !user ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-2xl space-y-4">
              <h2 className="text-lg font-semibold text-slate-900">
                Sign in to run live ACID transactions
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Authenticate with Google to create your isolated product catalog, execute multi-document atomic orders with idempotency keys, and run live concurrent stock contention tests. You can also browse the PostgreSQL schema and Java/Spring Boot repository tabs immediately without signing in.
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => void handleSignIn()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap"
                >
                  <LogIn className="w-4 h-4" />
                  Sign In with Google
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('java')}
                  className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
                >
                  Inspect Java + SQL Codebase
                </button>
              </div>
            </div>
          ) : (
            <>
              {activeTab === 'desk' && (
                <DeskView
                  userEmail={user?.email ?? ''}
                  products={products}
                  inventory={inventory}
                  orders={orders}
                  payments={payments}
                  loading={dataLoading}
                  onSeedCatalog={handleSeedCatalog}
                  onRestock={handleRestock}
                  onPlaceOrder={handlePlaceOrder}
                  onFetchOrderItems={(orderId) =>
                    user ? fetchOrderItems(user.uid, orderId) : Promise.resolve([])
                  }
                  onClearOrders={handleClearOrders}
                />
              )}
              {activeTab === 'concurrency' && (
                <ConcurrencyView
                  userEmail={user?.email ?? ''}
                  products={products}
                  inventory={inventory}
                  onSetStockExact={handleSetStockExact}
                  onPlaceOrder={handlePlaceOrder}
                />
              )}
              {activeTab === 'reports' && (
                <ReportsView products={products} inventory={inventory} orders={orders} />
              )}
            </>
          )}

          {activeTab === 'schema' && <SchemaView files={javaFiles} />}
          {activeTab === 'java' && <JavaCodeView files={javaFiles} loading={javaLoading} />}
        </main>
      </div>
    </div>
  );
}
