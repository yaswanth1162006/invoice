import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  ChevronDown,
  Clock,
  FileText,
  Loader2,
  LogOut,
  Menu,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  User,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { formatCurrency } from '../../utils/formatters';

const SECONDARY_NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'upload', label: 'Upload Invoices' },
  { id: 'all-invoices', label: 'All Invoices' },
  { id: 'extraction', label: 'AI Extraction' },
  { id: 'validation', label: 'Validation', showFlagBadge: true },
  { id: 'categories', label: 'Expense Categories' },
  { id: 'intelligence', label: 'Analytics' },
  { id: 'assistant', label: 'AI Assistant' },
  { id: 'reports', label: 'Reports' },
  { id: 'settings', label: 'Settings' },
];

const SEARCH_SCOPES = [
  { value: 'all', label: 'All' },
  { value: 'vendor', label: 'Vendor' },
  { value: 'invoice', label: 'Invoice #' },
  { value: 'gstin', label: 'GSTIN' },
];

const STATUS_CONFIG = {
  online: {
    label: 'API Online',
    dotClass: 'bg-emerald-400',
    textClass: 'text-emerald-300',
    Icon: Wifi,
  },
  offline: {
    label: 'API Offline',
    dotClass: 'bg-rose-400',
    textClass: 'text-rose-300',
    Icon: WifiOff,
  },
  checking: {
    label: 'Checking',
    dotClass: 'bg-amber-400',
    textClass: 'text-amber-300',
    Icon: Loader2,
  },
};

