import { useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  Check,
  Code2,
  Copy,
  ExternalLink,
  FileScan,
  FileText,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import { invoiceService } from '../../services/api';
import { EXPENSE_CATEGORIES, PAYMENT_METHODS } from '../../utils/constants';
import { computeDeterministicValidation, formatCurrency } from '../../utils/formatters';
import { InvoiceSummaryCard } from '../common/InvoiceSummaryCard';
import { StatusBadge } from '../common/StatusBadge';

export function InvoiceExtractionView({
  invoices,
  selectedInvoice,
  onSelectInvoice,
  onUpdateInvoice,
  onSummaryUpdated,
}) {
  const activeInvoice = selectedInvoice || invoices[0];
  const [formState, setFormState] = useState(() => ({
    ...(activeInvoice || {}),
    lineItems: Array.isArray(activeInvoice?.lineItems) ? activeInvoice.lineItems : [],
  }));
  const [confirmed, setConfirmed] = useState(Boolean(activeInvoice?.confirmedByUser));
  const [confirmError, setConfirmError] = useState('');
  const [copiedJson, setCopiedJson] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  if (!activeInvoice) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
        No invoices available for extraction review. Upload a receipt or invoice first.
      </div>
    );
  }

  const lineItems = Array.isArray(formState.lineItems) ? formState.lineItems : [];
  const validation = computeDeterministicValidation(formState, invoices);
  const uncertainFields = Array.isArray(formState.uncertainFields) ? formState.uncertainFields : [];

  const structuredJson = {
    vendor_name: formState.vendorName || null,
    vendor_address: formState.vendorAddress || null,
    vendor_gstin: formState.gstin || null,
    invoice_number: formState.invoiceNumber || null,
    invoice_date: formState.invoiceDate || null,
    due_date: formState.dueDate || null,
    payment_method: formState.paymentMethod || null,
    category: formState.category || 'Other',
    currency: 'INR',
    subtotal: Number(formState.subtotal || 0),
    gst_rate_percent: Number(formState.gstRate || 0),
    gst_amount: Number(formState.gstAmount || 0),
    discount: Number(formState.discount || 0),
    total_amount: Number(formState.totalAmount || 0),
    confirmed_by_user: confirmed,
    line_items: lineItems,
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(structuredJson, null, 2));
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 1800);
    } catch {
      // Clipboard fallback ignored cleanly
    }
  };

  const handleLineItemChange = (index, field, rawValue) => {
    const nextItems = lineItems.map((item, idx) => {
      if (idx !== index) return item;
      const updated = { ...item, [field]: rawValue };
      if (field === 'qty' || field === 'unitPrice') {
        const q = Number(field === 'qty' ? rawValue : updated.qty) || 0;
        const p = Number(field === 'unitPrice' ? rawValue : updated.unitPrice) || 0;
        updated.amount = Number((q * p).toFixed(2));
      }
      return updated;
    });
    setFormState({ ...formState, lineItems: nextItems });
  };

  const handleAddLineItem = () => {
    setFormState({
      ...formState,
      lineItems: [...lineItems, { description: '', qty: 1, unitPrice: 0, amount: 0 }],
    });
  };

  const handleRemoveLineItem = (index) => {
    setFormState({
      ...formState,
      lineItems: lineItems.filter((_, idx) => idx !== index),
    });
  };

  const handleRecalculateFromLines = () => {
    const lineSum = lineItems.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
    const rate = Number(formState.gstRate || 0);
    const gstAmt = Number(((lineSum * rate) / 100).toFixed(2));
    const disc = Number(formState.discount || 0);
    const total = Number((lineSum + gstAmt - disc).toFixed(2));
    setFormState({
      ...formState,
      subtotal: Number(lineSum.toFixed(2)),
      gstAmount: gstAmt,
      totalAmount: total,
    });
  };

  const handleOpenOriginalFile = async () => {
    try {
      const response = await invoiceService.downloadInvoiceFile(activeInvoice.id);
      const blobUrl = URL.createObjectURL(response.data);
      window.open(blobUrl, '_blank', 'noopener,noreferrer');
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
    } catch {
      setConfirmError('Could not load original receipt file.');
    }
  };

  const handleSaveChanges = async (e) => {
    e.preventDefault();
    setConfirmError('');
    if (!confirmed) {
      setConfirmError('Please confirm that you reviewed the extracted values before saving.');
      return;
    }

    const cleanedItems = lineItems
      .filter((item) => String(item.description || '').trim())
      .map((item) => ({
        description: String(item.description).trim(),
        qty: Number(item.qty || 1),
        unitPrice: Number(item.unitPrice || 0),
        amount: Number(item.amount || 0),
      }));

    await onUpdateInvoice({
      ...formState,
      lineItems: cleanedItems,
      subtotal: Number(formState.subtotal || 0),
      gstRate: Number(formState.gstRate || 0),
      gstAmount: Number(formState.gstAmount || 0),
      discount: Number(formState.discount || 0),
      totalAmount: Number(formState.totalAmount || 0),
      confirmedByUser: true,
      humanReviewed: true,
      uncertainFields: [],
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2200);
  };

  const isFieldUncertain = (field) => uncertainFields.includes(field);

  return (
    <div className="space-y-4">
      {/* Invoice Selector Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-5 py-3.5">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-md bg-[#232F3E] text-white">
            <FileScan className="h-4.5 w-4.5" />
          </div>
          <div>
            <p className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
              Active Receipt / Invoice
            </p>
            <select
              value={activeInvoice.id}
              onChange={(e) => {
                const found = invoices.find((inv) => inv.id === e.target.value);
                if (found) onSelectInvoice(found);
              }}
              className="mt-0.5 rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1 text-sm font-semibold text-[#131921] focus:border-[#FF9900] focus:outline-none"
            >
              {invoices.map((inv) => (
                <option key={inv.id} value={inv.id}>
                  {inv.invoiceNumber || inv.fileName} — {inv.vendorName || 'Unidentified Vendor'}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleOpenOriginalFile}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-[#131921] hover:border-[#FF9900]"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            View Original File
          </button>
          <span className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-[#131921]">
            Confidence: {Math.round((activeInvoice.confidenceScore || 0.7) * 100)}%
          </span>
          <StatusBadge status={activeInvoice.status} />
        </div>
      </div>

      {/* Uncertain / Discrepancy Notice */}
      {(uncertainFields.length > 0 || validation.hasDiscrepancy) && (
        <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 border-l-4 border-l-[#FF9900] bg-amber-50/70 px-4 py-3 text-xs text-amber-950">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" />
          <div>
            {uncertainFields.length > 0 && (
              <p>
                <span className="font-bold">Missing or uncertain OCR fields:</span>{' '}
                {uncertainFields.join(', ')}. Please verify against the original receipt.
              </p>
            )}
            {validation.hasDiscrepancy && (
              <p className="mt-0.5">
                <span className="font-bold">Validation alert:</span> Expected total{' '}
                {formatCurrency(validation.expectedTotal)} vs. stated{' '}
                {formatCurrency(formState.totalAmount)}.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Split Layout: Editable Fields & Line Items Table + JSON & OCR Snippet */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <form
          onSubmit={handleSaveChanges}
          className="space-y-4 rounded-lg border border-slate-200 bg-white p-5 xl:col-span-8"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-bold text-[#131921]">
                Review &amp; Edit Extracted Data
              </h2>
              <p className="text-xs text-slate-500">
                Correct vendor details, line items, GST, and payment method before confirming
              </p>
            </div>
            {savedNotice && (
              <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                <Check className="h-3.5 w-3.5" />
                Confirmed &amp; Saved
              </span>
            )}
          </div>

          {/* Header Metadata */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-600">
                Shop / Vendor Name {isFieldUncertain('vendorName') && <span className="text-amber-700">(Verify)</span>}
              </label>
              <input
                type="text"
                value={formState.vendorName || ''}
                placeholder="Enter vendor name"
                onChange={(e) => setFormState({ ...formState, vendorName: e.target.value })}
                className={`mt-1 w-full rounded-md border px-3 py-2 text-sm text-[#131921] focus:border-[#FF9900] focus:outline-none ${
                  isFieldUncertain('vendorName') ? 'border-amber-400 bg-amber-50/40' : 'border-slate-300'
                }`}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600">
                Vendor GSTIN
              </label>
              <input
                type="text"
                value={formState.gstin || ''}
                placeholder="e.g. 27AABCA8921F1Z4"
                onChange={(e) => setFormState({ ...formState, gstin: e.target.value.toUpperCase() })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm text-[#131921] focus:border-[#FF9900] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-3">
              <label className="block text-xs font-semibold text-slate-600">
                Vendor Address
              </label>
              <input
                type="text"
                value={formState.vendorAddress || ''}
                placeholder="Registered vendor address (optional)"
                onChange={(e) => setFormState({ ...formState, vendorAddress: e.target.value })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-[#131921] focus:border-[#FF9900] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600">
                Invoice Number {isFieldUncertain('invoiceNumber') && <span className="text-amber-700">(Verify)</span>}
              </label>
              <input
                type="text"
                value={formState.invoiceNumber || ''}
                placeholder="Missing"
                onChange={(e) => setFormState({ ...formState, invoiceNumber: e.target.value })}
                className={`mt-1 w-full rounded-md border px-3 py-2 font-mono text-sm text-[#131921] focus:border-[#FF9900] focus:outline-none ${
                  isFieldUncertain('invoiceNumber') ? 'border-amber-400 bg-amber-50/40' : 'border-slate-300'
                }`}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600">
                Expense Category
              </label>
              <select
                value={EXPENSE_CATEGORIES.includes(formState.category) ? formState.category : 'Other'}
                onChange={(e) => setFormState({ ...formState, category: e.target.value })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-[#131921] focus:border-[#FF9900] focus:outline-none"
              >
                {EXPENSE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600">
                Payment Method
              </label>
              <select
                value={formState.paymentMethod || ''}
                onChange={(e) => setFormState({ ...formState, paymentMethod: e.target.value })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-[#131921] focus:border-[#FF9900] focus:outline-none"
              >
                <option value="">Not specified</option>
                {PAYMENT_METHODS.map((pm) => (
                  <option key={pm} value={pm}>
                    {pm}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600">
                Invoice Date {isFieldUncertain('invoiceDate') && <span className="text-amber-700">(Verify)</span>}
              </label>
              <input
                type="date"
                value={formState.invoiceDate || ''}
                onChange={(e) => setFormState({ ...formState, invoiceDate: e.target.value })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-[#131921] focus:border-[#FF9900] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600">
                Due Date
              </label>
              <input
                type="date"
                value={formState.dueDate || ''}
                onChange={(e) => setFormState({ ...formState, dueDate: e.target.value })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-[#131921] focus:border-[#FF9900] focus:outline-none"
              />
            </div>
          </div>

          {/* Editable Line Items Table */}
          <div className="space-y-2 border-t border-slate-100 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold tracking-wider text-slate-700 uppercase">
                  Editable Line Items
                </h3>
                <p className="text-[11px] text-slate-500">
                  Edit product names, quantities, and unit prices
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleRecalculateFromLines}
                  className="inline-flex items-center gap-1 rounded border border-slate-300 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-[#131921] hover:border-[#FF9900]"
                >
                  <Calculator className="h-3 w-3" />
                  Recalculate Totals
                </button>
                <button
                  type="button"
                  onClick={handleAddLineItem}
                  className="inline-flex items-center gap-1 rounded bg-[#232F3E] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#131921]"
                >
                  <Plus className="h-3 w-3" />
                  Add Item
                </button>
              </div>
            </div>

            <div className="overflow-x-auto rounded-md border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-500 uppercase">
                  <tr>
                    <th className="px-3 py-2">Product / Service</th>
                    <th className="w-20 px-3 py-2 text-right">Qty</th>
                    <th className="w-28 px-3 py-2 text-right">Unit Price (₹)</th>
                    <th className="w-28 px-3 py-2 text-right">Amount (₹)</th>
                    <th className="w-10 px-2 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {lineItems.map((item, idx) => (
                    <tr key={idx}>
                      <td className="px-2 py-1.5">
                        <input
                          type="text"
                          value={item.description || ''}
                          placeholder="Item description"
                          onChange={(e) => handleLineItemChange(idx, 'description', e.target.value)}
                          className="w-full rounded border border-slate-200 px-2 py-1 text-xs text-[#131921] focus:border-[#FF9900] focus:outline-none"
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={item.qty ?? 1}
                          onChange={(e) => handleLineItemChange(idx, 'qty', e.target.value)}
                          className="w-full rounded border border-slate-200 px-2 py-1 text-right text-xs tabular-nums focus:border-[#FF9900] focus:outline-none"
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={item.unitPrice ?? 0}
                          onChange={(e) => handleLineItemChange(idx, 'unitPrice', e.target.value)}
                          className="w-full rounded border border-slate-200 px-2 py-1 text-right text-xs tabular-nums focus:border-[#FF9900] focus:outline-none"
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={item.amount ?? 0}
                          onChange={(e) => handleLineItemChange(idx, 'amount', e.target.value)}
                          className="w-full rounded border border-slate-200 px-2 py-1 text-right text-xs font-semibold tabular-nums focus:border-[#FF9900] focus:outline-none"
                        />
                      </td>
                      <td className="px-2 py-1.5 text-center">
                        <button
                          type="button"
                          onClick={() => handleRemoveLineItem(idx)}
                          className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          aria-label="Remove line item"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {lineItems.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-3 py-4 text-center text-xs text-slate-500">
                        No line items extracted. Click &ldquo;Add Item&rdquo; to enter items manually.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Numeric Financial Fields */}
          <div className="grid grid-cols-2 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-5">
            <div>
              <label className="block text-xs font-semibold text-slate-600">Subtotal (₹)</label>
              <input
                type="number"
                step="0.01"
                value={formState.subtotal ?? 0}
                onChange={(e) => setFormState({ ...formState, subtotal: e.target.value })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm tabular-nums text-[#131921] focus:border-[#FF9900] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600">GST (%)</label>
              <input
                type="number"
                step="0.5"
                value={formState.gstRate ?? 0}
                onChange={(e) => setFormState({ ...formState, gstRate: e.target.value })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm tabular-nums text-[#131921] focus:border-[#FF9900] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600">GST Amount (₹)</label>
              <input
                type="number"
                step="0.01"
                value={formState.gstAmount ?? 0}
                onChange={(e) => setFormState({ ...formState, gstAmount: e.target.value })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm tabular-nums text-[#131921] focus:border-[#FF9900] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600">Discount (₹)</label>
              <input
                type="number"
                step="0.01"
                value={formState.discount ?? 0}
                onChange={(e) => setFormState({ ...formState, discount: e.target.value })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm tabular-nums text-[#131921] focus:border-[#FF9900] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600">Total Amount (₹)</label>
              <input
                type="number"
                step="0.01"
                value={formState.totalAmount ?? 0}
                onChange={(e) => setFormState({ ...formState, totalAmount: e.target.value })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-bold tabular-nums text-[#131921] focus:border-[#FF9900] focus:outline-none"
              />
            </div>
          </div>

          {/* Explicit Confirmation Gate */}
          <div className="space-y-3 border-t border-slate-100 pt-3">
            <label className="flex cursor-pointer items-start gap-2.5 rounded-md border border-slate-200 bg-slate-50 p-3 text-xs text-[#131921]">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => {
                  setConfirmed(e.target.checked);
                  setConfirmError('');
                }}
                className="mt-0.5 h-4 w-4 accent-[#232F3E]"
              />
              <span>
                <span className="font-semibold">Human Review Confirmation:</span> I have verified vendor details, line items, GST, and total amount ({formatCurrency(formState.totalAmount)}) against the source receipt.
              </span>
            </label>

            {confirmError && (
              <p className="text-xs font-semibold text-rose-700">{confirmError}</p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-500">
                Expected Deterministic Total:{' '}
                <span className="font-bold text-[#131921] tabular-nums">
                  {formatCurrency(validation.expectedTotal)}
                </span>
              </p>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-md bg-[#FF9900] px-4 py-2 text-xs font-bold text-[#131921] transition hover:bg-[#E68A00]"
              >
                <Save className="h-3.5 w-3.5" />
                Confirm &amp; Save Verified Data
              </button>
            </div>
          </div>
        </form>

        {/* Right: JSON Payload + Raw OCR */}
        <div className="space-y-4 xl:col-span-4">
          <div className="rounded-lg border border-slate-200 bg-[#131921] p-5 text-slate-100">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Code2 className="h-4 w-4 text-[#FF9900]" />
                <h3 className="text-xs font-bold tracking-wider text-slate-200 uppercase">
                  Structured JSON Output
                </h3>
              </div>
              <button
                type="button"
                onClick={handleCopyJson}
                className="inline-flex items-center gap-1 rounded bg-[#232F3E] px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-white/15"
              >
                {copiedJson ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    Copy JSON
                  </>
                )}
              </button>
            </div>
            <pre className="max-h-72 overflow-auto rounded-md bg-[#0b0f14] p-3.5 font-mono text-xs leading-relaxed text-slate-200">
              {JSON.stringify(structuredJson, null, 2)}
            </pre>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-5">
            <div className="mb-2 flex items-center gap-2">
              <FileText className="h-4 w-4 text-[#232F3E]" />
              <h3 className="text-xs font-bold tracking-wider text-slate-600 uppercase">
                OCR Extracted Text
              </h3>
            </div>
            <pre className="max-h-60 overflow-auto whitespace-pre-wrap rounded-md border border-slate-200 bg-slate-50 p-3.5 font-mono text-xs leading-relaxed text-slate-700">
              {activeInvoice.ocrText || activeInvoice.ocrSnippet || 'No raw OCR text captured.'}
            </pre>
          </div>

          <InvoiceSummaryCard invoice={activeInvoice} onSummaryUpdated={onSummaryUpdated} />
        </div>
      </div>
    </div>
  );
}
