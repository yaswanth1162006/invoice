import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Bot,
  Calendar,
  CheckCircle2,
  Clock,
  Eye,
  FileBarChart2,
  FileCheck2,
  FileText,
  IndianRupee,
  ShieldAlert,
  UploadCloud,
  Wallet,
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
import {
  formatCompactCurrency,
  formatCurrency,
  formatDate,
} from '../../utils/formatters';
import { KpiCard } from '../common/KpiCard';
import { StatusBadge } from '../common/StatusBadge';

const STATUS_META = [
  { key: 'approved', label: 'Paid / Approved', barColor: 'bg-emerald-600', dotColor: 'bg-emerald-600' },
  { key: 'pending_review', label: 'Pending Review', barColor: 'bg-amber-500', dotColor: 'bg-amber-500' },
  { key: 'discrepancy', label: 'Discrepancy', barColor: 'bg-rose-600', dotColor: 'bg-rose-600' },
  { key: 'duplicate', label: 'Duplicate', barColor: 'bg-[#FF9900]', dotColor: 'bg-[#FF9900]' },
  { key: 'rejected', label: 'Flagged / Hold', barColor: 'bg-slate-500', dotColor: 'bg-slate-500' },
];

export function DashboardOverview({
  invoices,
  onSelectInvoice,
  onNavigate,
  onApprove,
  onFlag,
}) {
  const [analytics, setAnalytics] = useState(null);
  const [nowMonthKey] = useState(() => new Date().toISOString().slice(0, 7));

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

  const totalReceipts = analytics?.totalReceipts ?? invoices.length;
  const approvedInvoices = invoices.filter((i) => i.status === 'approved');
  const pendingApprovalInvoices = invoices.filter(
    (i) => i.status === 'pending_review' || i.status === 'discrepancy' || i.status === 'duplicate'
  );
  const flaggedCount =
    analytics?.flaggedCount ??
    invoices.filter((i) => i.status === 'discrepancy' || i.status === 'duplicate').length;

  const totalExpenses =
    analytics?.totalExpenses ??
    invoices.reduce((sum, inv) => sum + Number(inv.totalAmount || 0), 0);
  const totalGst =
    analytics?.totalGst ??
    invoices.reduce((sum, inv) => sum + Number(inv.gstAmount || 0), 0);

  const monthlyExpenses =
    analytics?.monthlyExpenses ??
    invoices
      .filter((inv) => String(inv.invoiceDate || '').startsWith(nowMonthKey))
      .reduce((sum, inv) => sum + Number(inv.totalAmount || 0), 0);

  const paidAmount =
    analytics?.paidAmount ??
    approvedInvoices.reduce((sum, inv) => sum + Number(inv.totalAmount || 0), 0);
  const paidCount = analytics?.paidCount ?? approvedInvoices.length;

  const pendingAmount =
    analytics?.pendingAmount ??
    pendingApprovalInvoices.reduce((sum, inv) => sum + Number(inv.totalAmount || 0), 0);
  const pendingCount = analytics?.pendingCount ?? pendingApprovalInvoices.length;

  const momPercent = analytics?.monthOverMonthPercent;
  const momTrend =
    momPercent !== null && momPercent !== undefined
      ? {
          positive: momPercent <= 0,
          label: `${momPercent > 0 ? '+' : ''}${momPercent}% vs last mo`,
        }
      : undefined;

  const statusBreakdown = STATUS_META.map((meta) => {
    const items = invoices.filter((i) => i.status === meta.key);
    const sum = items.reduce((s, i) => s + Number(i.totalAmount || 0), 0);
    const pct = totalReceipts > 0 ? Math.round((items.length / totalReceipts) * 100) : 0;
    return { ...meta, count: items.length, sum, pct };
  });

  const categoryData = analytics?.categoryBreakdown
    ? analytics.categoryBreakdown.map((c) => ({ name: c.category, value: c.total, count: c.count }))
    : Object.entries(
        invoices.reduce((acc, inv) => {
          const cat = inv.category || 'Other';
          acc[cat] = (acc[cat] || 0) + Number(inv.totalAmount || 0);
          return acc;
        }, {})
      )
        .map(([name, value]) => ({ name, value, count: 0 }))
        .sort((a, b) => b.value - a.value);

  const monthlySeries = analytics?.monthlySeries || [];
  const recentUploads = [...invoices].slice(0, 6);

  const quickActions = [
    {
      label: 'Upload Receipts',
      description: 'PDF, JPG, PNG batch OCR',
      icon: UploadCloud,
      tab: 'upload',
      primary: true,
    },
    {
      label: 'Review Extraction',
      description: 'Edit items & confirm data',
      icon: FileCheck2,
      tab: 'extraction',
    },
    {
      label: 'Validation Queue',
      description: `${pendingCount} awaiting approval`,
      icon: ShieldAlert,
      tab: 'validation',
    },
    {
      label: 'Expense Analytics',
      description: 'Monthly & category trends',
      icon: BarChart3,
      tab: 'intelligence',
    },
    {
      label: 'AI Assistant',
      description: 'Ask about real spending',
      icon: Bot,
      tab: 'assistant',
    },
  ];

  return (
    <div className="space-y-5">
      {/* Page Title & Quick Action Section */}
      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h1 className="text-lg font-bold tracking-tight text-[#131921]">
              Operations Dashboard
            </h1>
            <p className="text-xs text-slate-500">
              Live SQLite financial overview, monthly expenses, paid vs. pending amounts, and approvals
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#131921] transition hover:bg-slate-50"
            >
              <FileBarChart2 className="h-3.5 w-3.5" />
              Reports
            </button>
            <button
              type="button"
              onClick={() => onNavigate('upload')}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#FF9900] px-3.5 py-1.5 text-xs font-semibold text-[#131921] transition hover:bg-[#E68A00]"
            >
              <UploadCloud className="h-3.5 w-3.5" />
              Upload Receipts
            </button>
          </div>
        </div>

        {/* Quick Actions Grid */}
        <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
          {quickActions.map((action) => {
            const Icon = action.icon;
            return (
              <button
                key={action.tab}
                type="button"
                onClick={() => onNavigate(action.tab)}
                className="group flex items-center gap-2.5 rounded-md border border-slate-200 bg-[#F3F4F6]/60 px-3 py-2.5 text-left transition hover:border-[#FF9900] hover:bg-white"
              >
                <div
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded ${
                    action.primary ? 'bg-[#FF9900] text-[#131921]' : 'bg-[#232F3E] text-white'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-[#131921]">{action.label}</p>
                  <p className="truncate text-[11px] text-slate-500">{action.description}</p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Alert Banner for Flagged Items */}
      {flaggedCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-rose-200 border-l-4 border-l-rose-600 bg-white px-4 py-3">
          <div className="flex items-center gap-3">
            <AlertTriangle className="h-5 w-5 shrink-0 text-rose-600" />
            <div>
              <p className="text-sm font-semibold text-[#131921]">
                {flaggedCount} receipt{flaggedCount > 1 ? 's' : ''} flagged for discrepancies, missing data, or duplicates
              </p>
              <p className="text-xs text-slate-500">
                Payout approval requires deterministic verification and human review.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('validation')}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#232F3E] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#131921]"
          >
            Review Flagged Items
            <ArrowRight className="h-3.5 w-3.5 text-[#FF9900]" />
          </button>
        </div>
      )}

      {/* Database-Driven KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <KpiCard
          title="Uploaded Receipts"
          value={totalReceipts}
          subtitle={`${flaggedCount} flagged by checks`}
          icon={FileText}
          accent="navy"
          onClick={() => onNavigate('all-invoices')}
        />
        <KpiCard
          title="Total Expenses"
          value={formatCurrency(totalExpenses)}
          subtitle={`Includes ${formatCurrency(totalGst)} GST`}
          icon={IndianRupee}
          accent="slate"
          onClick={() => onNavigate('intelligence')}
        />
        <KpiCard
          title="Monthly Expenses"
          value={formatCurrency(monthlyExpenses)}
          subtitle={analytics?.currentMonth || nowMonthKey}
          icon={Calendar}
          accent="navy"
          trend={momTrend}
          onClick={() => onNavigate('intelligence')}
        />
        <KpiCard
          title="Paid Amounts"
          value={formatCurrency(paidAmount)}
          subtitle={`${paidCount} approved invoice${paidCount === 1 ? '' : 's'}`}
          icon={CheckCircle2}
          accent="emerald"
        />
        <KpiCard
          title="Pending Amounts"
          value={formatCurrency(pendingAmount)}
          subtitle={`${pendingCount} awaiting approval`}
          icon={Wallet}
          accent="orange"
          onClick={() => onNavigate('validation')}
        />
      </div>

      {/* Monthly Spending Chart + Invoice Status Overview */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-2">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-bold text-[#131921]">Monthly Spending Chart</h2>
              <p className="text-xs text-slate-500">
                Computed from saved database records (gross spend vs. GST tax)
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-[#232F3E]" />
                Total Spend
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-[#FF9900]" />
                GST Tax
              </span>
            </div>
          </div>

          <div className="h-64 w-full">
            {monthlySeries.some((m) => m.total > 0) ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlySeries} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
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
                      name === 'total' ? 'Gross Total' : 'GST Component',
                    ]}
                    contentStyle={{
                      borderRadius: '6px',
                      border: '1px solid #cbd5e1',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="total" fill="#232F3E" radius={[3, 3, 0, 0]} maxBarSize={28} />
                  <Bar dataKey="gst" fill="#FF9900" radius={[3, 3, 0, 0]} maxBarSize={28} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full flex-col items-center justify-center rounded-md border border-dashed border-slate-200 bg-slate-50/70 text-center">
                <Clock className="h-6 w-6 text-slate-400" />
                <p className="mt-2 text-xs font-semibold text-slate-700">No spending records yet</p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Upload your first receipt or invoice to populate the monthly spending chart.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Status Overview */}
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-bold text-[#131921]">Ledger Status Overview</h2>
              <p className="text-xs text-slate-500">Approval &amp; validation distribution</p>
            </div>
            <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 tabular-nums">
              {totalReceipts} total
            </span>
          </div>

          <div className="space-y-3.5">
            {statusBreakdown.map((item) => (
              <div key={item.key} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-2 font-medium text-[#131921]">
                    <span className={`h-2 w-2 rounded-full ${item.dotColor}`} />
                    {item.label}
                    <span className="text-slate-400">({item.count})</span>
                  </span>
                  <span className="font-semibold tabular-nums text-[#131921]">
                    {formatCurrency(item.sum)}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div className={`h-full rounded-full ${item.barColor}`} style={{ width: `${item.pct}%` }} />
                </div>
              </div>
            ))}
          </div>

          <div className="mt-5 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={() => onNavigate('validation')}
              className="flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-slate-50 py-2 text-xs font-semibold text-[#131921] transition hover:border-[#FF9900] hover:bg-white"
            >
              Open Financial Validation
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Pending Approvals + Expense Category Overview */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="rounded-lg border border-slate-200 bg-white lg:col-span-7">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-[#FF9900]" />
              <div>
                <h2 className="text-sm font-bold text-[#131921]">Pending Approvals Queue</h2>
                <p className="text-xs text-slate-500">
                  Receipts awaiting human review or discrepancy resolution
                </p>
              </div>
            </div>
            <span className="rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800 tabular-nums">
              {pendingApprovalInvoices.length} pending
            </span>
          </div>

          {pendingApprovalInvoices.length > 0 ? (
            <div className="divide-y divide-slate-100">
              {pendingApprovalInvoices.slice(0, 4).map((inv) => (
                <div
                  key={inv.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 hover:bg-slate-50/70"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectInvoice(inv)}
                        className="truncate text-left text-xs font-semibold text-[#131921] hover:text-[#B45309] hover:underline"
                      >
                        {inv.vendorName || inv.fileName}
                      </button>
                      <StatusBadge status={inv.status} />
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      <span className="font-mono">{inv.invoiceNumber || 'No Inv #'}</span> • Date{' '}
                      {formatDate(inv.invoiceDate)} •{' '}
                      <span className="font-semibold text-[#131921] tabular-nums">
                        {formatCurrency(inv.totalAmount)}
                      </span>
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onSelectInvoice(inv)}
                      className="rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Inspect
                    </button>
                    {onFlag && (
                      <button
                        type="button"
                        onClick={() => onFlag(inv.id)}
                        className="rounded border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-100"
                      >
                        Hold
                      </button>
                    )}
                    {onApprove && (
                      <button
                        type="button"
                        onClick={() => onApprove(inv.id)}
                        className="rounded bg-[#232F3E] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#131921]"
                      >
                        Approve
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="px-5 py-8 text-center text-xs text-slate-500">
              {totalReceipts === 0
                ? 'Upload receipts to populate your approval queue.'
                : 'All receipts have been reviewed and cleared.'}
            </div>
          )}
        </div>

        {/* Expense Category Overview */}
        <div className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-bold text-[#131921]">Expense Category Overview</h2>
              <p className="text-xs text-slate-500">Distribution across expense categories</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('intelligence')}
              className="text-xs font-semibold text-[#232F3E] hover:text-[#B45309]"
            >
              Details →
            </button>
          </div>

          {categoryData.length > 0 ? (
            <div className="space-y-3">
              {categoryData.slice(0, 6).map((cat) => {
                const pct = totalExpenses > 0 ? Math.round((cat.value / totalExpenses) * 100) : 0;
                return (
                  <div key={cat.name} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="truncate font-medium text-slate-700">{cat.name}</span>
                      <span className="shrink-0 font-semibold tabular-nums text-[#131921]">
                        {formatCurrency(cat.value)} ({pct}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full rounded-full bg-[#232F3E]" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="py-8 text-center text-xs text-slate-500">
              No categorized expenses recorded yet.
            </p>
          )}
        </div>
      </div>

      {/* Recent Uploads Table */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
          <div>
            <h2 className="text-sm font-bold text-[#131921]">Recent Uploads</h2>
            <p className="text-xs text-slate-500">
              Latest receipts and invoices stored in SQLite — click a row to inspect details &amp; AI summary
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('all-invoices')}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#131921] hover:bg-slate-50"
          >
            View All ({totalReceipts})
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
              <tr>
                <th className="px-5 py-2.5">Vendor &amp; File</th>
                <th className="px-5 py-2.5">Invoice #</th>
                <th className="px-5 py-2.5">Date</th>
                <th className="px-5 py-2.5">Category</th>
                <th className="px-5 py-2.5 text-right">GST</th>
                <th className="px-5 py-2.5 text-right">Total</th>
                <th className="px-5 py-2.5">Status</th>
                <th className="px-5 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {recentUploads.map((inv) => (
                <tr
                  key={inv.id}
                  onClick={() => onSelectInvoice(inv)}
                  className="cursor-pointer transition-colors hover:bg-slate-50"
                >
                  <td className="px-5 py-3">
                    <p className="text-xs font-semibold text-[#131921]">
                      {inv.vendorName || 'Unidentified Vendor'}
                    </p>
                    <p className="text-[11px] text-slate-400">{inv.fileName}</p>
                  </td>
                  <td className="px-5 py-3 font-mono text-xs text-slate-700">
                    {inv.invoiceNumber || 'Missing'}
                  </td>
                  <td className="px-5 py-3 text-xs text-slate-600">
                    {formatDate(inv.invoiceDate)}
                  </td>
                  <td className="px-5 py-3 text-xs text-slate-600">{inv.category || 'Other'}</td>
                  <td className="px-5 py-3 text-right text-xs tabular-nums text-slate-600">
                    {formatCurrency(inv.gstAmount)}
                  </td>
                  <td className="px-5 py-3 text-right text-xs font-bold tabular-nums text-[#131921]">
                    {formatCurrency(inv.totalAmount)}
                  </td>
                  <td className="px-5 py-3">
                    <StatusBadge status={inv.status} />
                  </td>
                  <td className="px-5 py-3 text-right">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectInvoice(inv);
                      }}
                      className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-[#FF9900] hover:text-[#131921]"
                    >
                      <Eye className="h-3 w-3" />
                      Inspect
                    </button>
                  </td>
                </tr>
              ))}
              {recentUploads.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-5 py-10 text-center text-xs text-slate-500">
                    No uploaded receipts yet. Click &ldquo;Upload Receipts&rdquo; to process your first invoice.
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