export function Header({
  activeTab,
  onSelectTab,
  onOpenMobileMenu,
  onQuickUpload,
  backendStatus = 'checking',
  onRefreshHealth,
  invoices = [],
  searchQuery = '',
  searchScope = 'all',
  onSearchChange,
  onSearchScopeChange,
  onSearchSubmit,
  onSelectInvoice,
  flaggedCount = 0,
  currentUser,
  onLogout,
}) {
  const [showNotifications, setShowNotifications] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);

  const notifRef = useRef(null);
  const profileRef = useRef(null);
  const searchRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (notifRef.current && !notifRef.current.contains(event.target)) {
        setShowNotifications(false);
      }
      if (profileRef.current && !profileRef.current.contains(event.target)) {
        setShowProfileMenu(false);
      }
      if (searchRef.current && !searchRef.current.contains(event.target)) {
        setSearchFocused(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const statusInfo = STATUS_CONFIG[backendStatus] || STATUS_CONFIG.checking;
  const StatusIcon = statusInfo.Icon;
  const userLabel = currentUser?.displayName || currentUser?.email || 'Account';
  const userInitials = userLabel
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();

  const attentionInvoices = invoices.filter(
    (inv) =>
      inv.status === 'discrepancy' ||
      inv.status === 'duplicate' ||
      inv.status === 'pending_review'
  );

  const trimmedQuery = searchQuery.trim().toLowerCase();
  const quickMatches = trimmedQuery
    ? invoices
        .filter((inv) => {
          if (searchScope === 'vendor') {
            return (inv.vendorName || '').toLowerCase().includes(trimmedQuery);
          }
          if (searchScope === 'invoice') {
            return (inv.invoiceNumber || '').toLowerCase().includes(trimmedQuery);
          }
          if (searchScope === 'gstin') {
            return (inv.gstin || '').toLowerCase().includes(trimmedQuery);
          }
          return (
            (inv.vendorName || '').toLowerCase().includes(trimmedQuery) ||
            (inv.invoiceNumber || '').toLowerCase().includes(trimmedQuery) ||
            (inv.gstin || '').toLowerCase().includes(trimmedQuery) ||
            (inv.category || '').toLowerCase().includes(trimmedQuery) ||
            (inv.fileName || '').toLowerCase().includes(trimmedQuery)
          );
        })
        .slice(0, 5)
    : [];

  const handleFormSubmit = (e) => {
    e.preventDefault();
    setSearchFocused(false);
    onSearchSubmit();
  };

  return (
    <header className="no-print sticky top-0 z-40 w-full shadow-xs">
      {/* Primary Dark Navy Header (#131921) */}
      <div className="bg-[#131921] text-white">
        <div className="flex h-15 items-center justify-between gap-3 px-3 sm:px-5">
          {/* Left: Mobile Menu Trigger + Original InvoicePilot Logo */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onOpenMobileMenu}
              className="rounded-md border border-white/15 p-1.5 text-slate-200 transition hover:border-white/40 hover:text-white lg:hidden"
              aria-label="Open navigation sidebar"
            >
              <Menu className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={() => onSelectTab('dashboard')}
              className="flex items-center gap-2.5 rounded-md px-1.5 py-1 text-left transition hover:ring-1 hover:ring-white/40"
            >
              {/* Original InvoicePilot Geometric Logo Mark */}
              <div className="flex h-8 w-8 items-center justify-center rounded-md bg-[#FF9900] text-[#131921]">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  className="h-5 w-5"
                  aria-hidden="true"
                >
                  <path
                    d="M6 3.5h8.5L19 8v12.5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-16a1 1 0 0 1 1-1Z"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M14 3.5V8h4.5"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinejoin="round"
                  />
                  <path
                    d="m8.5 14 2.2 2.2L15.5 11.5"
                    stroke="currentColor"
                    strokeWidth="2.1"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
              <div className="leading-tight">
                <div className="flex items-baseline gap-1">
                  <span className="text-base font-bold tracking-tight text-white">
                    InvoicePilot
                  </span>
                  <span className="hidden rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-[#FF9900] sm:inline-block">
                    Enterprise
                  </span>
                </div>
                <p className="hidden text-[10px] text-slate-400 sm:block">
                  AP &amp; GST Operations
                </p>
              </div>
            </button>
          </div>

          {/* Center: Large Amazon-inspired Central Search Bar */}
          <div ref={searchRef} className="relative mx-2 hidden max-w-2xl flex-1 md:block">
            <form
              onSubmit={handleFormSubmit}
              className={`flex h-9.5 w-full overflow-hidden rounded-md bg-white transition ${
                searchFocused ? 'ring-2 ring-[#FF9900]' : 'ring-1 ring-white/20'
              }`}
            >
              <select
                value={searchScope}
                onChange={(e) => onSearchScopeChange(e.target.value)}
                aria-label="Search scope"
                className="border-r border-slate-300 bg-slate-100 px-2.5 text-xs font-medium text-[#131921] hover:bg-slate-200 focus:outline-none"
              >
                {SEARCH_SCOPES.map((scope) => (
                  <option key={scope.value} value={scope.value}>
                    {scope.label}
                  </option>
                ))}
              </select>

              <input
                type="text"
                value={searchQuery}
                onFocus={() => setSearchFocused(true)}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Search InvoicePilot by vendor, invoice #, GSTIN, or category..."
                className="min-w-0 flex-1 bg-white px-3 text-sm text-[#131921] placeholder:text-slate-400 focus:outline-none"
              />

              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  className="px-2 text-slate-400 hover:text-slate-600"
                  aria-label="Clear search"
                >
                  <X className="h-4 w-4" />
                </button>
              )}

              <button
                type="submit"
                aria-label="Search invoices"
                className="flex items-center justify-center bg-[#FF9900] px-4 text-[#131921] transition hover:bg-[#E68A00]"
              >
                <Search className="h-4.5 w-4.5 stroke-[2.25]" />
              </button>
            </form>

            {/* Quick-jump Search Results Popover */}
            {searchFocused && trimmedQuery.length > 0 && (
              <div className="absolute right-0 left-0 top-11 z-50 overflow-hidden rounded-lg border border-slate-200 bg-white text-[#131921] shadow-lg">
                <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-3 py-2 text-[11px] font-medium text-slate-500">
                  <span>
                    Matching Invoices ({quickMatches.length})
                  </span>
                  <button
                    type="button"
                    onClick={handleFormSubmit}
                    className="font-semibold text-[#B45309] hover:underline"
                  >
                    View all results →
                  </button>
                </div>

                {quickMatches.length > 0 ? (
                  <ul className="divide-y divide-slate-100">
                    {quickMatches.map((inv) => (
                      <li key={inv.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setSearchFocused(false);
                            onSelectInvoice(inv);
                          }}
                          className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left text-xs transition hover:bg-slate-50"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-[#131921]">
                              {inv.vendorName}
                            </p>
                            <p className="mt-0.5 truncate text-[11px] text-slate-500">
                              <span className="font-mono">{inv.invoiceNumber}</span> • {inv.category}
                            </p>
                          </div>
                          <span className="shrink-0 font-semibold tabular-nums text-[#131921]">
                            {formatCurrency(inv.totalAmount)}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="px-4 py-4 text-center text-xs text-slate-500">
                    No invoices match &ldquo;{searchQuery}&rdquo;. Press Enter to filter All Invoices.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Right: API Status, Notifications & Profile Menu */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {/* API Connection Indicator */}
            <button
              type="button"
              onClick={onRefreshHealth}
              title="Click to re-check FastAPI backend connection"
              className="hidden items-center gap-1.5 rounded-md border border-white/15 bg-[#232F3E] px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-white/35 sm:inline-flex"
            >
              <span className={`h-2 w-2 rounded-full ${statusInfo.dotClass}`} />
              <StatusIcon
                className={`h-3.5 w-3.5 ${statusInfo.textClass} ${
                  backendStatus === 'checking' ? 'animate-spin' : ''
                }`}
              />
              <span>{statusInfo.label}</span>
            </button>

            {/* Notifications Popover */}
            <div ref={notifRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowNotifications((prev) => !prev);
                  setShowProfileMenu(false);
                }}
                aria-label="Notifications"
                className="relative flex h-9 w-9 items-center justify-center rounded-md border border-transparent text-slate-200 transition hover:border-white/30 hover:bg-[#232F3E] hover:text-white"
              >
                <Bell className="h-4.5 w-4.5" />
                {attentionInvoices.length > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 flex h-4.5 min-w-[18px] items-center justify-center rounded-full bg-[#FF9900] px-1 text-[10px] font-bold text-[#131921]">
                    {attentionInvoices.length}
                  </span>
                )}
              </button>

              {showNotifications && (
                <div className="absolute right-0 top-11 z-50 w-80 overflow-hidden rounded-lg border border-slate-200 bg-white text-[#131921] shadow-lg">
                  <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5">
                    <span className="text-xs font-semibold text-[#131921]">
                      Action Required ({attentionInvoices.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setShowNotifications(false);
                        onSelectTab('validation');
                      }}
                      className="text-[11px] font-semibold text-[#B45309] hover:underline"
                    >
                      Open Validation Queue
                    </button>
                  </div>

                  <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto">
                    {attentionInvoices.length > 0 ? (
                      attentionInvoices.map((inv) => (
                        <button
                          key={inv.id}
                          type="button"
                          onClick={() => {
                            setShowNotifications(false);
                            onSelectInvoice(inv);
                          }}
                          className="flex w-full items-start gap-2.5 px-4 py-3 text-left transition hover:bg-slate-50"
                        >
                          {inv.status === 'pending_review' ? (
                            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                          ) : (
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-[#131921]">
                              {inv.vendorName}
                            </p>
                            <p className="mt-0.5 text-[11px] text-slate-500">
                              {inv.invoiceNumber} • {inv.status.replace('_', ' ')}
                            </p>
                          </div>
                          <span className="text-xs font-semibold tabular-nums text-[#131921]">
                            {formatCurrency(inv.totalAmount)}
                          </span>
                        </button>
                      ))
                    ) : (
                      <p className="px-4 py-6 text-center text-xs text-slate-500">
                        All invoices are reviewed and clear.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Profile Dropdown Menu */}
            <div ref={profileRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowProfileMenu((prev) => !prev);
                  setShowNotifications(false);
                }}
                className="flex items-center gap-2 rounded-md border border-transparent px-2 py-1 text-left transition hover:border-white/30 hover:bg-[#232F3E]"
              >
                <div className="flex h-7.5 w-7.5 items-center justify-center rounded-full bg-[#232F3E] text-xs font-bold text-[#FF9900] ring-1 ring-white/20">
                  {userInitials}
                </div>
                <div className="hidden text-left leading-tight lg:block">
                  <p className="max-w-36 truncate text-[10px] text-slate-300">{userLabel}</p>
                  <p className="flex items-center gap-0.5 text-xs font-semibold text-white">
                    Account
                    <ChevronDown className="h-3.5 w-3.5 text-slate-300" />
                  </p>
                </div>
              </button>

              {showProfileMenu && (
                <div className="absolute right-0 top-11 z-50 w-60 overflow-hidden rounded-lg border border-slate-200 bg-white text-[#131921] shadow-lg">
                  <div className="border-b border-slate-100 bg-slate-50 px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#131921] text-xs font-bold text-[#FF9900]">
                        <User className="h-4 w-4" />
                      </div>
                      <div>
                        <p className="text-xs font-bold text-[#131921]">{userLabel}</p>
                        <p className="text-[11px] text-slate-500">{currentUser?.email}</p>
                      </div>
                    </div>
                  </div>
                  <div className="p-1.5 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setShowProfileMenu(false);
                        onSelectTab('validation');
                      }}
                      className="flex w-full items-center justify-between rounded-md px-3 py-2 text-slate-700 hover:bg-slate-100"
                    >
                      <span className="flex items-center gap-2">
                        <ShieldCheck className="h-3.5 w-3.5 text-slate-500" />
                        Approval Queue
                      </span>
                      {flaggedCount > 0 && (
                        <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
                          {flaggedCount}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowProfileMenu(false);
                        onSelectTab('reports');
                      }}
                      className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-slate-700 hover:bg-slate-100"
                    >
                      <FileText className="h-3.5 w-3.5 text-slate-500" />
                      Financial Reports
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowProfileMenu(false);
                        onSelectTab('settings');
                      }}
                      className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-slate-700 hover:bg-slate-100"
                    >
                      <Settings className="h-3.5 w-3.5 text-slate-500" />
                      Workspace Settings
                    </button>
                  </div>
                  <div className="border-t border-slate-100 p-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setShowProfileMenu(false);
                        onLogout();
                      }}
                      className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-xs font-medium text-rose-700 hover:bg-rose-50"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Sign out
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Mobile Search Bar */}
        <div className="px-3 pb-2.5 md:hidden">
          <form
            onSubmit={handleFormSubmit}
            className="flex h-9 w-full overflow-hidden rounded-md bg-white"
          >
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search vendor, invoice #, GSTIN..."
              className="min-w-0 flex-1 px-3 text-xs text-[#131921] placeholder:text-slate-400 focus:outline-none"
            />
            <button
              type="submit"
              aria-label="Search"
              className="flex items-center justify-center bg-[#FF9900] px-3.5 text-[#131921]"
            >
              <Search className="h-4 w-4" />
            </button>
          </form>
        </div>
      </div>

      {/* Secondary Navigation Bar (#232F3E) */}
      <div className="border-t border-white/10 bg-[#232F3E] text-slate-100">
        <div className="flex h-10 items-center justify-between gap-3 px-3 sm:px-5">
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={onOpenMobileMenu}
              className="inline-flex shrink-0 items-center gap-1.5 rounded px-2 py-1 text-xs font-semibold text-white hover:ring-1 hover:ring-white/40 lg:hidden"
            >
              <Menu className="h-3.5 w-3.5" />
              All
            </button>

            {SECONDARY_NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`relative inline-flex shrink-0 items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition ${
                    isActive
                      ? 'bg-white/10 font-semibold text-white'
                      : 'text-slate-200 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <span>{item.label}</span>
                  {item.showFlagBadge && flaggedCount > 0 && (
                    <span className="rounded bg-[#FF9900] px-1.5 py-0.2 text-[10px] font-bold text-[#131921]">
                      {flaggedCount}
                    </span>
                  )}
                  {isActive && (
                    <span className="absolute right-1.5 bottom-0 left-1.5 h-0.5 rounded-full bg-[#FF9900]" />
                  )}
                </button>
              );
            })}
          </div>

          <div className="hidden items-center gap-2.5 shrink-0 md:flex">
            <span className="hidden items-center gap-1.5 text-[11px] text-slate-300 xl:inline-flex">
              <ShieldCheck className="h-3.5 w-3.5 text-[#FF9900]" />
              Human-in-the-Loop Active
            </span>
            <button
              type="button"
              onClick={onQuickUpload}
              className="inline-flex items-center gap-1 rounded bg-[#FF9900] px-3 py-1 text-xs font-semibold text-[#131921] transition hover:bg-[#E68A00]"
            >
              <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
              Upload Invoice
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
