import {
  AlertTriangle,
  CheckCircle2,
  CopyX,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  computeDeterministicValidation,
  formatCurrency,
} from '../../utils/formatters';
import { StatusBadge } from '../common/StatusBadge';

const LEVEL_STYLES = {
  valid: {
    label: 'Valid',
    classes: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  },
  warning: {
    label: 'Warning',
    classes: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  error: {
    label: 'Error',
    classes: 'border-rose-200 bg-rose-50 text-rose-800',
  },
};

export function FinancialValidation({
  invoices,
  onApprove,
  onFlag,
  onSelectInvoice,
}) {
  const enriched = invoices.map((inv) => ({
    invoice: inv,
    validation: computeDeterministicValidation(inv, invoices),
  }));

  const errorCount = enriched.filter((e) => e.validation.validationLevel === 'error').length;
  const warningCount = enriched.filter((e) => e.validation.validationLevel === 'warning').length;
  const duplicateCount = enriched.filter((e) => e.validation.isDuplicate).length;
  const pendingApprovalCount = invoices.filter((i) => i.status !== 'approved').length;

  return (
    <div className="space-y-5">
      {/* Deterministic Architecture Summary */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center gap-2">
            <XCircle className="h-4.5 w-4.5 text-rose-600" />
            <p className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
              Validation Errors
            </p>
          </div>
          <p className="mt-2 text-2xl font-bold text-[#131921] tabular-nums">{errorCount}</p>
          <p className="mt-1 text-xs text-slate-500">Arithmetic, GST, or duplicate errors</p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4.5 w-4.5 text-amber-600" />
            <p className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
              Validation Warnings
            </p>
          </div>
          <p className="mt-2 text-2xl font-bold text-[#131921] tabular-nums">{warningCount}</p>
          <p className="mt-1 text-xs text-slate-500">Missing optional metadata or subtotal diff</p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center gap-2">
            <CopyX className="h-4.5 w-4.5 text-[#FF9900]" />
            <p className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
              Duplicate Invoices
            </p>
          </div>
          <p className="mt-2 text-2xl font-bold text-[#131921] tabular-nums">{duplicateCount}</p>
          <p className="mt-1 text-xs text-slate-500">Matched by Vendor + Invoice Number</p>
        </div>

        <div className="rounded-lg border border-slate-200 border-l-4 border-l-[#FF9900] bg-white p-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4.5 w-4.5 text-[#232F3E]" />
            <p className="text-[11px] font-bold tracking-wider text-[#232F3E] uppercase">
              Human Review Queue
            </p>
          </div>
          <p className="mt-2 text-2xl font-bold text-[#131921] tabular-nums">
            {pendingApprovalCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">Manual sign-off required</p>
        </div>
      </div>

      {/* Validation Cards List */}
      <div className="space-y-4">
        {enriched.map(({ invoice, validation }) => {
          const levelMeta = LEVEL_STYLES[validation.validationLevel] || LEVEL_STYLES.valid;
          return (
            <div
              key={invoice.id}
              className={`rounded-lg border bg-white p-5 transition ${
                validation.validationLevel === 'error'
                  ? 'border-rose-200 border-l-4 border-l-rose-600'
                  : validation.validationLevel === 'warning'
                    ? 'border-amber-200 border-l-4 border-l-amber-500'
                    : 'border-slate-200'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectInvoice(invoice)}
                      className="text-left text-sm font-bold text-[#131921] hover:text-[#B45309] hover:underline"
                    >
                      {invoice.vendorName || invoice.fileName}
                    </button>
                    <span
                      className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase ${levelMeta.classes}`}
                    >
                      {levelMeta.label}
                    </span>
                    <StatusBadge status={invoice.status} />
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    Invoice{' '}
                    <span className="font-mono font-semibold text-[#131921]">
                      {invoice.invoiceNumber || 'Missing'}
                    </span>{' '}
                    • Stated Total:{' '}
                    <span className="font-bold text-[#131921] tabular-nums">
                      {formatCurrency(invoice.totalAmount)}
                    </span>{' '}
                    • Deterministic Expected:{' '}
                    <span className="font-bold text-[#232F3E] tabular-nums">
                      {formatCurrency(validation.expectedTotal)}
                    </span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onFlag(invoice.id)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Hold / Flag
                  </button>
                  <button
                    type="button"
                    onClick={() => onApprove(invoice.id)}
                    disabled={invoice.status === 'approved'}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#FF9900] px-3.5 py-1.5 text-xs font-bold text-[#131921] hover:bg-[#E68A00] disabled:cursor-not-allowed disabled:bg-emerald-600 disabled:text-white"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {invoice.status === 'approved' ? 'Approved' : 'Approve Payment'}
                  </button>
                </div>
              </div>

              {/* Individual Rule Checks */}
              <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                {validation.checks.map((check) => {
                  const sev = check.severity || (check.passed ? 'valid' : 'error');
                  return (
                    <div
                      key={check.id}
                      className={`flex items-start gap-2.5 rounded-md border p-3 text-xs ${
                        sev === 'valid'
                          ? 'border-emerald-200 bg-emerald-50/40'
                          : sev === 'warning'
                            ? 'border-amber-200 bg-amber-50/60'
                            : 'border-rose-200 bg-rose-50/60'
                      }`}
                    >
                      {sev === 'valid' ? (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                      ) : sev === 'warning' ? (
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                      ) : (
                        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                      )}
                      <div>
                        <div className="flex items-center gap-1.5">
                          <p className="font-semibold text-[#131921]">{check.label}</p>
                          <span className="text-[10px] font-bold uppercase opacity-75">
                            [{sev}]
                          </span>
                        </div>
                        <p className="mt-0.5 text-slate-600">{check.detail}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}

        {enriched.length === 0 && (
          <div className="rounded-lg border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
            No invoices in your ledger to validate yet.
          </div>
        )}
      </div>
    </div>
  );
}
