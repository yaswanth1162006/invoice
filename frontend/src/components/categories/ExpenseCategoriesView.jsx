import { useState } from 'react';
import { Tags } from 'lucide-react';
import { EXPENSE_CATEGORIES } from '../../utils/constants';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { StatusBadge } from '../common/StatusBadge';

export function ExpenseCategoriesView({ invoices, onSelectInvoice, onUpdateInvoice }) {
  const [selectedCategory, setSelectedCategory] = useState('all');

  const categoryTotals = EXPENSE_CATEGORIES.map((category) => {
    const matching = invoices.filter((inv) => (inv.category || 'Other') === category);
    const total = matching.reduce((sum, inv) => sum + Number(inv.totalAmount || 0), 0);
    return {
      category,
      count: matching.length,
      total,
    };
  });

  const filtered =
    selectedCategory === 'all'
      ? invoices
      : invoices.filter((inv) => (inv.category || 'Other') === selectedCategory);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-md bg-[#232F3E] text-white">
            <Tags className="h-4.5 w-4.5" />
          </div>
          <div>
            <h1 className="text-base font-bold text-[#131921]">Expense Categories</h1>
            <p className="text-xs text-slate-500">
              Auto-classified across 8 standard buckets — click any card to filter or reassign manually
            </p>
          </div>
        </div>
        {selectedCategory !== 'all' && (
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#131921] hover:border-[#FF9900]"
          >
            Show All Categories
          </button>
        )}
      </div>

      {/* Category Cards Grid */}
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
        {categoryTotals.map((item) => {
          const isSelected = selectedCategory === item.category;
          return (
            <button
              key={item.category}
              type="button"
              onClick={() => setSelectedCategory(isSelected ? 'all' : item.category)}
              className={`rounded-lg border p-4 text-left transition ${
                isSelected
                  ? 'border-[#FF9900] bg-amber-50/40 ring-1 ring-[#FF9900]'
                  : 'border-slate-200 bg-white hover:border-[#FF9900]'
              }`}
            >
              <p className="text-xs font-bold text-[#131921]">{item.category}</p>
              <p className="mt-1.5 text-lg font-bold tabular-nums text-[#131921]">
                {formatCurrency(item.total)}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {item.count} receipt{item.count === 1 ? '' : 's'}
              </p>
            </button>
          );
        })}
      </div>

      {/* Categorized Receipts Table with Inline Manual Override */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-5 py-3.5">
          <h2 className="text-sm font-bold text-[#131921]">
            {selectedCategory === 'all' ? 'All Categorized Invoices' : `${selectedCategory} Invoices`} ({filtered.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
              <tr>
                <th className="px-5 py-2.5">Vendor</th>
                <th className="px-5 py-2.5">Invoice #</th>
                <th className="px-5 py-2.5">Date</th>
                <th className="px-5 py-2.5">Category (Manual Override)</th>
                <th className="px-5 py-2.5 text-right">Total</th>
                <th className="px-5 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((inv) => (
                <tr key={inv.id} className="hover:bg-slate-50">
                  <td className="px-5 py-3">
                    <button
                      type="button"
                      onClick={() => onSelectInvoice(inv)}
                      className="text-left text-xs font-semibold text-[#131921] hover:text-[#B45309] hover:underline"
                    >
                      {inv.vendorName || inv.fileName}
                    </button>
                  </td>
                  <td className="px-5 py-3 font-mono text-xs text-slate-700">
                    {inv.invoiceNumber || 'Missing'}
                  </td>
                  <td className="px-5 py-3 text-xs text-slate-600">{formatDate(inv.invoiceDate)}</td>
                  <td className="px-5 py-3">
                    <select
                      value={EXPENSE_CATEGORIES.includes(inv.category) ? inv.category : 'Other'}
                      onChange={(e) => onUpdateInvoice({ ...inv, category: e.target.value })}
                      className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-[#131921] focus:border-[#FF9900] focus:outline-none"
                    >
                      {EXPENSE_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-5 py-3 text-right text-xs font-bold tabular-nums text-[#131921]">
                    {formatCurrency(inv.totalAmount)}
                  </td>
                  <td className="px-5 py-3">
                    <StatusBadge status={inv.status} />
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-xs text-slate-500">
                    No receipts in this category yet.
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
