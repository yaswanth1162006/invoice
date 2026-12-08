import { useEffect, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Building2,
  Calendar,
  Layers,
  PieChart as PieChartIcon,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { invoiceService } from '../../services/api';
import { formatCompactCurrency, formatCurrency } from '../../utils/formatters';

export function ExpenseIntelligence({ invoices }) {
  const [analytics, setAnalytics] = useState(null);

  useEffect(() => {
    let mounted = true;
    invoiceService
      .getAnalyticsSummary()
      .then((res) => {
        if (mounted) setAnalytics(res.data);
      })
      .catch(() => {
        if (mounted) setAnalytics(null);
      });
    return () => {
      mounted = false;
    };
  }, [invoices]);

  const vendorStats =
    analytics?.vendorBreakdown ||
    Object.values(
      invoices.reduce((acc, inv) => {
        const vendor = inv.vendorName || 'Unidentified Vendor';
        if (!acc[vendor]) {
          acc[vendor] = {
            vendor,
            shortName: vendor.split(' ').slice(0, 2).join(' '),
            invoiceCount: 0,
            subtotal: 0,
            gst: 0,
            total: 0,
            primaryCategory: inv.category || 'Other',
          };
        }
        acc[vendor].invoiceCount += 1;
        acc[vendor].subtotal += Number(inv.subtotal || 0);
        acc[vendor].gst += Number(inv.gstAmount || 0);
        acc[vendor].total += Number(inv.totalAmount || 0);
        return acc;
      }, {})
    ).sort((a, b) => b.total - a.total);

  const categoryStats =
    analytics?.categoryBreakdown ||
    Object.values(
      invoices.reduce((acc, inv) => {
        const category = inv.category || 'Other';
        if (!acc[category]) {
          acc[category] = { category, count: 0, total: 0, gst: 0 };
        }
        acc[category].count += 1;
        acc[category].total += Number(inv.totalAmount || 0);
        acc[category].gst += Number(inv.gstAmount || 0);
        return acc;
      }, {})
    ).sort((a, b) => b.total - a.total);

  const grandTotal =
    analytics?.totalExpenses ?? invoices.reduce((sum, i) => sum + Number(i.totalAmount || 0), 0);
  const monthlyExpenses = analytics?.monthlyExpenses ?? 0;
  const previousMonthExpenses = analytics?.previousMonthExpenses ?? 0;
  const momChange = analytics?.monthOverMonthChange ?? 0;
  const momPercent = analytics?.monthOverMonthPercent;
  const monthlySeries = analytics?.monthlySeries || [];

  const topVendor = analytics?.topVendor || vendorStats[0];
  const topCategory = analytics?.highestCategory || categoryStats[0];
  const inputGstCredit =
    analytics?.eligibleInputGst ??
    invoices
      .filter((i) => i.gstin && i.status !== 'duplicate')
      .reduce((sum, i) => sum + Number(i.gstAmount || 0), 0);

  return (
    <div className="space-y-5">
      {/* Executive Insights */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center gap-2 text-[#232F3E]">
            <Calendar className="h-4 w-4" />
            <p className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
              Monthly Comparison
            </p>
          </div>
          <p className="mt-2 text-lg font-bold text-[#131921] tabular-nums">
            {formatCurrency(monthlyExpenses)}
          </p>
          <div className="mt-1 flex items-center gap-1 text-xs">
            {momChange >= 0 ? (
              <ArrowUpRight className="h-3.5 w-3.5 text-rose-600" />
            ) : (
              <ArrowDownRight className="h-3.5 w-3.5 text-emerald-600" />
            )}
            <span className="text-slate-600">
              vs {formatCurrency(previousMonthExpenses)} last mo
              {momPercent !== null && momPercent !== undefined ? ` (${momPercent > 0 ? '+' : ''}${momPercent}%)` : ''}
            </span>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center gap-2 text-emerald-700">
            <Layers className="h-4 w-4" />
            <p className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
              Highest Expense Category
            </p>
          </div>
          <p className="mt-2 truncate text-base font-bold text-[#131921]">
            {topCategory ? topCategory.category : 'N/A'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {topCategory && grandTotal > 0
              ? `${formatCurrency(topCategory.total)} (${Math.round((topCategory.total / grandTotal) * 100)}% of total)`
              : 'No category data'}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center gap-2 text-[#232F3E]">
            <Building2 className="h-4 w-4" />
            <p className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
              Top Vendor Spend
            </p>
          </div>
          <p className="mt-2 truncate text-base font-bold text-[#131921]">
            {topVendor ? topVendor.vendor : 'N/A'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {topVendor
              ? `${formatCurrency(topVendor.total)} across ${topVendor.invoiceCount} receipt(s)`
              : 'No vendor data'}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 border-l-4 border-l-[#FF9900] bg-white p-4">
          <div className="flex items-center gap-2 text-[#B45309]">
            <TrendingUp className="h-4 w-4" />
            <p className="text-[11px] font-bold tracking-wider text-[#232F3E] uppercase">
              Eligible Input GST Credit
            </p>
          </div>
          <p className="mt-2 text-base font-bold text-[#131921] tabular-nums">
            {formatCurrency(inputGstCredit)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Excludes duplicates &amp; receipts missing GSTIN
          </p>
        </div>
      </div>

      {/* Monthly Trend + Category Breakdown */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-5">
        <div className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-3">
          <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-bold text-[#131921]">Monthly Spending Trend</h2>
              <p className="text-xs text-slate-500">
                Month-over-month expense progression computed from SQLite records
              </p>
            </div>
          </div>

          <div className="h-72 w-full">
            {monthlySeries.some((m) => m.total > 0) ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlySeries} margin={{ top: 10, right: 16, left: 0, bottom: 16 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="month"
                    tick={{ fill: '#475569', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={(v) => formatCompactCurrency(v)}
                    tick={{ fill: '#475569', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={56}
                  />
                  <Tooltip
                    formatter={(value, name) => [
                      formatCurrency(value),
                      name === 'total' ? 'Total Spend' : 'GST',
                    ]}
                    contentStyle={{
                      borderRadius: '6px',
                      border: '1px solid #cbd5e1',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="total" fill="#232F3E" radius={[4, 4, 0, 0]} maxBarSize={42} />
                  <Bar dataKey="gst" fill="#FF9900" radius={[4, 4, 0, 0]} maxBarSize={42} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center rounded-md border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-500">
                No monthly expense data available yet.
              </div>
            )}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-2">
          <div className="mb-4 flex items-center gap-2 border-b border-slate-100 pb-3">
            <PieChartIcon className="h-4 w-4 text-[#FF9900]" />
            <div>
              <h2 className="text-sm font-bold text-[#131921]">Category-Wise Expenses</h2>
              <p className="text-xs text-slate-500">Ranked by total spending</p>
            </div>
          </div>

          {categoryStats.length > 0 ? (
            <div className="space-y-3">
              {categoryStats.map((cat) => {
                const pct = grandTotal > 0 ? Math.round((cat.total / grandTotal) * 100) : 0;
                return (
                  <div key={cat.category} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#131921]">
                        {cat.category} <span className="text-slate-400">({cat.count})</span>
                      </span>
                      <span className="font-bold tabular-nums text-[#131921]">
                        {formatCurrency(cat.total)} ({pct}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full rounded-full bg-[#FF9900]" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="py-10 text-center text-xs text-slate-500">No categories recorded yet.</p>
          )}
        </div>
      </div>

      {/* Vendor Detail Table */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-5 py-3.5">
          <h3 className="text-sm font-bold text-[#131921]">Vendor Spend Summary Table</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
              <tr>
                <th className="px-5 py-2.5">Vendor</th>
                <th className="px-5 py-2.5">Primary Category</th>
                <th className="px-5 py-2.5 text-right">Receipts</th>
                <th className="px-5 py-2.5 text-right">Subtotal</th>
                <th className="px-5 py-2.5 text-right">GST</th>
                <th className="px-5 py-2.5 text-right">Total Spend</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {vendorStats.map((v) => (
                <tr key={v.vendor} className="hover:bg-slate-50">
                  <td className="px-5 py-3 text-xs font-semibold text-[#131921]">{v.vendor}</td>
                  <td className="px-5 py-3 text-xs text-slate-600">{v.primaryCategory || v.category}</td>
                  <td className="px-5 py-3 text-right text-xs tabular-nums text-slate-600">
                    {v.invoiceCount}
                  </td>
                  <td className="px-5 py-3 text-right text-xs tabular-nums text-slate-600">
                    {formatCurrency(v.subtotal)}
                  </td>
                  <td className="px-5 py-3 text-right text-xs tabular-nums text-slate-600">
                    {formatCurrency(v.gst)}
                  </td>
                  <td className="px-5 py-3 text-right text-xs font-bold tabular-nums text-[#131921]">
                    {formatCurrency(v.total)}
                  </td>
                </tr>
              ))}
              {vendorStats.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-xs text-slate-500">
                    No vendor analytics yet. Upload receipts to view vendor spend breakdown.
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
