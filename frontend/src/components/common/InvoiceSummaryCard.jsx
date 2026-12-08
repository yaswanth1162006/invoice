import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileCheck2,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { invoiceService } from '../../services/api';

export function InvoiceSummaryCard({ invoice, onSummaryUpdated }) {
  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const summary = invoice?.structuredSummary || null;

  const handleGenerate = async () => {
    if (!invoice?.id || generating) return;
    setGenerating(true);
    setErrorMsg('');
    try {
      const res = await invoiceService.generateInvoiceSummary(invoice.id);
      if (res.data?.invoice && onSummaryUpdated) {
        onSummaryUpdated(res.data.invoice);
      }
    } catch (error) {
      setErrorMsg(
        error.response?.data?.detail || 'Could not generate invoice summary. Please try again.'
      );
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="rounded-lg border border-slate-200 border-l-4 border-l-[#FF9900] bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <FileCheck2 className="h-4 w-4 text-[#232F3E]" />
          <div>
            <h4 className="text-xs font-bold tracking-wider text-[#131921] uppercase">
              AI Invoice Summary
            </h4>
            <p className="text-[11px] text-slate-500">
              {summary
                ? `Generated via ${summary.generatedBy} • ${summary.generatedAt}`
                : '12-point structured financial & validation brief'}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={generating}
          onClick={handleGenerate}
          className="inline-flex items-center gap-1.5 rounded-md bg-[#232F3E] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#131921] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {generating ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#FF9900]" />
              Generating Summary...
            </>
          ) : (
            <>
              <Sparkles className="h-3.5 w-3.5 text-[#FF9900]" />
              {summary ? 'Regenerate Summary' : 'Generate Summary'}
            </>
          )}
        </button>
      </div>

      {errorMsg && (
        <div className="mt-3 flex items-center gap-2 rounded border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {summary ? (
        <div className="mt-3 space-y-3 text-xs">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="rounded border border-slate-200 bg-slate-50/70 p-2.5">
              <p className="text-[10px] font-bold text-slate-500 uppercase">Vendor Overview</p>
              <p className="mt-0.5 font-medium text-[#131921]">{summary.vendorOverview}</p>
            </div>
            <div className="rounded border border-slate-200 bg-slate-50/70 p-2.5">
              <p className="text-[10px] font-bold text-slate-500 uppercase">Invoice Number</p>
              <p className="mt-0.5 font-mono font-semibold text-[#131921]">{summary.invoiceNumber}</p>
            </div>
            <div className="rounded border border-slate-200 bg-slate-50/70 p-2.5">
              <p className="text-[10px] font-bold text-slate-500 uppercase">Invoice &amp; Due Date</p>
              <p className="mt-0.5 font-medium text-[#131921]">{summary.datesOverview}</p>
            </div>
            <div className="rounded border border-slate-200 bg-slate-50/70 p-2.5">
              <p className="text-[10px] font-bold text-slate-500 uppercase">Expense Category</p>
              <p className="mt-0.5 font-semibold text-[#131921]">{summary.expenseCategory}</p>
            </div>
          </div>

          <div className="rounded border border-slate-200 bg-slate-50/70 p-2.5">
            <p className="text-[10px] font-bold text-slate-500 uppercase">Product or Service Overview</p>
            <p className="mt-0.5 text-[#131921]">{summary.productOverview}</p>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded border border-slate-200 bg-white p-2.5">
              <p className="text-[10px] font-bold text-slate-500 uppercase">Subtotal</p>
              <p className="mt-0.5 font-bold tabular-nums text-[#131921]">{summary.subtotal}</p>
            </div>
            <div className="rounded border border-slate-200 bg-white p-2.5">
              <p className="text-[10px] font-bold text-slate-500 uppercase">GST</p>
              <p className="mt-0.5 font-bold tabular-nums text-[#131921]">{summary.gst}</p>
            </div>
            <div className="rounded border border-slate-200 bg-amber-50/50 p-2.5">
              <p className="text-[10px] font-bold text-[#9A4D00] uppercase">Total Payable</p>
              <p className="mt-0.5 font-bold tabular-nums text-[#131921]">{summary.totalPayable}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="rounded border border-slate-200 bg-white p-2.5">
              <p className="text-[10px] font-bold text-slate-500 uppercase">
                Financial Validation Observations
              </p>
              <p className="mt-0.5 text-slate-700">{summary.validationObservations}</p>
            </div>
            <div className="rounded border border-slate-200 bg-white p-2.5">
              <p className="text-[10px] font-bold text-slate-500 uppercase">Missing Information</p>
              <p className="mt-0.5 text-slate-700">{summary.missingInformation}</p>
            </div>
            <div className="rounded border border-slate-200 bg-white p-2.5">
              <p className="text-[10px] font-bold text-slate-500 uppercase">Potential Discrepancies</p>
              <p className="mt-0.5 text-slate-700">{summary.potentialDiscrepancies}</p>
            </div>
            <div className="rounded border border-emerald-200 bg-emerald-50/50 p-2.5">
              <p className="flex items-center gap-1 text-[10px] font-bold text-emerald-800 uppercase">
                <CheckCircle2 className="h-3 w-3" />
                Recommended Next Action
              </p>
              <p className="mt-0.5 font-medium text-emerald-950">{summary.recommendedAction}</p>
            </div>
          </div>
        </div>
      ) : (
        <p className="mt-3 text-xs leading-relaxed text-slate-600">
          {invoice?.aiSummary ||
            'Click "Generate Summary" to produce a complete 12-point financial, tax, and validation brief from database records.'}
        </p>
      )}
    </div>
  );
}
