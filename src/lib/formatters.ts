import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export function formatGBP(value: number | undefined | null): string {
  const num = Number(value ?? 0);
  if (Number.isNaN(num)) return '£0.00';
  return new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency: 'GBP',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatNumber(value: number | undefined | null): string {
  const num = Number(value ?? 0);
  if (Number.isNaN(num)) return '0';
  return new Intl.NumberFormat('en-GB').format(num);
}

export function formatUKDate(input: string | Date | undefined | null): string {
  if (!input) return '—';
  const d = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return String(input);
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(d);
}

export function formatUKDateTime(input: unknown): string {
  if (!input) return '—';
  let d: Date;
  if (typeof input === 'object' && input !== null && 'toDate' in input && typeof (input as { toDate: () => Date }).toDate === 'function') {
    d = (input as { toDate: () => Date }).toDate();
  } else if (typeof input === 'string' || typeof input === 'number') {
    d = new Date(input);
  } else if (input instanceof Date) {
    d = input;
  } else {
    return '—';
  }
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function exportToCSV(filename: string, headers: string[], rows: Array<Array<string | number | boolean>>) {
  const escapeCell = (cell: string | number | boolean) => {
    const str = String(cell ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvContent = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename.endsWith('.csv') ? filename : `${filename}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportToPDF(
  filename: string,
  reportTitle: string,
  subtitle: string,
  headers: string[],
  rows: Array<Array<string | number>>
) {
  const doc = new jsPDF({ orientation: headers.length > 6 ? 'landscape' : 'portrait' });
  // INHIRE PRODUCTS Midnight Navy & Champagne Gold Header
  doc.setFillColor(20, 38, 61);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 28, 'F');
  doc.setTextColor(198, 166, 107);
  doc.setFontSize(11);
  doc.text('INHIRE PRODUCTS — ELEVATE YOUR EVERYDAY WELLNESS', 14, 11);
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15);
  doc.text(reportTitle, 14, 21);

  doc.setTextColor(60, 70, 85);
  doc.setFontSize(9);
  doc.text(`${subtitle} · Generated ${formatUKDateTime(new Date())} (Europe/London)`, 14, 36);

  autoTable(doc, {
    startY: 42,
    head: [headers],
    body: rows.map((r) => r.map((c) => String(c ?? ''))),
    styles: { fontSize: 8.5, cellPadding: 3 },
    headStyles: { fillColor: [20, 38, 61], textColor: [255, 255, 255] },
    alternateRowStyles: { fillColor: [245, 241, 232] },
  });

  doc.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}
