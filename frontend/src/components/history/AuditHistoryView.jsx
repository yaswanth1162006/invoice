import { useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  History as HistoryIcon,
  ShieldAlert,
  UserCheck,
} from 'lucide-react';
import { invoiceService } from '../../services/api';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { StatusBadge } from '../common/StatusBadge';

export function AuditHistoryView({ invoices, onSelectInvoice }) {
  const [filterMode, setFilterMode] = useState('all');
  const [auditLogs, setAuditLogs] = useState([]);

  useEffect(() => {
    let mounted = true;
    invoiceService
      .getAuditLogs()
      .then((res) => {
        if (mounted) setAuditLogs(res.data?.logs || []);
      })
      .catch(() => {
        if (mounted) setAuditLogs([]);
      });
    return () => {
      mounted = false;
    };
  }, [invoices]);

  const filtered = invoices.filter((inv) => {
    if (filterMode === 'reviewed') return inv.humanReviewed;
    if (filterMode === 'unreviewed') return !inv.humanReviewed;
    if (filterMode === 'flagged') {
      return inv.status === 'discrepancy' || inv.status === 'duplicate' || inv.status === 'rejected';
    }
    return true;
  });

  const reviewedCount = invoices.filter((i) => i.humanReviewed).length;
  const unreviewedCount = invoices.filter((i) => !i.humanReviewed).length;

  return (
    <div className="space-y-5">
      {/* Header Summary */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-md bg-[#232F3E] text-white">
            <HistoryIcon className="h-4.5 w-4.5" />
          </div>
          <div>
            <h1 className="text-base font-bold text-[#131921]">
              Processing &amp; Audit History
            </h1>
            <p className="text-xs text-slate-500">
              Chronological record of OCR extractions, deterministic validations, and operator decisions
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'all', label: `All Events (${invoices.length})` },
            { id: 'reviewed', label: `Human Reviewed (${reviewedCount})` },
            { id: 'unreviewed', label: `Pending Review (${unreviewedCount})` },
            { id: 'flagged', label: 'Flagged / Hold' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterMode(tab.id)}
              className={`rounded-md border px-3 py-1.5 text-xs font-semibold transition ${
                filterMode === tab.id
                  ? 'border-[#232F3E] bg-[#232F3E] text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Invoice Audit List */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="divide-y divide-slate-100">
          {filtered.map((inv) => {
            const isFlagged =
              inv.status === 'discrepancy' || inv.status === 'duplicate' || inv.status === 'rejected';
            return (
              <div
                key={inv.id}
                className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 transition hover:bg-slate-50/80"
              >
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <div
                    className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md border ${
                      inv.status === 'approved'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        : isFlagged
                          ? 'border-rose-200 bg-rose-50 text-rose-700'
                          : 'border-amber-200 bg-amber-50 text-amber-700'
                    }`}
                  >
                    {inv.status === 'approved' ? (
                      <CheckCircle2 className="h-4 w-4" />
                    ) : isFlagged ? (
                      <ShieldAlert className="h-4 w-4" />
                    ) : (
                      <Clock className="h-4 w-4" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[#131921]">
                        {inv.vendorName || inv.fileName}
                      </span>
                      <span className="font-mono text-xs text-slate-500">
                        {inv.invoiceNumber || 'Missing Inv #'}
                      </span>
                      <StatusBadge status={inv.status} />
                    </div>

                    <p className="mt-1 text-xs text-slate-600">{inv.aiSummary}</p>

                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <FileText className="h-3 w-3" />
                        {inv.fileName}
                      </span>
                      <span>Invoice Date: {formatDate(inv.invoiceDate)}</span>
                      <span>
                        Confidence: {Math.round((inv.confidenceScore || 0.7) * 100)}%
                      </span>
                      {inv.humanReviewed ? (
                        <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                          <UserCheck className="h-3 w-3" />
                          Reviewed by {inv.reviewedBy} ({inv.reviewedAt || 'Confirmed'})
                        </span>
                      ) : (
                        <span className="font-medium text-amber-700">
                          Awaiting operator sign-off
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-3">
                  <div className="text-right">
                    <p className="text-xs font-bold tabular-nums text-[#131921]">
                      {formatCurrency(inv.totalAmount)}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      GST {formatCurrency(inv.gstAmount)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectInvoice(inv)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-[#FF9900] hover:text-[#131921]"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Inspect
                  </button>
                </div>
              </div>
            );
          })}

          {filtered.length === 0 && (
            <div className="px-5 py-10 text-center text-sm text-slate-500">
              No audit history entries match this filter.
            </div>
          )}
        </div>
      </div>

      {/* System Activity Log */}
      {auditLogs.length > 0 && (
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-3.5">
            <Activity className="h-4 w-4 text-[#FF9900]" />
            <h2 className="text-sm font-bold text-[#131921]">Database Event Log</h2>
          </div>
          <div className="divide-y divide-slate-100">
            {auditLogs.slice(0, 20).map((log) => (
              <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 text-xs">
                <div>
                  <span className="mr-2 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                    {log.action}
                  </span>
                  <span className="text-[#131921]">{log.detail}</span>
                </div>
                <span className="text-[11px] text-slate-400">
                  {log.actor} • {new Date(log.createdAt * 1000).toLocaleString('en-IN')}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
