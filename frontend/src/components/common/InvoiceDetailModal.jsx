import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileText,
  ShieldCheck,
  Save,
  X,
  XCircle,
} from 'lucide-react';
import { invoiceService } from '../../services/api';
import {
  computeDeterministicValidation,
  formatCurrency,
} from '../../utils/formatters';
import { StatusBadge } from './StatusBadge';
import { InvoiceSummaryCard } from './InvoiceSummaryCard';

export function InvoiceDetailModal({
  invoice,
  allInvoices,
  onClose,
  onApprove,
  onFlag,
  onOpenExtraction,
  onSummaryUpdated,
  onUpdateInvoice,
}) {
  const [dateDraft, setDateDraft] = useState(null);
  const [savingDates, setSavingDates] = useState(false);
  const [dateError, setDateError] = useState('');

  if (!invoice) return null;

  const validation = computeDeterministicValidation(invoice, allInvoices);
  const originalInvoiceDate = invoice.invoiceDate?.slice(0, 10) || '';
  const originalDueDate = invoice.dueDate?.slice(0, 10) || '';
  const draftMatchesInvoice =
    dateDraft?.invoiceId === invoice.id &&
    dateDraft.sourceInvoiceDate === originalInvoiceDate &&
    dateDraft.sourceDueDate === originalDueDate;
  const invoiceDate = draftMatchesInvoice ? dateDraft.invoiceDate : originalInvoiceDate;
  const dueDate = draftMatchesInvoice ? dateDraft.dueDate : originalDueDate;
  const datesChanged =
    invoiceDate !== originalInvoiceDate || dueDate !== originalDueDate;

  const handleSaveDates = async () => {
    setSavingDates(true);
    setDateError('');
    try {
      const saved = await onUpdateInvoice({
        ...invoice,
        invoiceDate,
        dueDate,
      });
      if (!saved) setDateError('Dates were not saved. Please try again.');
    } catch {
      setDateError('Dates were not saved. Please try again.');
    } finally {
      setSavingDates(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#131921]/60 p-4">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-[#232F3E] px-6 py-4 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-md bg-[#FF9900] text-[#131921]">
              <FileText className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h3 className="text-base font-bold text-white">
                  {invoice.vendorName || 'Unknown Vendor'}
                </h3>
                <StatusBadge status={invoice.status} />
              </div>
              <p className="mt-0.5 text-xs text-slate-300">
                Invoice <span className="font-mono font-semibold text-white">{invoice.invoiceNumber}</span> •{' '}
                {invoice.fileName}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-slate-300 transition hover:bg-white/10 hover:text-white"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {/* Metadata grid */}
          <div className="grid grid-cols-2 gap-3 rounded-md border border-slate-200 bg-slate-50 p-4 sm:grid-cols-4">
            <div>
              <p className="text-[11px] font-medium text-slate-500 uppercase">Invoice Date</p>
              <input
                type="date"
                aria-label="Invoice Date"
                value={invoiceDate}
                onChange={(event) => {
                  setDateError('');
                  setDateDraft({
                    invoiceId: invoice.id,
                    sourceInvoiceDate: originalInvoiceDate,
                    sourceDueDate: originalDueDate,
                    invoiceDate: event.target.value,
                    dueDate,
                  });
                }}
                className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs text-[#131921] focus:border-[#FF9900] focus:outline-none"
              />
              {!invoiceDate && <p className="mt-1 text-[10px] font-semibold text-rose-600">Missing</p>}
            </div>
            <div>
              <p className="text-[11px] font-medium text-slate-500 uppercase">Due Date</p>
              <input
                type="date"
                aria-label="Due Date"
                value={dueDate}
                onChange={(event) => {
                  setDateError('');
                  setDateDraft({
                    invoiceId: invoice.id,
                    sourceInvoiceDate: originalInvoiceDate,
                    sourceDueDate: originalDueDate,
                    invoiceDate,
                    dueDate: event.target.value,
                  });
                }}
                className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs text-[#131921] focus:border-[#FF9900] focus:outline-none"
              />
              {!dueDate && <p className="mt-1 text-[10px] font-semibold text-rose-600">Missing</p>}
            </div>
            <div>
              <p className="text-[11px] font-medium text-slate-500 uppercase">Vendor GSTIN</p>
              <p
                className={`mt-0.5 font-mono text-xs font-semibold ${
                  !invoice.gstin ? 'text-rose-600' : 'text-[#131921]'
                }`}
              >
                {invoice.gstin || 'MISSING'}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-slate-500 uppercase">Category</p>
              <p className="mt-0.5 text-sm font-semibold text-[#131921]">
                {invoice.category}
              </p>
            </div>
            {invoice.vendorAddress && (
              <div className="col-span-2 sm:col-span-4 border-t border-slate-200 pt-2">
                <p className="text-[11px] font-medium text-slate-500 uppercase">Vendor Address</p>
                <p className="mt-0.5 text-xs text-slate-700">{invoice.vendorAddress}</p>
              </div>
            )}
            <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 sm:col-span-4">
              <p role="status" className="text-[11px] text-rose-600">
                {dateError}
              </p>
              <button
                type="button"
                onClick={handleSaveDates}
                disabled={!datesChanged || savingDates}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#232F3E] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#131921] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                {savingDates ? 'Saving…' : 'Save Dates'}
              </button>
            </div>
          </div>

          {/* Line items */}
          {invoice.lineItems && invoice.lineItems.length > 0 && (
            <div>
              <h4 className="mb-2 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                Extracted Line Items
              </h4>
              <div className="overflow-hidden rounded-md border border-slate-200">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-500 uppercase">
                    <tr>
                      <th className="px-4 py-2">Description</th>
                      <th className="px-4 py-2 text-right">Qty</th>
                      <th className="px-4 py-2 text-right">Unit Price</th>
                      <th className="px-4 py-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {invoice.lineItems.map((item, idx) => (
                      <tr key={idx}>
                        <td className="px-4 py-2 text-xs font-medium text-[#131921]">
                          {item.description}
                        </td>
                        <td className="px-4 py-2 text-right text-xs tabular-nums text-slate-600">
                          {item.qty}
                        </td>
                        <td className="px-4 py-2 text-right text-xs tabular-nums text-slate-600">
                          {formatCurrency(item.unitPrice)}
                        </td>
                        <td className="px-4 py-2 text-right text-xs font-semibold tabular-nums text-[#131921]">
                          {formatCurrency(item.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Totals summary */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-md border border-slate-200 p-4">
              <h4 className="mb-3 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                Financial Summary
              </h4>
              <dl className="space-y-2 text-xs">
                <div className="flex justify-between">
                  <dt className="text-slate-500">Subtotal</dt>
                  <dd className="font-semibold tabular-nums text-[#131921]">
                    {formatCurrency(invoice.subtotal)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">GST ({invoice.gstRate}%)</dt>
                  <dd className="font-semibold tabular-nums text-[#131921]">
                    {formatCurrency(invoice.gstAmount)}
                  </dd>
                </div>
                {Number(invoice.discount) > 0 && (
                  <div className="flex justify-between">
                    <dt className="text-slate-500">Discount</dt>
                    <dd className="font-semibold tabular-nums text-emerald-700">
                      -{formatCurrency(invoice.discount)}
                    </dd>
                  </div>
                )}
                <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-bold">
                  <dt className="text-[#131921]">Stated Total</dt>
                  <dd className="tabular-nums text-[#131921]">
                    {formatCurrency(invoice.totalAmount)}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="rounded-md border border-slate-200 p-4">
              <h4 className="mb-3 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                Deterministic Rule Checks
              </h4>
              <ul className="space-y-2">
                {validation.checks.map((check) => (
                  <li key={check.id} className="flex items-start gap-2 text-xs">
                    {check.passed ? (
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    ) : (
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
                    )}
                    <div>
                      <p className="font-semibold text-[#131921]">{check.label}</p>
                      <p className="text-[11px] text-slate-500">{check.detail}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* 12-Point AI Invoice Summary Card */}
          <InvoiceSummaryCard invoice={invoice} onSummaryUpdated={onSummaryUpdated} />
        </div>

        {/* Footer with explicit Human Review Gate */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-6 py-3.5">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <ShieldCheck className="h-4 w-4 text-[#FF9900]" />
            <span>Human review required before payment queue approval.</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                const res = await invoiceService.downloadReport(
                  `/api/reports/invoice/${encodeURIComponent(invoice.id)}/pdf`
                );
                const url = URL.createObjectURL(res.data);
                const link = document.createElement('a');
                link.href = url;
                link.setAttribute('download', `receipt_${invoice.invoiceNumber || invoice.id}.pdf`);
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
                setTimeout(() => URL.revokeObjectURL(url), 5000);
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#131921] transition hover:bg-slate-100"
            >
              <Download className="h-3.5 w-3.5" />
              Receipt PDF
            </button>
            {onOpenExtraction && (
              <button
                type="button"
                onClick={() => {
                  onOpenExtraction(invoice);
                  onClose();
                }}
                className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#131921] transition hover:bg-slate-100"
              >
                Inspect JSON &amp; Edit
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onFlag(invoice.id);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
            >
              <XCircle className="h-3.5 w-3.5" />
              Hold / Flag
            </button>
            <button
              type="button"
              onClick={() => {
                onApprove(invoice.id);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#FF9900] px-4 py-2 text-xs font-bold text-[#131921] transition hover:bg-[#E68A00]"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Approve for Payment Queue
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
