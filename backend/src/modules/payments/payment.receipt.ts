import PDFDocument from 'pdfkit';

import { formatHospitalDate, hospitalTimeOf } from '../../core/time/hospital-time.js';
import { branchService } from '../branches/index.js';
import { settingsService } from '../settings/index.js';
import type { PaymentDto } from './payment.validators.js';

const PURPOSE_LABEL: Record<PaymentDto['purpose'], string> = {
  appointment: 'Doctor consultation',
  membership: 'Membership plan',
  lab_order: 'Lab tests',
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

export interface ReceiptHeader {
  hospitalName: string;
  lines: string[];
}

/** Hospital name, branch address and helpline for the top of a receipt. */
export async function receiptHeader(p: PaymentDto): Promise<ReceiptHeader> {
  const settings = await settingsService.get();
  const lines: string[] = [];
  if (p.branch) {
    const branch = await branchService.getById(p.branch.id).catch(() => null);
    if (branch) {
      lines.push(`${branch.name} · ${branch.address}, ${branch.city}`);
      if (branch.phone) lines.push(`Phone ${branch.phone}`);
    }
  }
  const contact = [settings.supportPhone && `Helpline ${settings.supportPhone}`, settings.supportEmail]
    .filter(Boolean)
    .join(' · ');
  if (contact) lines.push(contact);
  return { hospitalName: settings.hospitalName, lines };
}

/** A one-page A4 payment receipt (patient copy). */
export function renderReceiptPdf(p: PaymentDto, head: ReceiptHeader): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    margin: 50,
    info: { Title: `Receipt ${p.receiptNo}`, Author: head.hospitalName },
  });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;

  // Hospital
  doc.rect(0, 0, doc.page.width, 6).fill(BRAND);
  doc.fillColor(BRAND).font('Helvetica-Bold').fontSize(20).text(head.hospitalName, left, 40);
  doc.font('Helvetica').fontSize(9).fillColor(MUTED);
  for (const line of head.lines) doc.text(line);

  // Title + receipt number
  doc.moveDown(1.5);
  const titleY = doc.y;
  doc.font('Helvetica-Bold').fontSize(14).fillColor(INK).text('PAYMENT RECEIPT', left, titleY);
  doc
    .font('Helvetica-Bold')
    .fontSize(10)
    .fillColor(p.status === 'paid' ? '#047857' : '#b45309')
    .text(STATUS_LABEL[p.status], left, titleY + 3, { width, align: 'right' });
  doc.moveDown(0.6);
  doc
    .moveTo(left, doc.y)
    .lineTo(left + width, doc.y)
    .strokeColor(LINE)
    .lineWidth(1)
    .stroke();
  doc.moveDown(0.8);

  // Details
  const paidAt = p.paidAt ? new Date(p.paidAt) : new Date(p.createdAt);
  const rows: [string, string][] = [
    ['Receipt no.', p.receiptNo],
    ['Date', `${formatHospitalDate(paidAt)}, ${hospitalTimeOf(paidAt)} IST`],
    ['Received from', p.patient.name || '—'],
    ...(p.patient.email ? ([['Email', p.patient.email]] as [string, string][]) : []),
    ['Payment method', METHOD_LABEL[p.method]],
    ...(p.razorpayPaymentId ? ([['Transaction id', p.razorpayPaymentId]] as [string, string][]) : []),
    ...(p.branch ? ([['Branch', p.branch.name]] as [string, string][]) : []),
  ];
  const labelWidth = 130;
  for (const [label, value] of rows) {
    const y = doc.y;
    doc.font('Helvetica').fontSize(10).fillColor(MUTED).text(label, left, y, { width: labelWidth });
    doc
      .font('Helvetica')
      .fillColor(INK)
      .text(value, left + labelWidth, y, { width: width - labelWidth });
    doc.moveDown(0.5);
  }

  // Line item table
  doc.moveDown(1);
  const tableTop = doc.y;
  doc.rect(left, tableTop, width, 24).fill('#f1f5f9');
  doc.font('Helvetica-Bold').fontSize(9).fillColor(MUTED);
  doc.text('DESCRIPTION', left + 10, tableTop + 8);
  doc.text('AMOUNT', left, tableTop + 8, { width: width - 10, align: 'right' });

  const itemTop = tableTop + 34;
  doc
    .font('Helvetica-Bold')
    .fontSize(10)
    .fillColor(INK)
    .text(PURPOSE_LABEL[p.purpose], left + 10, itemTop, {
      width: width - 140,
    });
  doc
    .font('Helvetica')
    .fontSize(9)
    .fillColor(MUTED)
    .text(p.description, { width: width - 140 });
  const itemBottom = doc.y;
  doc
    .font('Helvetica')
    .fontSize(10)
    .fillColor(INK)
    .text(rupees(p.amount), left, itemTop, { width: width - 10, align: 'right' });

  const totalTop = Math.max(itemBottom, itemTop + 14) + 12;
  doc
    .moveTo(left, totalTop)
    .lineTo(left + width, totalTop)
    .strokeColor(LINE)
    .stroke();
  doc
    .font('Helvetica-Bold')
    .fontSize(12)
    .fillColor(INK)
    .text('Total paid', left + 10, totalTop + 12);
  doc.text(rupees(p.amount), left, totalTop + 12, { width: width - 10, align: 'right' });
  doc.moveDown(0.3);
  doc
    .font('Helvetica')
    .fontSize(9)
    .fillColor(MUTED)
    .text('All amounts in Indian rupees (INR).', left + 10);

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
  doc
    .fontSize(8)
    .fillColor(MUTED)
    .text(
      'This is a computer-generated receipt and does not need a signature.',
      left,
      doc.page.height - doc.page.margins.bottom - 20,
      { width, align: 'center', lineBreak: false },
    );

  doc.end();
  return done;
}

/** e.g. receipt-RCPT-20261204-7KQ2XA.pdf */
export const receiptFileName = (p: PaymentDto) => `receipt-${p.receiptNo}.pdf`;
