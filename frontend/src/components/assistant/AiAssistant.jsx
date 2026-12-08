import { useEffect, useState } from 'react';
import { Bot, HelpCircle, Loader2, Send, User } from 'lucide-react';
import { invoiceService } from '../../services/api';

const SUGGESTED_PROMPTS = [
  'How much did I spend this month?',
  'Which category has the highest expenses?',
  'Show receipts above ₹1,000.',
  'Summarize my monthly expenses.',
  'Which vendors received the most payments?',
  "Compare this month's expenses with last month's.",
  'Show pending invoices.',
];

export function AiAssistant({ invoices }) {
  const [messages, setMessages] = useState([
    {
      id: 'msg-welcome',
      role: 'assistant',
      content:
        'Hello! I am your InvoicePilot AI Expense Assistant. Every financial total is calculated deterministically in Python Decimal from your saved database records before generating insights.',
    },
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [providerInfo, setProviderInfo] = useState(null);
  const [selectedProvider, setSelectedProvider] = useState('');

  useEffect(() => {
    let mounted = true;
    invoiceService
      .getAiProviders()
      .then((res) => {
        if (mounted) {
          setProviderInfo(res.data);
        }
      })
      .catch(() => {
        if (mounted) {
          setProviderInfo(null);
        }
      });
    return () => {
      mounted = false;
    };
  }, []);

  const providers = providerInfo?.providers || [];
  const activeProviderEntry = providers.find((p) =>
    selectedProvider ? p.name === selectedProvider : p.active
  );

  const handleSend = async (textToSend) => {
    const query = (textToSend ?? input).trim();
    if (!query || isLoading) return;

    const userMsg = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: query,
    };

    setMessages((prev) => [...prev, userMsg]);
    if (!textToSend) setInput('');
    setIsLoading(true);

    try {
      const res = await invoiceService.askFinancialAssistant(query, {
        provider: selectedProvider || undefined,
      });
      const data = res.data || {};
      const botMsg = {
        id: `a-${Date.now() + 1}`,
        role: 'assistant',
        content: data.answer || 'No response generated.',
        meta: data.provider ? `${data.provider} (${data.model || 'deterministic'})` : undefined,
      };
      setMessages((prev) => [...prev, botMsg]);
    } catch (error) {
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now() + 1}`,
          role: 'assistant',
          content:
            error.response?.data?.detail ||
            'Unable to query the expense assistant right now. Check backend connectivity.',
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-4">
      {/* Left: Suggested Prompts */}
      <div className="space-y-4 lg:col-span-1">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center gap-2 text-[#131921]">
            <HelpCircle className="h-4 w-4 text-[#FF9900]" />
            <h2 className="text-xs font-bold tracking-wider uppercase">
              Quick Expense Queries
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Answered from your saved SQLite records &amp; Python Decimal totals
          </p>
          <div className="mt-3 space-y-2">
            {SUGGESTED_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={isLoading}
                onClick={() => handleSend(prompt)}
                className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs font-medium text-[#131921] transition hover:border-[#FF9900] hover:bg-white disabled:opacity-60"
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Right: Chat Window */}
      <div className="flex h-[580px] flex-col overflow-hidden rounded-lg border border-slate-200 bg-white lg:col-span-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-[#232F3E] px-5 py-3 text-white">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-[#FF9900] text-[#131921]">
              <Bot className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sm font-bold text-white">
                InvoicePilot AI Expense Assistant
              </p>
              <p className="text-[11px] text-slate-300">
                Grounded in {invoices.length} saved database record{invoices.length === 1 ? '' : 's'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={selectedProvider}
              onChange={(e) => setSelectedProvider(e.target.value)}
              aria-label="Select AI provider"
              className="rounded border border-white/20 bg-[#131921] px-2.5 py-1 text-[11px] font-medium text-slate-200 focus:border-[#FF9900] focus:outline-none"
            >
              <option value="">
                Auto ({activeProviderEntry?.configured ? activeProviderEntry.label : 'Python Decimal'})
              </option>
              {providers.map((p) => (
                <option key={p.name} value={p.name} disabled={!p.configured}>
                  {p.label} {p.configured ? `(${p.model})` : '(Key not set)'}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto bg-[#F3F4F6]/40 p-5">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex items-start gap-3 ${
                msg.role === 'user' ? 'flex-row-reverse' : ''
              }`}
            >
              <div
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md border ${
                  msg.role === 'user'
                    ? 'border-[#131921] bg-[#131921] text-[#FF9900]'
                    : 'border-slate-200 bg-white text-[#232F3E]'
                }`}
              >
                {msg.role === 'user' ? <User className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
              </div>
              <div
                className={`max-w-[80%] whitespace-pre-line rounded-lg px-4 py-3 text-xs leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-[#232F3E] text-white'
                    : 'border border-slate-200 bg-white text-[#131921]'
                }`}
              >
                <div>{msg.content}</div>
                {msg.meta && (
                  <p className="mt-2 border-t border-slate-100 pt-1 text-[10px] text-slate-400">
                    Engine: {msg.meta}
                  </p>
                )}
              </div>
            </div>
          ))}
          {isLoading && (
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-[#FF9900]" />
              <span>Computing Python totals &amp; generating response...</span>
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="flex items-center gap-2 border-t border-slate-200 bg-white p-3.5"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask: How much did I spend this month? Show receipts above ₹1,000..."
            className="flex-1 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm text-[#131921] placeholder:text-slate-400 focus:border-[#FF9900] focus:outline-none"
          />
          <button
            type="submit"
            disabled={!input.trim() || isLoading}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#FF9900] px-4 py-2 text-xs font-bold text-[#131921] transition hover:bg-[#E68A00] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Send</span>
          </button>
        </form>
      </div>
    </div>
  );
}
