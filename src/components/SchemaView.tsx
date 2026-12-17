import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import type { JavaProjectFile } from '../types/ledger.ts';

interface SchemaViewProps {
  files: JavaProjectFile[];
}

const TABLES = [
  {
    name: 'products',
    constraints: ['PK (id)', 'UNIQUE (sku)', 'CHECK (price_cents > 0)'],
    columns: [
      { col: 'id', type: 'UUID', note: 'Primary Key' },
      { col: 'sku', type: 'VARCHAR(64)', note: 'UNIQUE NOT NULL' },
      { col: 'name', type: 'VARCHAR(160)', note: 'NOT NULL' },
      { col: 'price_cents', type: 'BIGINT', note: 'CHECK > 0' },
    ],
  },
  {
    name: 'inventory',
    constraints: ['PK/FK (product_id -> products.id)', 'CHECK (available_qty >= 0)', 'PARTIAL INDEX (idx_inventory_low_stock)'],
    columns: [
      { col: 'product_id', type: 'UUID', note: 'PK, FK ON DELETE CASCADE' },
      { col: 'available_qty', type: 'INTEGER', note: 'CHECK >= 0' },
      { col: 'reserved_qty', type: 'INTEGER', note: 'CHECK >= 0' },
      { col: 'version', type: 'BIGINT', note: 'Optimistic Lock @Version' },
    ],
  },
  {
    name: 'orders',
    constraints: ['PK (id)', 'UNIQUE (idempotency_key)', 'INDEX (status, created_at DESC)'],
    columns: [
      { col: 'id', type: 'UUID', note: 'Primary Key' },
      { col: 'idempotency_key', type: 'VARCHAR(128)', note: 'UNIQUE NOT NULL' },
      { col: 'request_hash', type: 'VARCHAR(128)', note: 'Payload SHA-256' },
      { col: 'status', type: 'VARCHAR(24)', note: 'CHECK IN (PENDING, CONFIRMED, FAILED, CANCELLED)' },
    ],
  },
  {
    name: 'order_items',
    constraints: ['PK (id)', 'FK (order_id, product_id)', 'UNIQUE (order_id, product_id)', 'CHECK (line_total_cents = quantity * unit_price_cents)'],
    columns: [
      { col: 'id', type: 'UUID', note: 'Primary Key' },
      { col: 'order_id', type: 'UUID', note: 'FK -> orders(id)' },
      { col: 'product_id', type: 'UUID', note: 'FK -> products(id)' },
      { col: 'quantity', type: 'INTEGER', note: 'CHECK > 0' },
    ],
  },
  {
    name: 'payments',
    constraints: ['PK (id)', 'UNIQUE FK (order_id)', 'CHECK (amount_cents >= 0)'],
    columns: [
      { col: 'id', type: 'UUID', note: 'Primary Key' },
      { col: 'order_id', type: 'UUID', note: 'UNIQUE FK -> orders(id)' },
      { col: 'status', type: 'VARCHAR(24)', note: 'CHECK IN (AUTHORIZED, CAPTURED, FAILED, REFUNDED)' },
      { col: 'provider_ref', type: 'VARCHAR(128)', note: 'Gateway Reference' },
    ],
  },
];

export function SchemaView({ files }: SchemaViewProps) {
  const [copiedPath, setCopiedPath] = useState<string | null>(null);
  const migrations = files.filter((f) => f.path.includes('db/migration/'));

  async function handleCopy(path: string, content: string) {
    await navigator.clipboard.writeText(content);
    setCopiedPath(path);
    setTimeout(() => setCopiedPath(null), 1600);
  }

  return (
    <div className="space-y-6">
      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {TABLES.map((tbl) => (
          <div key={tbl.name} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold font-mono text-slate-900">{tbl.name}</h3>
              <span className="text-xs text-slate-500">{tbl.columns.length} key cols</span>
            </div>
            <div className="divide-y divide-slate-100 text-xs">
              {tbl.columns.map((c) => (
                <div key={c.col} className="py-1.5 flex items-center justify-between gap-2">
                  <span className="font-mono text-slate-800">{c.col}</span>
                  <span className="font-mono text-slate-500 truncate">{c.type}</span>
                </div>
              ))}
            </div>
            <div className="pt-2 border-t border-slate-200 space-y-1">
              {tbl.constraints.map((cn) => (
                <div key={cn} className="text-[11px] font-mono text-slate-600">
                  {cn}
                </div>
              ))}
            </div>
          </div>
        ))}
      </section>

      {migrations.map((mig) => (
        <section key={mig.path} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4">
            <span className="text-sm font-mono font-medium text-slate-900">{mig.path}</span>
            <button
              type="button"
              onClick={() => void handleCopy(mig.path, mig.content)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
            >
              {copiedPath === mig.path ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedPath === mig.path ? 'Copied' : 'Copy SQL'}
            </button>
          </div>
          <div className="bg-slate-950 text-slate-100 p-5 overflow-x-auto">
            <pre className="text-xs font-mono leading-relaxed">{mig.content}</pre>
          </div>
        </section>
      ))}
    </div>
  );
}
