export function formatCurrency(amount, currency = 'INR') {
  const numeric = Number(amount);
  if (Number.isNaN(numeric)) return '₹0.00';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(numeric);
}

export function formatCompactCurrency(amount) {
  const numeric = Number(amount);
  if (Number.isNaN(numeric)) return '₹0';
  if (numeric >= 100000) {
    return `₹${(numeric / 100000).toFixed(2)}L`;
  }
  if (numeric >= 1000) {
    return `₹${(numeric / 1000).toFixed(1)}k`;
  }
  return `₹${numeric.toFixed(0)}`;
}

export function formatDate(dateStr) {
  if (!dateStr) return 'Missing';
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

/**
 * Deterministic UI preview validator (mirrors backend Python Decimal rules).
 * Converts amounts to integer paise before arithmetic to avoid float drift.
 */
export function computeDeterministicValidation(invoice, allInvoices = []) {
  const toPaise = (val) => Math.round((Number(val) || 0) * 100);
  const fromPaise = (paise) => Number((paise / 100).toFixed(2));

  const subtotalP = toPaise(invoice.subtotal);
  const gstP = toPaise(invoice.gstAmount);
  const discountP = toPaise(invoice.discount || 0);
  const statedTotalP = toPaise(invoice.totalAmount);

  const lineItems = Array.isArray(invoice.lineItems) ? invoice.lineItems : [];
  let lineItemsSumP = 0;
  const lineMathMismatches = [];

  lineItems.forEach((item, idx) => {
    const qty = Number(item.qty ?? 1) || 1;
    const unitP = toPaise(item.unitPrice);
    const expectedLineP = Math.round(qty * unitP);
    const actualLineP = item.amount !== undefined && item.amount !== '' ? toPaise(item.amount) : expectedLineP;
    if (unitP > 0 && Math.abs(actualLineP - expectedLineP) > 100) {
      lineMathMismatches.push(
        `${item.description || `Row ${idx + 1}`}: ${qty} x ${formatCurrency(fromPaise(unitP))} = ${formatCurrency(fromPaise(expectedLineP))} (stated ${formatCurrency(fromPaise(actualLineP))})`
      );
    }
    lineItemsSumP += actualLineP;
  });

  const expectedGstP = Math.round((subtotalP * (Number(invoice.gstRate) || 0)) / 100);
  const expectedTotalP = subtotalP + gstP - discountP;

  const gstDiffP = gstP - expectedGstP;
  const totalDiffP = statedTotalP - expectedTotalP;
  const lineDiffP = lineItems.length > 0 ? subtotalP - lineItemsSumP : 0;

  const missingFields = [];
  if (!invoice.vendorName) missingFields.push('Vendor Name');
  if (!invoice.invoiceNumber) missingFields.push('Invoice Number');
  if (!invoice.invoiceDate) missingFields.push('Invoice Date');
  if (statedTotalP <= 0) missingFields.push('Total Amount');

  const isDuplicate = allInvoices.some(
    (other) =>
      other.id !== invoice.id &&
      other.invoiceNumber &&
      invoice.invoiceNumber &&
      other.invoiceNumber.trim().toLowerCase() === invoice.invoiceNumber.trim().toLowerCase() &&
      (other.vendorName || '').trim().toLowerCase() === (invoice.vendorName || '').trim().toLowerCase()
  );

  const totalOk = Math.abs(totalDiffP) <= 100;
  const gstOk = (Number(invoice.gstRate) === 0 && gstP === 0) || Math.abs(gstDiffP) <= 100;
  const lineMathOk = lineMathMismatches.length === 0;
  const lineSumOk = lineItems.length === 0 || subtotalP === 0 || Math.abs(lineDiffP) <= 100;

  const checks = [
    {
      id: 'subtotal-tax-total',
      label: 'Subtotal + GST - Discount = Total',
      passed: totalOk,
      severity: totalOk ? 'valid' : 'error',
      expected: fromPaise(expectedTotalP),
      actual: fromPaise(statedTotalP),
      difference: fromPaise(totalDiffP),
      detail: totalOk
        ? 'Invoice total matches deterministic sum within ₹1.00 rounding tolerance.'
        : `Stated total differs from calculated total (${formatCurrency(fromPaise(expectedTotalP))}) by ${formatCurrency(fromPaise(Math.abs(totalDiffP)))}.`,
    },
    {
      id: 'gst-rate-check',
      label: `GST Calculation (${invoice.gstRate ?? 0}% Rate)`,
      passed: gstOk,
      severity: gstOk ? 'valid' : 'error',
      expected: fromPaise(expectedGstP),
      actual: fromPaise(gstP),
      difference: fromPaise(gstDiffP),
      detail: gstOk
        ? `GST amount matches ${invoice.gstRate ?? 0}% of subtotal.`
        : `Expected GST of ${formatCurrency(fromPaise(expectedGstP))}, found ${formatCurrency(fromPaise(gstP))}.`,
    },
    {
      id: 'line-item-math',
      label: 'Quantity × Unit Price = Line Amount',
      passed: lineMathOk,
      severity: lineMathOk ? 'valid' : 'error',
      detail: lineMathOk
        ? 'All line item quantities and unit prices match line amounts.'
        : lineMathMismatches.join('; '),
    },
    {
      id: 'line-items-sum',
      label: 'Line Items Sum vs. Subtotal',
      passed: lineSumOk,
      severity: lineSumOk ? 'valid' : 'warning',
      detail: lineSumOk
        ? 'Line items sum matches invoice subtotal.'
        : `Line items sum (${formatCurrency(fromPaise(lineItemsSumP))}) differs from subtotal (${formatCurrency(fromPaise(subtotalP))}).`,
    },
    {
      id: 'required-fields',
      label: 'Required Metadata Completeness',
      passed: missingFields.length === 0,
      severity: missingFields.length === 0 ? 'valid' : missingFields.includes('Total Amount') ? 'error' : 'warning',
      missingFields,
      detail:
        missingFields.length === 0
          ? 'All mandatory vendor, invoice #, date, and total fields are present.'
          : `Missing fields: ${missingFields.join(', ')}.`,
    },
    {
      id: 'duplicate-check',
      label: 'Duplicate Invoice Detection',
      passed: !isDuplicate,
      severity: !isDuplicate ? 'valid' : 'error',
      detail: isDuplicate
        ? `Duplicate detected: ${invoice.invoiceNumber} from ${invoice.vendorName} already exists in history.`
        : 'No matching vendor + invoice number found in historical ledger.',
    },
  ];

  const errorCount = checks.filter((c) => c.severity === 'error').length;
  const warningCount = checks.filter((c) => c.severity === 'warning').length;
  const validationLevel = errorCount > 0 ? 'error' : warningCount > 0 ? 'warning' : 'valid';
  const hasDiscrepancy = checks.some((c) => !c.passed);

  return {
    validationLevel,
    errorCount,
    warningCount,
    checks,
    expectedTotal: fromPaise(expectedTotalP),
    expectedGst: fromPaise(expectedGstP),
    totalDifference: fromPaise(totalDiffP),
    gstDifference: fromPaise(gstDiffP),
    missingFields,
    isDuplicate,
    hasDiscrepancy,
  };
}
