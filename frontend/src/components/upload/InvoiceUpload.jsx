import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileImage,
  FileText,
  Loader2,
  Play,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { invoiceService } from '../../services/api';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { StatusBadge } from '../common/StatusBadge';

const MAX_SIZE_MB = 15;
const ALLOWED_EXTENSIONS = ['.pdf', '.jpg', '.jpeg', '.png'];
const ALLOWED_MIME_TYPES = ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png'];

const PIPELINE_STEPS = [
  { id: 1, label: 'File Validation & Secure Intake', detail: 'Checking PDF/JPG/PNG format, size & magic bytes' },
  { id: 2, label: 'OCR / PDF Text Extraction', detail: 'Reading embedded text & receipt scan blocks' },
  { id: 3, label: 'AI Structured Extraction & Categorization', detail: 'Extracting vendor, items, GST & category without inventing fields' },
  { id: 4, label: 'Python Decimal Verification', detail: 'Checking math totals, missing fields & duplicates' },
];

function isSupportedReceiptFile(file) {
  const lowerName = (file.name || '').toLowerCase();
  const hasAllowedExt = ALLOWED_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
  const hasAllowedMime = !file.type || ALLOWED_MIME_TYPES.includes(file.type.toLowerCase());
  return hasAllowedExt && hasAllowedMime;
}

