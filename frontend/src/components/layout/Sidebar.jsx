import {
  BarChart3,
  Bot,
  FileBarChart2,
  FileCheck2,
  FileScan,
  FileSpreadsheet,
  History,
  LayoutDashboard,
  Settings,
  ShieldCheck,
  Tags,
  UploadCloud,
  X,
} from 'lucide-react';

const NAV_GROUPS = [
  {
    heading: 'Core Workspace',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'upload', label: 'Upload Invoices', icon: UploadCloud },
      { id: 'all-invoices', label: 'All Invoices', icon: FileSpreadsheet },
    ],
  },
  {
    heading: 'Processing & Controls',
    items: [
      { id: 'extraction', label: 'AI Extraction', icon: FileScan },
      {
        id: 'validation',
        label: 'Validation',
        icon: FileCheck2,
        badgeKey: 'flaggedCount',
      },
      { id: 'categories', label: 'Expense Categories', icon: Tags },
      { id: 'intelligence', label: 'Analytics', icon: BarChart3 },
      { id: 'assistant', label: 'AI Assistant', icon: Bot },
    ],
  },
  {
    heading: 'Audit & Administration',
    items: [
      { id: 'reports', label: 'Reports', icon: FileBarChart2 },
      { id: 'history', label: 'History', icon: History },
      { id: 'settings', label: 'Settings', icon: Settings },
    ],
  },
];

export function Sidebar({
  activeTab,
  onSelectTab,
  mobileOpen,
  onCloseMobile,
  flaggedCount,
}) {
  const handleSelect = (id) => {
    onSelectTab(id);
    onCloseMobile();
  };

  return (
    <>
      {/* Mobile backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#131921]/60 lg:hidden"
          onClick={onCloseMobile}
        />
      )}

      <aside
        className={`no-print fixed inset-y-0 left-0 z-50 flex w-60 shrink-0 flex-col border-r border-slate-200 bg-white text-[#131921] transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Mobile Drawer Header */}
        <div className="flex h-14 items-center justify-between border-b border-slate-200 bg-[#131921] px-4 text-white lg:hidden">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded bg-[#FF9900] text-xs font-bold text-[#131921]">
              IP
            </span>
            <span className="text-sm font-bold tracking-tight">InvoicePilot</span>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            className="rounded p-1 text-slate-300 hover:bg-white/10 hover:text-white"
            aria-label="Close navigation"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* Navigation Sections */}
        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
          {NAV_GROUPS.map((group) => (
            <div key={group.heading}>
              <p className="px-2.5 pb-1.5 text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                {group.heading}
              </p>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  const showBadge = item.badgeKey === 'flaggedCount' && flaggedCount > 0;

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelect(item.id)}
                      className={`relative flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-[13px] transition-colors ${
                        isActive
                          ? 'bg-[#F3F4F6] font-semibold text-[#131921]'
                          : 'font-medium text-slate-600 hover:bg-slate-50 hover:text-[#131921]'
                      }`}
                    >
                      {isActive && (
                        <span className="absolute top-1.5 bottom-1.5 left-0 w-1 rounded-r bg-[#FF9900]" />
                      )}
                      <span className="flex items-center gap-2.5 pl-1">
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            isActive ? 'text-[#232F3E]' : 'text-slate-400'
                          }`}
                        />
                        {item.label}
                      </span>
                      {showBadge && (
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                            isActive
                              ? 'bg-[#FF9900] text-[#131921]'
                              : 'bg-rose-100 text-rose-700'
                          }`}
                        >
                          {flaggedCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Architecture & Guardrail Notice */}
        <div className="border-t border-slate-200 bg-slate-50/70 p-3.5">
          <div className="rounded-md border border-slate-200 bg-white p-3">
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-[#FF9900]" />
              <p className="text-[11px] font-semibold text-[#131921]">
                Payout Guardrail Active
              </p>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
              Deterministic Decimal validation runs before payout approval. Auto-payments disabled.
            </p>
          </div>
        </div>
      </aside>
    </>
  );
}
