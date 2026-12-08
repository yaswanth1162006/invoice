import { useState } from 'react';
import { Eye, FileSpreadsheet, Search, X } from 'lucide-react';
import { EXPENSE_CATEGORIES } from '../../utils/constants';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { StatusBadge } from '../common/StatusBadge';

export function InvoiceHistory({
  invoices,
  onSelectInvoice,
  externalSearch,
  externalScope = 'all',
  onExternalSearchChange,
}) {
  const [localSearch, setLocalSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');

  const isControlled = typeof externalSearch === 'string' && typeof onExternalSearchChange === 'function';
  const searchQuery = isControlled ? externalSearch : localSearch;
  const setSearchQuery = isControlled ? onExternalSearchChange : setLocalSearch;

  const filtered = invoices.filter((inv) => {
    const q = searchQuery.trim().toLowerCase();
    let matchesSearch = !q;
    if (q) {
      if (externalScope === 'vendor') {
        matchesSearch = (inv.vendorName || '').toLowerCase().includes(q);
      } else if (externalScope === 'invoice') {
        matchesSearch = (inv.invoiceNumber || '').toLowerCase().includes(q);
      } else if (externalScope === 'gstin') {
        matchesSearch = (inv.gstin || '').toLowerCase().includes(q);
      } else {
        matchesSearch =
          (inv.vendorName || '').toLowerCase().includes(q) ||
          (inv.invoiceNumber || '').toLowerCase().includes(q) ||
          (inv.gstin || '').toLowerCase().includes(q) ||
          (inv.category || '').toLowerCase().includes(q) ||
          (inv.fileName || '').toLowerCase().includes(q);
      }
    }
    const matchesStatus = statusFilter === 'all' || inv.status === statusFilter;
    const matchesCategory = categoryFilter === 'all' || inv.category === categoryFilter;
    return matchesSearch && matchesStatus && matchesCategory;
  });

  const totalFilteredAmount = filtered.reduce((s, i) => s + Number(i.totalAmount || 0), 0);

  return (
    <div className="space-y-4">
      {/* Page Title & Summary */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-md bg-[#232F3E] text-white">
            <FileSpreadsheet className="h-4.5 w-4.5" />
          </div>
          <div>
            <h1 className="text-base font-bold text-[#131921]">All Invoices Ledger</h1>
            <p className="text-xs text-slate-500">
              Master accounts payable register — filter by status, category, or search query
            </p>
          </div>
        </div>
        <div className="text-right">
          <p className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
            Filtered Total
          </p>
          <p className="text-base font-bold tabular-nums text-[#131921]">
            {formatCurrency(totalFilteredAmount)}
          </p>
        </div>
      </div>

      {/* Search & Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3.5">
        <div className="relative min-w-[240px] flex-1">
          <Search className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by vendor, invoice #, GSTIN, or filename..."
            className="w-full rounded-md border border-slate-300 bg-white py-2 pr-8 pl-9 text-sm text-[#131921] placeholder:text-slate-400 focus:border-[#FF9900] focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400 hover:text-slate-700"
              aria-label="Clear filter"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-[#131921] focus:border-[#FF9900] focus:outline-none"
          >
            <option value="all">All Statuses</option>
            <option value="approved">Approved</option>
            <option value="pending_review">Pending Review</option>
            <option value="discrepancy">Discrepancy</option>
            <option value="duplicate">Duplicate</option>
            <option value="rejected">Flagged / Hold</option>
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-[#131921] focus:border-[#FF9900] focus:outline-none"
          >
            <option value="all">All Categories</option>
            {EXPENSE_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Invoices Table */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/60 px-5 py-2.5">
          <p className="text-xs font-medium text-slate-600">
            Showing <span className="font-bold text-[#131921]">{filtered.length}</span> of{' '}
            {invoices.length} invoices
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
              <tr>
                <th className="px-5 py-2.5">Vendor &amp; File</th>
                <th className="px-5 py-2.5">Invoice #</th>
                <th className="px-5 py-2.5">Invoice Date</th>
                <th className="px-5 py-2.5">Due Date</th>
                <th className="px-5 py-2.5">Category</th>
                <th className="px-5 py-2.5 text-right">Total</th>
                <th className="px-5 py-2.5">Status</th>
                <th className="px-5 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((inv) => (
                <tr key={inv.id} className="transition-colors hover:bg-slate-50">
                  <td className="px-5 py-3">
                    <p className="text-xs font-semibold text-[#131921]">{inv.vendorName}</p>
                    <p className="text-[11px] text-slate-400">{inv.fileName}</p>
                  </td>
                  <td className="px-5 py-3 font-mono text-xs text-slate-700">
                    {inv.invoiceNumber}
                  </td>
                  <td className="px-5 py-3 text-xs text-slate-600">
                    {formatDate(inv.invoiceDate)}
                  </td>
                  <td
                    className={`px-5 py-3 text-xs ${
                      !inv.dueDate ? 'font-semibold text-rose-600' : 'text-slate-600'
                    }`}
                  >
                    {formatDate(inv.dueDate)}
                  </td>
                  <td className="px-5 py-3 text-xs text-slate-600">{inv.category}</td>
                  <td className="px-5 py-3 text-right text-xs font-bold tabular-nums text-[#131921]">
                    {formatCurrency(inv.totalAmount)}
                  </td>
                  <td className="px-5 py-3">
                    <StatusBadge status={inv.status} />
                  </td>
                  <td className="px-5 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => onSelectInvoice(inv)}
                      className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:border-[#FF9900] hover:text-[#131921]"
                    >
                      <Eye className="h-3 w-3" />
                      Details
                    </button>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-5 py-10 text-center text-sm text-slate-500">
                    No matching invoices found.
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
