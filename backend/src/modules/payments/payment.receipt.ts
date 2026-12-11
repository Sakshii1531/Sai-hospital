import PDFDocument from 'pdfkit';

import { formatHospitalDate, hospitalTimeOf } from '../../core/time/hospital-time.js';
import { branchService } from '../branches/index.js';
import { settingsService } from '../settings/index.js';
import { userService } from '../users/index.js';
import { invoiceDetails, type InvoiceDetails } from './payables.js';
import type { PaymentDto } from './payment.validators.js';

const PURPOSE_LABEL: Record<PaymentDto['purpose'], string> = {
  appointment: 'Doctor consultation',
  membership: 'Membership plan',
  lab_order: 'Lab tests',
  home_collection: 'Lab tests (home sample collection)',
  combined: 'Doctor consultation and lab tests',
};

const METHOD_LABEL: Record<PaymentDto['method'], string> = {
  online: 'Online (UPI / card / net banking)',
  cash: 'Cash',
  card: 'Card',
  upi: 'UPI',
};

const STATUS_LABEL: Record<PaymentDto['status'], string> = {
  paid: 'PAID',
  refund_due: 'PAID · REFUND DUE',
  pending: 'NOT PAID',
  failed: 'FAILED',
};

/** Only paid payments have a receipt. */
export const hasReceipt = (p: PaymentDto) => p.status === 'paid' || p.status === 'refund_due';

// The PDF's built-in fonts have no ₹ sign, so amounts print as "Rs. 1,200".
const rupees = (amount: number) => `Rs. ${amount.toLocaleString('en-IN')}`;

const INK = '#0f172a';
const MUTED = '#64748b';
const LINE = '#e2e8f0';
const BRAND = '#0f766e';

const ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve',
  'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function belowHundred(n: number) {
  return n < 20 ? ONES[n]! : `${TENS[Math.floor(n / 10)]!}${n % 10 ? ` ${ONES[n % 10]!}` : ''}`;
}

/** 1250 → "One Thousand Two Hundred Fifty", in the Indian system (lakh, crore). */
export function amountInWords(amount: number): string {
  if (amount === 0) return 'Zero';
  const parts: string[] = [];
  let n = Math.floor(amount);
  for (const [size, name] of [
    [10_000_000, 'Crore'],
    [100_000, 'Lakh'],
    [1000, 'Thousand'],
    [100, 'Hundred'],
  ] as const) {
    const count = Math.floor(n / size);
    if (count) parts.push(`${size === 10_000_000 ? amountInWords(count) : belowHundred(count)} ${name}`);
    n %= size;
  }
  if (n) parts.push(belowHundred(n));
  return parts.join(' ');
}

/** Everything an invoice prints that is not on the payment itself. */
export interface InvoiceContext {
  hospitalName: string;
  /** Under the hospital name: branch address, branch phone, helpline. */
  lines: string[];
  billTo: InvoiceDetails['billTo'] & { email?: string };
  facts: [string, string][];
  items: InvoiceDetails['items'];
  adjustments: InvoiceDetails['adjustments'];
}

