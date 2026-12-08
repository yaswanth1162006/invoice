import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Cpu,
  Database,
  KeyRound,
  Loader2,
  RefreshCw,
  Server,
  Settings as SettingsIcon,
  ShieldCheck,
} from 'lucide-react';
import { invoiceService } from '../../services/api';

export function SettingsView({ backendStatus = 'checking', onRefreshHealth }) {
  const [defaultCurrency, setDefaultCurrency] = useState('INR');
  const [defaultGstRate, setDefaultGstRate] = useState('18');
  const [roundingTolerance, setRoundingTolerance] = useState('1.00');
  const [requireGstin, setRequireGstin] = useState(true);
  const [duplicateCheck, setDuplicateCheck] = useState(true);
  const [emailAlerts, setEmailAlerts] = useState(true);
  const [preferredAiProvider, setPreferredAiProvider] = useState('gemini');
  const [providers, setProviders] = useState([]);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const [geminiApiKey, setGeminiApiKey] = useState('');
  const [groqApiKey, setGroqApiKey] = useState('');
  const [savingKeys, setSavingKeys] = useState(false);
  const [testingProvider, setTestingProvider] = useState('');
  const [keyStatusMsg, setKeyStatusMsg] = useState(null);

  const apiBaseUrl = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000';

  const loadProviders = async () => {
    try {
      const providersRes = await invoiceService.getAiProviders();
      if (providersRes?.data?.providers) {
        setProviders(providersRes.data.providers);
      }
    } catch {
      // Ignore transient error
    }
  };

  useEffect(() => {
    let mounted = true;
    Promise.all([
      invoiceService.getSettings().catch(() => null),
      invoiceService.getAiProviders().catch(() => null),
    ]).then(([settingsRes, providersRes]) => {
      if (!mounted) return;
      if (settingsRes?.data?.settings) {
        const s = settingsRes.data.settings;
        setDefaultCurrency(s.defaultCurrency || 'INR');
        setDefaultGstRate(String(s.defaultGstRate ?? 18));
        setRoundingTolerance(String(s.roundingTolerance ?? 1.0));
        setRequireGstin(Boolean(s.requireGstin));
        setDuplicateCheck(Boolean(s.duplicateCheck));
        setEmailAlerts(Boolean(s.emailAlerts));
        setPreferredAiProvider(s.preferredAiProvider || 'gemini');
      }
      if (providersRes?.data?.providers) {
        setProviders(providersRes.data.providers);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await invoiceService.saveSettings({
        defaultCurrency,
        defaultGstRate: Number(defaultGstRate),
        roundingTolerance: Number(roundingTolerance),
        requireGstin,
        duplicateCheck,
        emailAlerts,
        preferredAiProvider,
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAiKeys = async () => {
    if (!geminiApiKey.trim() && !groqApiKey.trim()) {
      setKeyStatusMsg({
        type: 'error',
        text: 'Enter your Gemini API key (or Groq API key) before saving.',
      });
      return;
    }

    setSavingKeys(true);
    setKeyStatusMsg(null);
    try {
      const res = await invoiceService.saveAiKeys({
        geminiApiKey: geminiApiKey.trim() || null,
        groqApiKey: groqApiKey.trim() || null,
        activeProvider: geminiApiKey.trim() ? 'gemini' : preferredAiProvider,
      });
      if (res.data?.providers) {
        setProviders(res.data.providers);
      } else {
        await loadProviders();
      }
      setGeminiApiKey('');
      setGroqApiKey('');
      setKeyStatusMsg({
        type: 'success',
        text: 'API key saved securely to backend/.env and activated immediately.',
      });
    } catch (error) {
      setKeyStatusMsg({
        type: 'error',
        text: error.response?.data?.detail || 'Could not save API key to backend.',
      });
    } finally {
      setSavingKeys(false);
    }
  };

  const handleTestProvider = async (providerName) => {
    setTestingProvider(providerName);
    setKeyStatusMsg(null);
    try {
      const res = await invoiceService.testAiKey(providerName);
      setKeyStatusMsg({
        type: 'success',
        text: res.data?.detail || `${providerName} connection verified.`,
      });
    } catch (error) {
      setKeyStatusMsg({
        type: 'error',
        text: error.response?.data?.detail || `Failed to connect to ${providerName}.`,
      });
    } finally {
      setTestingProvider('');
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-md bg-[#232F3E] text-white">
            <SettingsIcon className="h-4.5 w-4.5" />
          </div>
          <div>
            <h1 className="text-base font-bold text-[#131921]">
              Workspace &amp; AI Provider Settings
            </h1>
            <p className="text-xs text-slate-500">
              Configure Gemini/Groq backend keys in backend/.env, rule thresholds, and validation guardrails
            </p>
          </div>
        </div>
        {saved && (
          <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Saved to SQLite
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: AP & Validation Settings */}
        <form onSubmit={handleSave} className="space-y-5 lg:col-span-7">
          <div className="rounded-lg border border-slate-200 bg-white p-5">
            <h2 className="border-b border-slate-100 pb-3 text-sm font-bold text-[#131921]">
              Accounts Payable &amp; Tax Defaults
            </h2>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600">
                  Reporting Currency
                </label>
                <select
                  value={defaultCurrency}
                  onChange={(e) => setDefaultCurrency(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-[#131921] focus:border-[#FF9900] focus:outline-none"
                >
                  <option value="INR">INR (₹)</option>
                  <option value="USD">USD ($)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">
                  Default GST Rate (%)
                </label>
                <select
                  value={defaultGstRate}
                  onChange={(e) => setDefaultGstRate(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-[#131921] focus:border-[#FF9900] focus:outline-none"
                >
                  <option value="5">5%</option>
                  <option value="12">12%</option>
                  <option value="18">18%</option>
                  <option value="28">28%</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">
                  Rounding Tolerance (₹)
                </label>
                <input
                  type="number"
                  step="0.50"
                  min="0"
                  value={roundingTolerance}
                  onChange={(e) => setRoundingTolerance(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm tabular-nums text-[#131921] focus:border-[#FF9900] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">
                  Preferred AI Provider
                </label>
                <select
                  value={preferredAiProvider}
                  onChange={(e) => setPreferredAiProvider(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-[#131921] focus:border-[#FF9900] focus:outline-none"
                >
                  <option value="gemini">Google Gemini</option>
                  <option value="groq">Groq</option>
                </select>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-5">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <ShieldCheck className="h-4 w-4 text-[#FF9900]" />
              <h2 className="text-sm font-bold text-[#131921]">
                Deterministic Compliance Guardrails
              </h2>
            </div>

            <div className="mt-4 space-y-3">
              <label className="flex items-start justify-between gap-4 rounded-md border border-slate-200 bg-slate-50/70 p-3.5">
                <div>
                  <p className="text-xs font-semibold text-[#131921]">
                    Human-in-the-Loop Payout Sign-Off
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Mandatory operator review required before any invoice is approved (locked by policy).
                  </p>
                </div>
                <input type="checkbox" checked disabled className="mt-0.5 h-4 w-4 accent-[#232F3E]" />
              </label>

              <label className="flex cursor-pointer items-start justify-between gap-4 rounded-md border border-slate-200 p-3.5 hover:bg-slate-50/60">
                <div>
                  <p className="text-xs font-semibold text-[#131921]">
                    Enforce Vendor GSTIN Completeness
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Flag invoices missing a GSTIN during validation.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={requireGstin}
                  onChange={(e) => setRequireGstin(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#232F3E]"
                />
              </label>

              <label className="flex cursor-pointer items-start justify-between gap-4 rounded-md border border-slate-200 p-3.5 hover:bg-slate-50/60">
                <div>
                  <p className="text-xs font-semibold text-[#131921]">
                    Cross-Ledger Duplicate Detection
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Match incoming invoices by Vendor Name + Invoice Number against historical records.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={duplicateCheck}
                  onChange={(e) => setDuplicateCheck(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#232F3E]"
                />
              </label>

              <label className="flex cursor-pointer items-start justify-between gap-4 rounded-md border border-slate-200 p-3.5 hover:bg-slate-50/60">
                <div>
                  <p className="text-xs font-semibold text-[#131921]">
                    Discrepancy &amp; Queue Notifications
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Highlight pending approvals and validation alerts in the top navigation bar.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={emailAlerts}
                  onChange={(e) => setEmailAlerts(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#232F3E]"
                />
              </label>
            </div>

            <div className="mt-5 flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#FF9900] px-4 py-2 text-xs font-semibold text-[#131921] transition hover:bg-[#E68A00] disabled:opacity-60"
              >
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Save Workspace Preferences
              </button>
            </div>
          </div>
        </form>

        {/* Right: AI Keys Configuration + FastAPI Backend */}
        <div className="space-y-5 lg:col-span-5">
          {/* Direct Gemini & Groq Key Configuration */}
          <div className="rounded-lg border border-slate-200 border-l-4 border-l-[#FF9900] bg-white p-5">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <KeyRound className="h-4 w-4 text-[#FF9900]" />
              <div>
                <h2 className="text-sm font-bold text-[#131921]">
                  AI API Key Configuration (Backend `.env`)
                </h2>
                <p className="text-[11px] text-slate-500">
                  Saved exclusively in backend/.env — never exposed back to the browser
                </p>
              </div>
            </div>

            <div className="mt-3 space-y-2.5 text-xs">
              {providers.map((p) => (
                <div
                  key={p.name}
                  className="flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2"
                >
                  <div>
                    <p className="font-semibold text-[#131921]">{p.label}</p>
                    <p className="font-mono text-[11px] text-slate-500">{p.model}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded border px-2 py-0.5 text-[10px] font-bold ${
                        p.configured
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          : 'border-amber-200 bg-amber-50 text-amber-800'
                      }`}
                    >
                      {p.configured ? 'CONFIGURED' : 'KEY MISSING'}
                    </span>
                    {p.configured && (
                      <button
                        type="button"
                        disabled={testingProvider !== ''}
                        onClick={() => handleTestProvider(p.name)}
                        className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-[#131921] hover:border-[#FF9900] disabled:opacity-50"
                      >
                        {testingProvider === p.name ? 'Testing...' : 'Test'}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-4 space-y-3 border-t border-slate-100 pt-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600">
                  Google Gemini API Key
                </label>
                <input
                  type="password"
                  autoComplete="off"
                  value={geminiApiKey}
                  onChange={(e) => setGeminiApiKey(e.target.value)}
                  placeholder="Paste GEMINI_API_KEY (AIza...)"
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-xs text-[#131921] focus:border-[#FF9900] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600">
                  Groq API Key (Optional)
                </label>
                <input
                  type="password"
                  autoComplete="off"
                  value={groqApiKey}
                  onChange={(e) => setGroqApiKey(e.target.value)}
                  placeholder="Paste GROQ_API_KEY (gsk_...)"
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-xs text-[#131921] focus:border-[#FF9900] focus:outline-none"
                />
              </div>

              {keyStatusMsg && (
                <div
                  className={`flex items-start gap-2 rounded-md border px-3 py-2 text-xs ${
                    keyStatusMsg.type === 'success'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-rose-200 bg-rose-50 text-rose-700'
                  }`}
                >
                  {keyStatusMsg.type === 'success' ? (
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  )}
                  <span>{keyStatusMsg.text}</span>
                </div>
              )}

              <button
                type="button"
                disabled={savingKeys}
                onClick={handleSaveAiKeys}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-[#232F3E] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#131921] disabled:opacity-60"
              >
                {savingKeys ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Cpu className="h-3.5 w-3.5 text-[#FF9900]" />}
                Save &amp; Activate API Key
              </button>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Server className="h-4 w-4 text-[#232F3E]" />
                <h2 className="text-sm font-bold text-[#131921]">
                  FastAPI Backend Connection
                </h2>
              </div>
              <span
                className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                  backendStatus === 'online'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : backendStatus === 'offline'
                      ? 'border-rose-200 bg-rose-50 text-rose-700'
                      : 'border-amber-200 bg-amber-50 text-amber-700'
                }`}
              >
                {backendStatus.toUpperCase()}
              </span>
            </div>

            <dl className="mt-4 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <dt className="text-slate-500">Service Endpoint</dt>
                <dd className="font-mono font-medium text-[#131921]">{apiBaseUrl}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-500">Health Endpoint</dt>
                <dd className="font-mono text-slate-700">/api/health</dd>
              </div>
            </dl>

            <button
              type="button"
              onClick={onRefreshHealth}
              className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-[#131921] transition hover:border-[#FF9900] hover:bg-white"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Test Backend Connection
            </button>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-5">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <Database className="h-4 w-4 text-[#232F3E]" />
              <h2 className="text-sm font-bold text-[#131921]">Platform Architecture</h2>
            </div>
            <ul className="mt-3 space-y-2 text-xs text-slate-600">
              <li className="flex justify-between">
                <span>Frontend Client</span>
                <span className="font-medium text-[#131921]">React 19 + Vite + Tailwind</span>
              </li>
              <li className="flex justify-between">
                <span>Backend API</span>
                <span className="font-medium text-[#131921]">FastAPI + SQLite</span>
              </li>
              <li className="flex justify-between">
                <span>Financial Calculations</span>
                <span className="font-medium text-[#131921]">Python Decimal Precision</span>
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
