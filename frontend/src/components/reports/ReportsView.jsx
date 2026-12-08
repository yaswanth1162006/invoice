import { useEffect, useState } from 'react';
import {
  Calendar,
  Download,
  FileDown,
  FileSpreadsheet,
  FileText,
  Filter,
  Loader2,
} from 'lucide-react';
import { invoiceService } from '../../services/api';
import { EXPENSE_CATEGORIES } from '../../utils/constants';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { StatusBadge } from '../common/StatusBadge';

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function ReportsView({ invoices }) {
  const [statusFilter, setStatusFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [monthFilter, setMonthFilter] = useState('all');
  const [generatedDate] = useState(() => new Date().toLocaleDateString('en-IN'));
  const [dateStamp] = useState(() => new Date().toISOString().slice(0, 10));
  const [monthlyAnalytics, setMonthlyAnalytics] = useState(null);
  const [downloadingKey, setDownloadingKey] = useState('');
  const [downloadError, setDownloadError] = useState('');

  useEffect(() => {
    let mounted = true;
    invoiceService
      .getAnalyticsSummary()
      .then((res) => {
        if (mounted) setMonthlyAnalytics(res.data);
      })
      .catch(() => {
        if (mounted) setMonthlyAnalytics(null);
      });
    return () => {
      mounted = false;
    };
  }, [invoices]);

  const availableMonths = Array.from(
    new Set(
      invoices
        .map((inv) => String(inv.invoiceDate || '').slice(0, 7))
        .filter((m) => /^\d{4}-\d{2}$/.test(m))
    )
  )
    .sort()
    .reverse();

  const filtered = invoices.filter((inv) => {
    const matchStatus = statusFilter === 'all' || inv.status === statusFilter;
    const matchCat = categoryFilter === 'all' || inv.category === categoryFilter;
    const matchMonth =
      monthFilter === 'all' || String(inv.invoiceDate || '').startsWith(monthFilter);
    return matchStatus && matchCat && matchMonth;
  });

  const sumSubtotal = filtered.reduce((s, i) => s + Number(i.subtotal || 0), 0);
  const sumGst = filtered.reduce((s, i) => s + Number(i.gstAmount || 0), 0);
  const sumTotal = filtered.reduce((s, i) => s + Number(i.totalAmount || 0), 0);

  const handleDownload = async (key, path, filename, params = {}) => {
    setDownloadingKey(key);
    setDownloadError('');
    try {
      const res = await invoiceService.downloadReport(path, params);
      triggerBlobDownload(res.data, filename);
    } catch {
      setDownloadError('Could not generate report download. Please verify backend connection.');
    } finally {
      setDownloadingKey('');
    }
  };

  const filterParams = {
    status: statusFilter,
    category: categoryFilter,
    month: monthFilter,
  };

  return (
    <div className="space-y-5">
      {/* Controls & Download Bar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-600">
            <Filter className="h-4 w-4 text-slate-400" />
            Filters:
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-[#131921] focus:border-[#FF9900] focus:outline-none"
          >
            <option value="all">All Statuses</option>
            <option value="approved">Approved</option>
            <option value="pending_review">Pending Review</option>
            <option value="discrepancy">Discrepancy</option>
            <option value="duplicate">Duplicate</option>
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-[#131921] focus:border-[#FF9900] focus:outline-none"
          >
            <option value="all">All Categories</option>
            {EXPENSE_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <select
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-[#131921] focus:border-[#FF9900] focus:outline-none"
          >
            <option value="all">All Months</option>
            {availableMonths.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={downloadingKey !== ''}
            onClick={() =>
              handleDownload(
                'excel',
                '/api/reports/excel',
                `invoicepilot_expenses_${dateStamp}.xlsx`,
                filterParams
              )
            }
            className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-60"
          >
            {downloadingKey === 'excel' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FileSpreadsheet className="h-4 w-4" />
            )}
            Excel Report (.xlsx)
          </button>

          <button
            type="button"
            disabled={downloadingKey !== ''}
            onClick={() =>
              handleDownload(
                'monthly',
                '/api/reports/monthly/pdf',
                `invoicepilot_monthly_summary_${dateStamp.slice(0, 7)}.pdf`
              )
            }
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#131921] transition hover:border-[#FF9900] disabled:opacity-60"
          >
            {downloadingKey === 'monthly' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Calendar className="h-4 w-4 text-[#232F3E]" />
            )}
            Monthly Summary PDF
          </button>

          <button
            type="button"
            disabled={downloadingKey !== ''}
            onClick={() =>
              handleDownload(
                'combined',
                '/api/reports/summary/pdf',
                `invoicepilot_expense_report_${dateStamp}.pdf`,
                filterParams
              )
            }
            className="inline-flex items-center gap-1.5 rounded-md bg-[#FF9900] px-3.5 py-2 text-xs font-bold text-[#131921] transition hover:bg-[#E68A00] disabled:opacity-60"
          >
            {downloadingKey === 'combined' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FileText className="h-4 w-4" />
            )}
            Combined Expense PDF
          </button>
        </div>
      </div>

      {downloadError && (
        <div className="rounded-md border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
          {downloadError}
        </div>
      )}

      {/* Monthly Financial Summary Table */}
      {monthlyAnalytics?.monthlySeries && (
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-bold text-[#131921]">Monthly Financial Summary</h2>
              <p className="text-xs text-slate-500">
                Python Decimal monthly totals computed directly from your SQLite database
              </p>
            </div>
            <span className="text-xs font-semibold text-slate-600">
              Current Month ({monthlyAnalytics.currentMonth}):{' '}
              <span className="font-bold text-[#131921]">
                {formatCurrency(monthlyAnalytics.monthlyExpenses)}
              </span>
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {monthlyAnalytics.monthlySeries.slice(-6).map((m) => (
              <div key={m.monthKey} className="rounded-md border border-slate-200 bg-slate-50/70 p-3">
                <p className="text-[11px] font-bold text-slate-500 uppercase">{m.month}</p>
                <p className="mt-1 text-sm font-bold tabular-nums text-[#131921]">
                  {formatCurrency(m.total)}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {m.count} receipt{m.count === 1 ? '' : 's'} • GST {formatCurrency(m.gst)}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filtered Financial Summary & Individual Receipt Downloads */}
      <div className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <FileDown className="h-5 w-5 text-[#232F3E]" />
              <h2 className="text-base font-bold text-[#131921]">
                Combined Expense &amp; GST Register
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Generated on {generatedDate} • {filtered.length} record(s) included
            </p>
          </div>

          <div className="grid grid-cols-3 gap-4 rounded-md border border-slate-200 bg-slate-50 px-4 py-2.5 text-right">
            <div>
              <p className="text-[11px] font-medium text-slate-500">Subtotal</p>
              <p className="text-sm font-bold tabular-nums text-[#131921]">
                {formatCurrency(sumSubtotal)}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-slate-500">Total GST</p>
              <p className="text-sm font-bold tabular-nums text-[#131921]">
                {formatCurrency(sumGst)}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-slate-500">Gross Total</p>
              <p className="text-sm font-bold tabular-nums text-[#B45309]">
                {formatCurrency(sumTotal)}
              </p>
            </div>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-2.5">Invoice #</th>
                <th className="px-4 py-2.5">Vendor</th>
                <th className="px-4 py-2.5">Category</th>
                <th className="px-4 py-2.5">Date</th>
                <th className="px-4 py-2.5 text-right">Subtotal</th>
                <th className="px-4 py-2.5 text-right">GST</th>
                <th className="px-4 py-2.5 text-right">Total</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Receipt PDF</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((inv) => (
                <tr key={inv.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono text-xs text-slate-700">
                    {inv.invoiceNumber || 'Missing'}
                  </td>
                  <td className="px-4 py-3 text-xs font-semibold text-[#131921]">
                    {inv.vendorName || inv.fileName}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">{inv.category || 'Other'}</td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {formatDate(inv.invoiceDate)}
                  </td>
                  <td className="px-4 py-3 text-right text-xs tabular-nums text-slate-600">
                    {formatCurrency(inv.subtotal)}
                  </td>
                  <td className="px-4 py-3 text-right text-xs tabular-nums text-slate-600">
                    {formatCurrency(inv.gstAmount)}
                  </td>
                  <td className="px-4 py-3 text-right text-xs font-bold tabular-nums text-[#131921]">
                    {formatCurrency(inv.totalAmount)}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={inv.status} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      disabled={downloadingKey !== ''}
                      onClick={() =>
                        handleDownload(
                          `inv-${inv.id}`,
                          `/api/reports/invoice/${encodeURIComponent(inv.id)}/pdf`,
                          `receipt_${inv.invoiceNumber || inv.id}.pdf`
                        )
                      }
                      className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#131921] hover:border-[#FF9900] disabled:opacity-50"
                    >
                      {downloadingKey === `inv-${inv.id}` ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Download className="h-3 w-3" />
                      )}
                      PDF
                    </button>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-sm text-slate-500">
                    No receipts match the selected filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