/** Hospital, billed-to person and line items for a payment's invoice. */
export async function invoiceContext(p: PaymentDto): Promise<InvoiceContext> {
  const [settings, details, account] = await Promise.all([
    settingsService.get(),
    invoiceDetails(p.purpose, p.referenceId).catch(() => null),
    userService.getById(p.patient.id).catch(() => null),
  ]);
  const lines: string[] = [];
  if (p.branch) {
    const branch = await branchService.getById(p.branch.id).catch(() => null);
    if (branch) {
      lines.push(`${branch.name}, ${branch.address}, ${branch.city}`);
      if (branch.phone) lines.push(`Branch phone: ${branch.phone}`);
    }
  }
  const contact = [settings.supportPhone && `Helpline: ${settings.supportPhone}`, settings.supportEmail]
    .filter(Boolean)
    .join('  ·  ');
  if (contact) lines.push(contact);

  // The lines must add up to what was paid; otherwise print the payment as one line.
  const itemised =
    details &&
    details.items.length > 0 &&
    details.items.reduce((sum, i) => sum + i.amount, 0) + details.adjustments.reduce((sum, a) => sum + a.amount, 0) ===
      p.amount;

  return {
    hospitalName: settings.hospitalName,
    lines,
    billTo: {
      name: details?.billTo.name || p.patient.name || '—',
      ...((details?.billTo.phone ?? account?.phone) && { phone: details?.billTo.phone ?? account?.phone }),
      ...(details?.billTo.address && { address: details.billTo.address }),
      ...(p.patient.email && { email: p.patient.email }),
    },
    facts: details?.facts ?? [],
    items: itemised ? details.items : [{ description: PURPOSE_LABEL[p.purpose], detail: p.description, amount: p.amount }],
    adjustments: itemised ? details.adjustments : [],
  };
}

