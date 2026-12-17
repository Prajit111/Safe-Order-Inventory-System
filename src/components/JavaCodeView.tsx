import { useState } from 'react';
import { Check, Copy, Download, FileCode2 } from 'lucide-react';
import type { JavaProjectFile } from '../types/ledger.ts';

interface JavaCodeViewProps {
  files: JavaProjectFile[];
  loading: boolean;
}

const ENDPOINTS = [
  { method: 'POST', path: '/api/orders', summary: 'Place order with Idempotency-Key header & atomic stock lock' },
  { method: 'GET', path: '/api/orders/{orderId}', summary: 'Fetch order status, line items, and payment reference' },
  { method: 'GET', path: '/api/inventory', summary: 'List products with available/reserved stock and version' },
  { method: 'POST', path: '/api/inventory/{productId}/restock', summary: 'Pessimistic-locked stock replenishment' },
  { method: 'GET', path: '/api/reports/low-stock', summary: 'Products at or below reorder threshold' },
  { method: 'GET', path: '/api/reports/order-totals', summary: 'Order counts and revenue aggregated by status' },
  { method: 'GET', path: '/api/reports/failed-orders', summary: 'Audit log of failed and rolled-back orders' },
];

export function JavaCodeView({ files, loading }: JavaCodeViewProps) {
  const [selectedPath, setSelectedPath] = useState<string>(
    'src/main/java/com/ledgerlock/service/OrderService.java',
  );
  const [copied, setCopied] = useState(false);

  const activeFile = files.find((f) => f.path === selectedPath) ?? files[0];

  async function handleCopy() {
    if (!activeFile) return;
    await navigator.clipboard.writeText(activeFile.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  return (
    <div className="space-y-6">
      {/* REST Contract */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Spring Boot REST Endpoints & Docker Stack</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Complete Java 21, Spring Boot 3.3, PostgreSQL 16, Flyway, JUnit 5, Testcontainers, and Docker Compose codebase.
            </p>
          </div>
          <a
            href="/api/java-project/download"
            download="ledgerlock-java-sql.zip"
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Download Java + SQL ZIP
          </a>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-4">Method</th>
                <th className="py-2.5 px-3">Endpoint</th>
                <th className="py-2.5 px-4">Behavior</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {ENDPOINTS.map((ep) => (
                <tr key={ep.path}>
                  <td className="py-2 px-4 font-mono text-xs font-semibold text-blue-700">{ep.method}</td>
                  <td className="py-2 px-3 font-mono text-xs text-slate-900">{ep.path}</td>
                  <td className="py-2 px-4 text-xs text-slate-600">{ep.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Source Explorer */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[540px]">
        <aside className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 bg-slate-50/70 p-3 space-y-1 overflow-y-auto max-h-[640px]">
          <div className="px-2 py-1.5 text-xs font-medium text-slate-500">
            Repository Files ({files.length})
          </div>
          {loading ? (
            <div className="px-2 py-4 text-xs text-slate-500">Loading repository files...</div>
          ) : (
            files.map((file) => {
              const isActive = activeFile?.path === file.path;
              return (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => setSelectedPath(file.path)}
                  className={`w-full text-left px-2.5 py-2 rounded-lg text-xs font-mono flex items-center gap-2 transition-colors ${
                    isActive
                      ? 'bg-blue-700 text-white font-medium'
                      : 'text-slate-700 hover:bg-slate-200/70'
                  }`}
                >
                  <FileCode2 className="w-3.5 h-3.5 shrink-0 opacity-75" />
                  <span className="truncate">{file.path}</span>
                </button>
              );
            })
          )}
        </aside>

        <div className="lg:col-span-8 flex flex-col bg-slate-950 text-slate-100">
          <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-4">
            <span className="text-xs font-mono text-slate-300 truncate">
              {activeFile?.path ?? 'Select a file'}
            </span>
            {activeFile && (
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            )}
          </div>
          <div className="p-5 overflow-auto max-h-[590px]">
            <pre className="text-xs font-mono leading-relaxed">{activeFile?.content ?? ''}</pre>
          </div>
        </div>
      </section>
    </div>
  );
}
