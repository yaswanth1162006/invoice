import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, AlertTriangle } from 'lucide-react';
import { AuthPage } from './components/auth/AuthPage';
import { AiAssistant } from './components/assistant/AiAssistant';
import { InvoiceDetailModal } from './components/common/InvoiceDetailModal';
import { DashboardOverview } from './components/dashboard/DashboardOverview';
import { InvoiceExtractionView } from './components/extraction/InvoiceExtractionView';
import { AuditHistoryView } from './components/history/AuditHistoryView';
import { InvoiceHistory } from './components/history/InvoiceHistory';
import { ExpenseCategoriesView } from './components/categories/ExpenseCategoriesView';
import { ExpenseIntelligence } from './components/intelligence/ExpenseIntelligence';
import { Header } from './components/layout/Header';
import { Sidebar } from './components/layout/Sidebar';
import { ReportsView } from './components/reports/ReportsView';
import { SettingsView } from './components/settings/SettingsView';
import { InvoiceUpload } from './components/upload/InvoiceUpload';
import { FinancialValidation } from './components/validation/FinancialValidation';
import { authService, invoiceService } from './services/api';
import { computeDeterministicValidation } from './utils/formatters';

function App() {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [invoices, setInvoices] = useState([]);
  const [modalInvoice, setModalInvoice] = useState(null);
  const [extractionInvoice, setExtractionInvoice] = useState(null);
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [backendStatus, setBackendStatus] = useState('checking');
  const [toast, setToast] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchScope, setSearchScope] = useState('all');

  const checkBackendHealth = useCallback(async () => {
    setBackendStatus('checking');
    const res = await invoiceService.checkHealth();
    setBackendStatus(res.status || (res.connected ? 'online' : 'offline'));
  }, []);

  useEffect(() => {
    let mounted = true;
    const restoreSession = async () => {
      if (!authService.getToken()) {
        setAuthLoading(false);
        return;
      }

      try {
        const [userResponse, invoiceResponse] = await Promise.all([
          authService.getCurrentUser(),
          invoiceService.getInvoices(),
        ]);
        if (mounted) {
          setUser(userResponse.data.user);
          setInvoices(invoiceResponse.data.invoices);
          setExtractionInvoice(invoiceResponse.data.invoices[0] || null);
        }
      } catch {
        authService.clearToken();
      } finally {
        if (mounted) setAuthLoading(false);
      }
    };

    restoreSession();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    invoiceService.checkHealth().then((res) => {
      if (mounted) {
        setBackendStatus(res.status || (res.connected ? 'online' : 'offline'));
      }
    });

    const handleFocus = () => {
      invoiceService.checkHealth().then((res) => {
        if (mounted) {
          setBackendStatus(res.status || (res.connected ? 'online' : 'offline'));
        }
      });
    };

    window.addEventListener('focus', handleFocus);
    return () => {
      mounted = false;
      window.removeEventListener('focus', handleFocus);
    };
  }, []);

  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast(null);
    }, 3000);
  };

  const handleInvoicesProcessed = (newInvoices) => {
    const list = Array.isArray(newInvoices) ? newInvoices : [newInvoices];
    setInvoices((prev) => [...list, ...prev]);
    if (list[0]) {
      setExtractionInvoice(list[0]);
      showToast(`Processed ${list.length} receipt${list.length > 1 ? 's' : ''}`);
    }
  };

  const persistInvoice = async (invoice) => {
    try {
      const response = await invoiceService.saveInvoice(invoice.id, invoice);
      const savedInvoice = response.data;
      setInvoices((previous) =>
        previous.map((item) => (item.id === savedInvoice.id ? savedInvoice : item))
      );
      setExtractionInvoice(savedInvoice);
      setModalInvoice((current) => (current?.id === savedInvoice.id ? savedInvoice : current));
      return savedInvoice;
    } catch (error) {
      showToast(error.response?.data?.detail || 'Could not save invoice changes.', 'warning');
      return null;
    }
  };

  const handleUpdateInvoice = async (updated) => {
    const nextList = invoices.map((invoice) => (invoice.id === updated.id ? updated : invoice));
    const revalidated = computeDeterministicValidation(updated, nextList);
    const nextStatus = revalidated.isDuplicate
      ? 'duplicate'
      : revalidated.hasDiscrepancy
        ? 'discrepancy'
        : updated.status === 'approved'
          ? 'approved'
          : 'pending_review';
    const savedInvoice = await persistInvoice({ ...updated, status: nextStatus });
    if (savedInvoice) showToast(`Saved edits & re-validated ${savedInvoice.invoiceNumber}`);
    return savedInvoice;
  };

  const handleSummaryUpdated = (updatedInvoice) => {
    setInvoices((previous) =>
      previous.map((item) => (item.id === updatedInvoice.id ? updatedInvoice : item))
    );
    setExtractionInvoice((current) =>
      current?.id === updatedInvoice.id ? updatedInvoice : current
    );
    setModalInvoice((current) =>
      current?.id === updatedInvoice.id ? updatedInvoice : current
    );
    showToast(`Generated AI summary for ${updatedInvoice.invoiceNumber || updatedInvoice.fileName}`);
  };

  const handleReviewInvoice = async (invoiceId, status, message) => {
    try {
      const response = await invoiceService.updateReviewDecision(invoiceId, { status });
      const savedInvoice = response.data;
      setInvoices((previous) =>
        previous.map((item) => (item.id === savedInvoice.id ? savedInvoice : item))
      );
      setExtractionInvoice((current) =>
        current?.id === savedInvoice.id ? savedInvoice : current
      );
      setModalInvoice((current) =>
        current?.id === savedInvoice.id ? savedInvoice : current
      );
      showToast(message, status === 'rejected' ? 'warning' : 'success');
    } catch (error) {
      showToast(error.response?.data?.detail || 'Could not record review decision.', 'warning');
    }
  };

  const handleApproveInvoice = (invoiceId) =>
    handleReviewInvoice(invoiceId, 'approved', 'Invoice approved for payment queue after human review.');

  const handleFlagInvoice = (invoiceId) =>
    handleReviewInvoice(invoiceId, 'rejected', 'Invoice placed on hold for vendor clarification.');

  const handleAuthenticated = async (session) => {
    authService.setToken(session.token);
    setAuthLoading(true);
    try {
      const response = await invoiceService.getInvoices();
      setUser(session.user);
      setInvoices(response.data.invoices);
      setExtractionInvoice(response.data.invoices[0] || null);
    } catch (error) {
      authService.clearToken();
      setUser(null);
      setInvoices([]);
      throw error;
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      await authService.signOut();
    } catch {
      authService.clearToken();
    }
    setUser(null);
    setInvoices([]);
    setModalInvoice(null);
    setExtractionInvoice(null);
  };

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F3F4F6] text-sm font-medium text-slate-600">
        Loading your invoice workspace...
      </div>
    );
  }

  if (!user) {
    return <AuthPage onAuthenticated={handleAuthenticated} />;
  }

  const handleOpenExtraction = (invoice) => {
    setExtractionInvoice(invoice);
    setActiveTab('extraction');
  };

  const handleHeaderSearchSubmit = () => {
    setActiveTab('all-invoices');
  };

  const flaggedCount = invoices.filter(
    (inv) => inv.status === 'discrepancy' || inv.status === 'duplicate'
  ).length;

  return (
    <div className="flex min-h-screen flex-col bg-[#F3F4F6] text-[#131921]">
      <Header
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenMobileMenu={() => setMobileMenuOpen(true)}
        onQuickUpload={() => setActiveTab('upload')}
        backendStatus={backendStatus}
        onRefreshHealth={checkBackendHealth}
        invoices={invoices}
        searchQuery={searchQuery}
        searchScope={searchScope}
        onSearchChange={setSearchQuery}
        onSearchScopeChange={setSearchScope}
        onSearchSubmit={handleHeaderSearchSubmit}
        onSelectInvoice={setModalInvoice}
        flaggedCount={flaggedCount}
        currentUser={user}
        onLogout={handleLogout}
      />

      <div className="flex min-h-0 flex-1">
        <Sidebar
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
          flaggedCount={flaggedCount}
        />

        <main className="mx-auto w-full max-w-7xl min-w-0 flex-1 p-4 sm:p-6">
          {activeTab === 'dashboard' && (
            <DashboardOverview
              invoices={invoices}
              onSelectInvoice={setModalInvoice}
              onNavigate={setActiveTab}
              onApprove={handleApproveInvoice}
              onFlag={handleFlagInvoice}
            />
          )}

          {activeTab === 'all-invoices' && (
            <InvoiceHistory
              invoices={invoices}
              onSelectInvoice={setModalInvoice}
              externalSearch={searchQuery}
              externalScope={searchScope}
              onExternalSearchChange={setSearchQuery}
            />
          )}

          {activeTab === 'upload' && (
            <InvoiceUpload
              invoices={invoices}
              onInvoicesProcessed={handleInvoicesProcessed}
              onOpenExtraction={handleOpenExtraction}
              onOpenSettings={() => setActiveTab('settings')}
            />
          )}

          {activeTab === 'extraction' && (
            <InvoiceExtractionView
              key={extractionInvoice?.id || 'default'}
              invoices={invoices}
              selectedInvoice={extractionInvoice}
              onSelectInvoice={setExtractionInvoice}
              onUpdateInvoice={handleUpdateInvoice}
              onSummaryUpdated={handleSummaryUpdated}
            />
          )}

          {activeTab === 'validation' && (
            <FinancialValidation
              invoices={invoices}
              onApprove={handleApproveInvoice}
              onFlag={handleFlagInvoice}
              onSelectInvoice={setModalInvoice}
            />
          )}

          {activeTab === 'categories' && (
            <ExpenseCategoriesView
              invoices={invoices}
              onSelectInvoice={setModalInvoice}
              onUpdateInvoice={handleUpdateInvoice}
            />
          )}

          {activeTab === 'intelligence' && (
            <ExpenseIntelligence invoices={invoices} />
          )}

          {activeTab === 'assistant' && <AiAssistant invoices={invoices} />}

          {activeTab === 'reports' && <ReportsView invoices={invoices} />}

          {activeTab === 'history' && (
            <AuditHistoryView
              invoices={invoices}
              onSelectInvoice={setModalInvoice}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              backendStatus={backendStatus}
              onRefreshHealth={checkBackendHealth}
            />
          )}
        </main>
      </div>

      {/* Invoice Inspection Modal */}
      <InvoiceDetailModal
        invoice={modalInvoice}
        allInvoices={invoices}
        onClose={() => setModalInvoice(null)}
        onApprove={handleApproveInvoice}
        onFlag={handleFlagInvoice}
        onOpenExtraction={handleOpenExtraction}
        onSummaryUpdated={handleSummaryUpdated}
        onUpdateInvoice={handleUpdateInvoice}
      />

      {/* Toast Feedback */}
      {toast && (
        <div className="no-print fixed right-5 bottom-5 z-50 flex items-center gap-2.5 rounded-md border border-slate-700 bg-[#131921] px-4 py-3 text-xs font-medium text-white shadow-lg">
          {toast.type === 'warning' ? (
            <AlertTriangle className="h-4 w-4 text-[#FF9900]" />
          ) : (
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          )}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}

export default App;