/** A one-page A4 invoice for a paid payment (patient copy). */
export function renderReceiptPdf(p: PaymentDto, inv: InvoiceContext): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    margin: 50,
    info: { Title: `Invoice ${p.receiptNo}`, Author: inv.hospitalName },
  });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  const right = left + width;
  const rule = (y: number, color = LINE) => doc.moveTo(left, y).lineTo(right, y).strokeColor(color).lineWidth(1).stroke();

  // Header: hospital on the left, INVOICE and status on the right.
  doc.rect(0, 0, doc.page.width, 6).fill(BRAND);
  doc.fillColor(INK).font('Helvetica-Bold').fontSize(22).text('INVOICE', left, 40, { width, align: 'right' });
  doc
    .font('Helvetica-Bold')
    .fontSize(10)
    .fillColor(p.status === 'paid' ? '#047857' : '#b45309')
    .text(STATUS_LABEL[p.status], left, 68, { width, align: 'right' });
  doc.fillColor(BRAND).font('Helvetica-Bold').fontSize(18).text(inv.hospitalName, left, 40, { width: width - 150 });
  doc.font('Helvetica').fontSize(9).fillColor(MUTED);
  for (const line of inv.lines) doc.text(line, { width: width - 150 });

  const headerBottom = Math.max(doc.y, 84) + 14;
  rule(headerBottom);

  // Billed to (left) and invoice details (right).
  const colTop = headerBottom + 14;
  const half = width / 2 - 10;
  doc.font('Helvetica-Bold').fontSize(8).fillColor(MUTED).text('BILLED TO', left, colTop);
  doc.moveDown(0.4);
  doc.font('Helvetica-Bold').fontSize(11).fillColor(INK).text(inv.billTo.name, { width: half });
  doc.font('Helvetica').fontSize(9.5).fillColor(INK);
  if (inv.billTo.phone) doc.text(`Phone: ${inv.billTo.phone}`, { width: half });
  if (inv.billTo.email) doc.text(`Email: ${inv.billTo.email}`, { width: half });
  if (inv.billTo.address) doc.fillColor(MUTED).text(inv.billTo.address, { width: half });
  const leftBottom = doc.y;

  const paidAt = p.paidAt ? new Date(p.paidAt) : new Date(p.createdAt);
  const facts: [string, string][] = [
    ['Invoice no.', p.receiptNo],
    ['Date', `${formatHospitalDate(paidAt)}, ${hospitalTimeOf(paidAt)}`],
    ...inv.facts,
    ['Payment', METHOD_LABEL[p.method]],
    ...(p.razorpayPaymentId ? ([['Transaction id', p.razorpayPaymentId]] as [string, string][]) : []),
  ];
  const factsLeft = left + width / 2 + 10;
  const factLabel = 85;
  let y = colTop;
  for (const [label, value] of facts) {
    doc.font('Helvetica').fontSize(9).fillColor(MUTED).text(label, factsLeft, y, { width: factLabel });
    doc
      .font('Helvetica')
      .fillColor(INK)
      .text(value, factsLeft + factLabel, y, { width: right - factsLeft - factLabel });
    y = doc.y + 4;
  }

  // Items
  const tableTop = Math.max(leftBottom, y) + 22;
  const amountWidth = 90;
  doc.rect(left, tableTop, width, 22).fill('#f1f5f9');
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor(MUTED);
  doc.text('#', left + 10, tableTop + 7);
  doc.text('DESCRIPTION', left + 34, tableTop + 7);
  doc.text('AMOUNT', right - amountWidth - 10, tableTop + 7, { width: amountWidth, align: 'right' });

  y = tableTop + 30;
  inv.items.forEach((item, i) => {
    if (y > doc.page.height - 220) {
      doc.addPage();
      y = doc.page.margins.top;
    }
    doc.font('Helvetica').fontSize(10).fillColor(MUTED).text(String(i + 1), left + 10, y);
    doc
      .font('Helvetica-Bold')
      .fillColor(INK)
      .text(item.description, left + 34, y, { width: width - amountWidth - 60 });
    if (item.detail) doc.font('Helvetica').fontSize(8.5).fillColor(MUTED).text(item.detail, { width: width - amountWidth - 60 });
    const bottom = doc.y;
    doc
      .font('Helvetica')
      .fontSize(10)
      .fillColor(INK)
      .text(rupees(item.amount), right - amountWidth - 10, y, { width: amountWidth, align: 'right' });
    y = Math.max(bottom, y + 12) + 8;
    rule(y);
    y += 8;
  });

  // Totals, right-aligned under the amount column.
  const sumLeft = right - 250;
  const sumRow = (label: string, value: string, bold = false) => {
    doc
      .font(bold ? 'Helvetica-Bold' : 'Helvetica')
      .fontSize(bold ? 11.5 : 10)
      .fillColor(bold ? INK : MUTED)
      .text(label, sumLeft, y, { width: 150 });
    doc.fillColor(INK).text(value, right - amountWidth - 10, y, { width: amountWidth, align: 'right' });
    y = doc.y + 6;
  };
  y += 2;
  if (inv.adjustments.length > 0) {
    sumRow('Subtotal', rupees(inv.items.reduce((sum, i) => sum + i.amount, 0)));
    for (const a of inv.adjustments) sumRow(a.label, a.amount < 0 ? `- ${rupees(-a.amount)}` : rupees(a.amount));
    doc.moveTo(sumLeft, y).lineTo(right, y).strokeColor(LINE).stroke();
    y += 8;
  }
  sumRow('Total', rupees(p.amount), true);
  sumRow('Amount paid', rupees(p.amount));
  sumRow('Balance due', rupees(0));

  doc
    .font('Helvetica')
    .fontSize(9)
    .fillColor(MUTED)
    .text(`Amount in words: Rupees ${amountInWords(p.amount)} Only`, left, y + 10, { width });

  if (p.status === 'refund_due') {
    doc.moveDown(1);
    doc
      .fontSize(9)
      .fillColor('#b45309')
      .text('This item had already been paid. This payment will be refunded to the original method.', left);
  }
  if (p.note) {
    doc.moveDown(1);
    doc.fontSize(9).fillColor(MUTED).text(`Note: ${p.note}`, left);
  }

  // Footer
  const footerY = doc.page.height - doc.page.margins.bottom - 28;
  rule(footerY - 8);
  doc
    .fontSize(8)
    .fillColor(MUTED)
    .text('Thank you for choosing us. All amounts are in Indian rupees (INR).', left, footerY, {
      width,
      align: 'center',
      lineBreak: false,
    })
    .text('This is a computer-generated invoice and does not need a signature.', left, footerY + 12, {
      width,
      align: 'center',
      lineBreak: false,
    });

  doc.end();
  return done;
}

/** e.g. invoice-INV-26-27-0001.pdf */
export const receiptFileName = (p: PaymentDto) => `invoice-${p.receiptNo.replaceAll('/', '-')}.pdf`;