export function InvoiceUpload({
  invoices = [],
  onInvoicesProcessed,
  onOpenExtraction,
  onOpenSettings,
}) {
  const fileInputRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);
  const [queuedFiles, setQueuedFiles] = useState([]);
  const [errorMsg, setErrorMsg] = useState('');
  const [processing, setProcessing] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [currentStep, setCurrentStep] = useState(0);
  const [processedResults, setProcessedResults] = useState([]);
  const [batchErrors, setBatchErrors] = useState([]);
  const [provider, setProvider] = useState('');
  const [providers, setProviders] = useState([]);

  useEffect(() => {
    let mounted = true;
    invoiceService
      .getAiProviders()
      .then((res) => {
        if (mounted) {
          setProviders(res.data?.providers || []);
        }
      })
      .catch(() => {
        if (mounted) setProviders([]);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const addFilesToQueue = (fileList) => {
    setErrorMsg('');
    setBatchErrors([]);
    const incoming = Array.from(fileList || []);
    if (incoming.length === 0) return;

    const rejected = [];
    const accepted = [];

    incoming.forEach((file) => {
      if (!isSupportedReceiptFile(file)) {
        rejected.push(`${file.name}: unsupported format (use PDF, JPG, or PNG)`);
        return;
      }
      if (file.size === 0) {
        rejected.push(`${file.name}: file is empty`);
        return;
      }
      if (file.size > MAX_SIZE_MB * 1024 * 1024) {
        rejected.push(`${file.name}: exceeds ${MAX_SIZE_MB} MB limit`);
        return;
      }
      const previewUrl = file.type.startsWith('image/') ? URL.createObjectURL(file) : null;
      accepted.push({
        id: `${file.name}-${file.size}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        file,
        previewUrl,
      });
    });

    if (rejected.length > 0) {
      setErrorMsg(rejected.join(' • '));
    }

    if (accepted.length > 0) {
      setQueuedFiles((prev) => [...prev, ...accepted].slice(0, 20));
    }
  };

  const removeQueuedFile = (id) => {
    setQueuedFiles((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((item) => item.id !== id);
    });
  };

  const clearQueue = () => {
    queuedFiles.forEach((item) => {
      if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
    });
    setQueuedFiles([]);
    setErrorMsg('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const startProcessing = async () => {
    if (queuedFiles.length === 0 || processing) return;

    setProcessing(true);
    setErrorMsg('');
    setBatchErrors([]);
    setProcessedResults([]);
    setUploadProgress(0);
    setCurrentStep(1);

    const stepTimer1 = setTimeout(() => setCurrentStep(2), 400);
    const stepTimer2 = setTimeout(() => setCurrentStep(3), 1000);

    try {
      const rawFiles = queuedFiles.map((q) => q.file);
      const response = await invoiceService.processReceipts(
        rawFiles,
        { provider: provider || undefined },
        (percent) => {
          setUploadProgress(percent);
          if (percent >= 100) {
            setCurrentStep((prev) => Math.max(prev, 2));
          }
        }
      );

      clearTimeout(stepTimer1);
      clearTimeout(stepTimer2);
      setCurrentStep(4);

      const savedInvoices = response.data?.invoices || [];
      const errors = response.data?.errors || [];
      setProcessedResults(savedInvoices);
      setBatchErrors(errors);

      if (savedInvoices.length > 0) {
        onInvoicesProcessed(savedInvoices);
        clearQueue();
      }
      setCurrentStep(5);
    } catch (error) {
      clearTimeout(stepTimer1);
      clearTimeout(stepTimer2);
      setCurrentStep(0);
      setErrorMsg(
        error.response?.data?.detail || 'Upload or OCR extraction failed. Check file format and backend status.'
      );
    } finally {
      setProcessing(false);
    }
  };

  const configuredProviders = providers.filter((p) => p.configured);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-5">
        {/* Left: Multi-file Drag & Drop Zone */}
        <div className="space-y-5 lg:col-span-3">
          <div className="rounded-lg border border-slate-200 bg-white p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h1 className="text-base font-bold text-[#131921]">
                  Upload Invoices &amp; Receipts
                </h1>
                <p className="text-xs text-slate-500">
                  PDF invoices, receipt screenshots, JPG &amp; PNG images (multiple files, up to {MAX_SIZE_MB} MB each)
                </p>
              </div>

              <div className="flex items-center gap-2">
                <label className="text-[11px] font-semibold text-slate-500">AI Engine:</label>
                <select
                  value={provider}
                  onChange={(e) => setProvider(e.target.value)}
                  disabled={processing}
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-[#131921] focus:border-[#FF9900] focus:outline-none"
                >
                  <option value="">Auto ({configuredProviders.length > 0 ? 'Configured AI' : 'OCR Parser'})</option>
                  {providers.map((p) => (
                    <option key={p.name} value={p.name} disabled={!p.configured}>
                      {p.label} {p.configured ? `(${p.model})` : '(Key not set)'}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Drop Area */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                addFilesToQueue(e.dataTransfer.files);
              }}
              onClick={() => !processing && fileInputRef.current?.click()}
              className={`group relative flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed p-8 text-center transition-colors ${
                isDragging
                  ? 'border-[#FF9900] bg-amber-50/40'
                  : 'border-slate-300 bg-[#F3F4F6]/60 hover:border-[#232F3E] hover:bg-slate-50'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                onChange={(e) => {
                  addFilesToQueue(e.target.files);
                  e.target.value = '';
                }}
                className="hidden"
              />
              <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-[#232F3E] text-white">
                <UploadCloud className="h-6 w-6" />
              </div>
              <p className="mt-3.5 text-sm font-semibold text-[#131921]">
                Drag &amp; drop one or more receipts here, or{' '}
                <span className="text-[#B45309] underline">browse files</span>
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Accepted formats: PDF, JPG, JPEG, PNG • Files are validated, OCR-scanned, and saved for review
              </p>
            </div>

            {/* Error Banner */}
            {providers.length > 0 && !providers.some((p) => p.configured) && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-950">
                <span>
                  <span className="font-bold">Gemini API key not configured yet.</span> Add your key in Settings to extract receipt photos and scanned PDFs directly with Gemini Vision.
                </span>
                {onOpenSettings && (
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="rounded bg-[#232F3E] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#131921]"
                  >
                    Configure Gemini Key
                  </button>
                )}
              </div>
            )}

            {errorMsg && (
              <div className="mt-4 flex items-start gap-2 rounded-md border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Queued Files List */}
            {queuedFiles.length > 0 && (
              <div className="mt-5 space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-[#131921]">
                    Queued Files ({queuedFiles.length})
                  </p>
                  {!processing && (
                    <button
                      type="button"
                      onClick={clearQueue}
                      className="text-xs font-medium text-slate-500 hover:text-rose-700"
                    >
                      Clear all
                    </button>
                  )}
                </div>

                <div className="max-h-72 space-y-2.5 overflow-y-auto">
                  {queuedFiles.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 rounded-md border border-slate-200 bg-white p-2.5"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        {item.previewUrl ? (
                          <img
                            src={item.previewUrl}
                            alt={item.file.name}
                            className="h-10 w-10 shrink-0 rounded border border-slate-200 object-cover"
                          />
                        ) : (
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded border border-slate-200 bg-slate-50 text-[#232F3E]">
                            {item.file.type.startsWith('image/') ? (
                              <FileImage className="h-5 w-5" />
                            ) : (
                              <FileText className="h-5 w-5" />
                            )}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-[#131921]">
                            {item.file.name}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {(item.file.size / 1024).toFixed(1)} KB • {item.file.type || 'PDF'}
                          </p>
                        </div>
                      </div>

                      {!processing && (
                        <button
                          type="button"
                          onClick={() => removeQueuedFile(item.id)}
                          className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          aria-label={`Remove ${item.file.name}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                {/* Real Upload Progress Bar */}
                {processing && (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between text-[11px] font-medium text-slate-600">
                      <span>Uploading &amp; running OCR + AI extraction...</span>
                      <span className="tabular-nums">{uploadProgress}%</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                      <div
                        className="h-full rounded-full bg-[#FF9900] transition-all duration-200"
                        style={{ width: `${uploadProgress}%` }}
                      />
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={processing}
                    onClick={startProcessing}
                    className="inline-flex items-center gap-2 rounded-md bg-[#FF9900] px-4 py-2 text-xs font-bold text-[#131921] transition hover:bg-[#E68A00] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {processing ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Processing {queuedFiles.length} file(s)...
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5 fill-current" />
                        Upload, OCR &amp; Extract ({queuedFiles.length})
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right: Processing Pipeline Status */}
        <div className="space-y-5 lg:col-span-2">
          <div className="rounded-lg border border-slate-200 bg-white p-5">
            <div className="border-b border-slate-100 pb-3">
              <h2 className="text-sm font-bold text-[#131921]">
                Extraction Pipeline Status
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Real OCR ingestion, AI structuring, and Python Decimal validation
              </p>
            </div>

            <div className="mt-4 space-y-3">
              {PIPELINE_STEPS.map((step) => {
                const isDone = currentStep > step.id;
                const isActive = processing && currentStep === step.id;

                return (
                  <div
                    key={step.id}
                    className={`flex items-start gap-3 rounded-md border p-3 transition-colors ${
                      isDone
                        ? 'border-emerald-200 bg-emerald-50/60'
                        : isActive
                          ? 'border-[#FF9900] bg-amber-50/50'
                          : 'border-slate-200 bg-slate-50/60'
                    }`}
                  >
                    <div className="mt-0.5 shrink-0">
                      {isDone ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      ) : isActive ? (
                        <Loader2 className="h-4 w-4 animate-spin text-[#B45309]" />
                      ) : (
                        <span className="flex h-4 w-4 items-center justify-center rounded-full border border-slate-300 bg-white text-[10px] font-bold text-slate-500">
                          {step.id}
                        </span>
                      )}
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-[#131921]">{step.label}</p>
                      <p className="mt-0.5 text-[11px] text-slate-500">{step.detail}</p>
                    </div>
                  </div>
                );
              })}
            </div>

            {batchErrors.length > 0 && (
              <div className="mt-4 rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                <p className="font-bold">Some files could not be processed:</p>
                <ul className="mt-1 list-disc pl-4">
                  {batchErrors.map((err, idx) => (
                    <li key={idx}>
                      {err.fileName}: {err.detail}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {processedResults.length > 0 && (
              <div className="mt-4 rounded-md border border-emerald-200 bg-emerald-50 p-4">
                <div className="flex items-center gap-2 text-emerald-800">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <p className="text-xs font-bold">
                    Extracted {processedResults.length} Receipt{processedResults.length > 1 ? 's' : ''}
                  </p>
                </div>
                <div className="mt-2 space-y-2">
                  {processedResults.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 rounded border border-emerald-200 bg-white px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-[#131921]">
                          {item.vendorName || item.fileName}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {item.invoiceNumber || 'Missing Inv #'} • {formatCurrency(item.totalAmount)} • {item.extractionSource}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenExtraction(item)}
                        className="shrink-0 rounded bg-[#232F3E] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#131921]"
                      >
                        Review &amp; Confirm
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Upload History */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-[#232F3E]" />
            <div>
              <h2 className="text-sm font-bold text-[#131921]">Upload History</h2>
              <p className="text-xs text-slate-500">
                All files stored in your private SQLite workspace ({invoices.length} total)
              </p>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
              <tr>
                <th className="px-5 py-2.5">File Name</th>
                <th className="px-5 py-2.5">Vendor</th>
                <th className="px-5 py-2.5">Date</th>
                <th className="px-5 py-2.5">Size</th>
                <th className="px-5 py-2.5">Extraction</th>
                <th className="px-5 py-2.5 text-right">Total</th>
                <th className="px-5 py-2.5">Status</th>
                <th className="px-5 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {invoices.slice(0, 10).map((inv) => (
                <tr key={inv.id} className="hover:bg-slate-50">
                  <td className="px-5 py-3 text-xs font-medium text-[#131921]">
                    {inv.fileName}
                  </td>
                  <td className="px-5 py-3 text-xs text-slate-700">
                    {inv.vendorName || <span className="text-amber-700">Needs review</span>}
                  </td>
                  <td className="px-5 py-3 text-xs text-slate-600">
                    {formatDate(inv.invoiceDate)}
                  </td>
                  <td className="px-5 py-3 text-xs tabular-nums text-slate-500">
                    {inv.fileSize ? `${(inv.fileSize / 1024).toFixed(1)} KB` : '—'}
                  </td>
                  <td className="px-5 py-3 text-[11px] text-slate-500">
                    {inv.extractionSource || 'manual'}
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
                      onClick={() => onOpenExtraction(inv)}
                      className="rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#131921] hover:border-[#FF9900]"
                    >
                      {inv.confirmedByUser ? 'Edit' : 'Review & Confirm'}
                    </button>
                  </td>
                </tr>
              ))}
              {invoices.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-5 py-8 text-center text-xs text-slate-500">
                    No receipts uploaded yet. Drop a PDF, JPG, or PNG above to start.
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
