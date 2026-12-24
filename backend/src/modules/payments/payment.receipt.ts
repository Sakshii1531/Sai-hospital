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
  home_visit: 'Doctor home visit',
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

/** A payment with money given back says so next to "paid". */
function statusLabel(p: PaymentDto) {
  const refunds = p.refunds ?? [];
  if (!hasReceipt(p) || !refunds.length) return STATUS_LABEL[p.status];
  const back = refunds.filter((r) => r.status === 'done').reduce((sum, r) => sum + r.amount, 0);
  return back >= p.amount
    ? 'REFUNDED'
    : back === (p.refundedAmount ?? 0)
      ? 'PAID · PART REFUNDED'
      : 'PAID · REFUND DUE';
}

/** Only paid payments have a receipt. */
export const hasReceipt = (p: PaymentDto) => p.status === 'paid' || p.status === 'refund_due';

// The PDF's built-in fonts have no ₹ sign, so the column headings say "Rs." and amounts print as "1,200.00".
const money = (amount: number) =>
  amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const INK = '#0f172a';
const MUTED = '#64748b';
const BORDER = '#94a3b8';
const SHADE = '#eef4f4';
const BRAND = '#0f766e';

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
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
      // The city only when the address doesn't already name it.
      const named = branch.address.toLowerCase().includes(branch.city.toLowerCase());
      lines.push([branch.name, branch.address, ...(named ? [] : [branch.city])].join(', '));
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
    details.items.reduce((sum, i) => sum + i.amount, 0) +
      details.adjustments.reduce((sum, a) => sum + a.amount, 0) ===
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
    items: itemised
      ? details.items
      : [{ description: PURPOSE_LABEL[p.purpose], detail: p.description, amount: p.amount }],
    adjustments: itemised ? details.adjustments : [],
  };
}

// Page geometry, in points. The PDF margin is 0 and everything is placed here, so pdfkit never
// starts a page by itself.
const MARGIN = 36;
const PAD = 8;

type Cell = { text: string; x: number; width: number; align?: 'left' | 'right' | 'center' };

/**
 * The patient's copy of the invoice, A4: letterhead, patient and invoice details in boxes, a ruled
 * table of charges, totals, terms and signatory. Long bills continue on more pages, each with the
 * frame, the table heading and "Page x of y".
 */
export function renderReceiptPdf(p: PaymentDto, inv: InvoiceContext): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    margin: 0,
    bufferPages: true, // page numbers are written once the number of pages is known
    info: { Title: `Invoice ${p.receiptNo}`, Author: inv.hospitalName },
  });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const left = MARGIN;
  const right = doc.page.width - MARGIN;
  const width = right - left;
  const frameBottom = doc.page.height - MARGIN - 14; // the page number goes under the frame
  const regular = (size: number, color = INK) => doc.font('Helvetica').fontSize(size).fillColor(color);
  const bold = (size: number, color = INK) => doc.font('Helvetica-Bold').fontSize(size).fillColor(color);
  const hLine = (y: number, from = left, to = right) =>
    doc.moveTo(from, y).lineTo(to, y).strokeColor(BORDER).lineWidth(0.75).stroke();
  const vLine = (x: number, top: number, bottom: number) =>
    doc.moveTo(x, top).lineTo(x, bottom).strokeColor(BORDER).lineWidth(0.75).stroke();

  // --- Letterhead
  let y = MARGIN + 16;
  bold(19, BRAND).text(inv.hospitalName, left + PAD, y, { width: width - 2 * PAD, align: 'center' });
  y = doc.y + 3;
  regular(9, MUTED);
  for (const line of inv.lines) {
    doc.text(line, left + PAD, y, { width: width - 2 * PAD, align: 'center' });
    y = doc.y + 1.5;
  }
  y += 9;
  doc.rect(left, y, width, 23).fill(BRAND);
  bold(11.5, '#ffffff').text('INVOICE', left, y + 7, { width, align: 'center', characterSpacing: 1.5 });
  bold(9, '#ffffff').text(statusLabel(p), left, y + 8, { width: width - PAD, align: 'right' });
  y += 23;

  // --- Patient (left box) and invoice (right box), as label / value rows
  const middle = left + width / 2;
  const paidAt = p.paidAt ? new Date(p.paidAt) : new Date(p.createdAt);
  const box = (title: string, rows: [string, string][], x: number, labelWidth: number) => {
    doc.rect(x, y, width / 2, 18).fill(SHADE);
    bold(8.5, BRAND).text(title, x + PAD, y + 5.5);
    let rowY = y + 25;
    for (const [label, value] of rows) {
      regular(9, MUTED).text(label, x + PAD, rowY, { width: labelWidth });
      const valueX = x + PAD + labelWidth;
      regular(9).text(':', valueX, rowY);
      doc.text(value, valueX + 9, rowY, { width: width / 2 - labelWidth - 9 - 2 * PAD });
      rowY = doc.y + 4;
    }
    return rowY + 3;
  };
  const detailsTop = y;
  const detailsBottom = Math.max(
    box(
      'PATIENT DETAILS',
      [
        ['Name', inv.billTo.name],
        ...(inv.billTo.phone ? ([['Phone', inv.billTo.phone]] as [string, string][]) : []),
        ...(inv.billTo.email ? ([['Email', inv.billTo.email]] as [string, string][]) : []),
        ...(inv.billTo.address ? ([['Address', inv.billTo.address]] as [string, string][]) : []),
      ],
      left,
      48,
    ),
    box(
      'INVOICE DETAILS',
      [
        ['Invoice no.', p.receiptNo],
        ['Invoice date', `${formatHospitalDate(paidAt)}, ${hospitalTimeOf(paidAt)}`],
        ...inv.facts,
      ],
      middle,
      76,
    ),
  );
  vLine(middle, detailsTop, detailsBottom);
  hLine(detailsTop + 18);
  y = detailsBottom;

  // --- Charges
  const qtyX = right - 222;
  const rateX = right - 180;
  const amountX = right - 92;
  const itemX = left + 38;
  const columnLines = [itemX, qtyX, rateX, amountX];
  const itemWidth = qtyX - itemX - 2 * PAD;
  const cells = (no: string, qty: string, rate: string, amount: string): Cell[] => [
    { text: no, x: left, width: itemX - left, align: 'center' },
    { text: qty, x: qtyX, width: rateX - qtyX, align: 'center' },
    { text: rate, x: rateX, width: amountX - rateX - PAD, align: 'right' },
    { text: amount, x: amountX, width: right - amountX - PAD, align: 'right' },
  ];
  const write = (row: Cell[], top: number) => {
    for (const c of row) doc.text(c.text, c.x, top, { width: c.width, align: c.align });
  };
  const tableHead = () => {
    doc.rect(left, y, width, 21).fill(SHADE);
    bold(8.5);
    doc.text('PARTICULARS', itemX + PAD, y + 7);
    write(cells('S.NO.', 'QTY', 'RATE (Rs.)', 'AMOUNT (Rs.)'), y + 7);
    hLine(y);
    hLine(y + 21);
    for (const x of columnLines) vLine(x, y, y + 21);
    y += 21;
  };
  const nextPage = () => {
    doc.addPage();
    y = MARGIN;
  };

  tableHead();
  let serial = 0;
  for (const item of inv.items) {
    bold(9.5);
    let height = doc.heightOfString(item.description, { width: itemWidth });
    if (item.detail) height += regular(8.5).heightOfString(item.detail, { width: itemWidth }) + 1.5;
    height += 13;
    if (y + height > frameBottom) {
      nextPage();
      tableHead();
    }
    bold(9.5).text(item.description, itemX + PAD, y + 7, { width: itemWidth });
    if (item.detail) regular(8.5, MUTED).text(item.detail, itemX + PAD, doc.y + 1.5, { width: itemWidth });
    regular(9.5);
    // A discount line of a combined bill takes money off: it isn't a numbered item with a rate.
    if (item.amount < 0) write(cells('', '', '', money(item.amount)), y + 7);
    else write(cells(String(++serial), '1', money(item.amount), money(item.amount)), y + 7);
    for (const x of columnLines) vLine(x, y, y + height);
    y += height;
    hLine(y);
  }

  // --- Totals (right), amount in words and payment (left). Kept together with what follows.
  const sums: [string, string, boolean?][] = [
    ...(inv.adjustments.length > 0
      ? ([
          ['Subtotal', money(inv.items.reduce((sum, i) => sum + i.amount, 0))],
          ...inv.adjustments.map((a) => [a.label, money(a.amount)]),
        ] as [string, string][])
      : []),
    ['Total amount', money(p.amount), true],
    ['Amount paid', money(p.amount)],
    ...(p.refunds?.length
      ? ([
          ...p.refunds.map((r) => [
            `${r.status === 'done' ? 'Refunded' : 'To refund'}: ${r.label}`,
            money(-r.amount),
          ]),
          ['Net paid', money(p.amount - (p.refundedAmount ?? 0)), true],
        ] as [string, string, boolean?][])
      : ([['Balance due', money(0)]] as [string, string][])),
  ];
  const closing = 22 * sums.length + 12 * (p.refunds?.length ?? 0) + 190;
  if (y + closing > frameBottom) nextPage();

  const totalsTop = y;
  const totalsX = qtyX;
  const labelWidth = amountX - totalsX - PAD;
  sums.forEach(([label, value, strong], n) => {
    if (strong) doc.rect(totalsX, y, right - totalsX, 22).fill(SHADE);
    const font = strong ? bold : regular;
    font(strong ? 10.5 : 9.5).text(label, totalsX + PAD, y + 7, { width: labelWidth });
    const labelBottom = doc.y; // a long name ("Refunded: …") takes a second line
    font(strong ? 10.5 : 9.5).text(value, amountX, y + 7, { width: right - amountX - PAD, align: 'right' });
    y = Math.max(y + 22, labelBottom + 4);
    if (n < sums.length - 1) hLine(y, totalsX);
  });

  const noteWidth = totalsX - left - 2 * PAD;
  regular(8.5, MUTED).text('Amount in words', left + PAD, totalsTop + 8, { width: noteWidth });
  bold(9.5).text(`Rupees ${amountInWords(p.amount)} Only`, left + PAD, doc.y + 2, { width: noteWidth });
  regular(8.5, MUTED).text('Payment', left + PAD, doc.y + 8, { width: noteWidth });
  regular(9.5).text(METHOD_LABEL[p.method], left + PAD, doc.y + 2, { width: noteWidth });
  regular(8.5, MUTED);
  for (const line of [
    p.razorpayPaymentId && `Transaction id: ${p.razorpayPaymentId}`,
    p.recordedBy && `Received by: ${p.recordedBy.name}`,
    p.note && `Reference: ${p.note.slice(0, 120)}`,
  ])
    if (line) doc.text(line, left + PAD, doc.y + 2.5, { width: noteWidth });
  const totalsBottom = Math.max(y, doc.y + 8);
  vLine(totalsX, totalsTop, totalsBottom);
  hLine(totalsBottom);
  y = totalsBottom;

  if (p.status === 'refund_due') {
    regular(9, '#b45309').text(
      p.refunds?.every((r) => r.status === 'done')
        ? 'This item had already been paid, so this payment was refunded.'
        : 'This item had already been paid. This payment will be refunded to the original method.',
      left + PAD,
      y + 8,
      { width: width - 2 * PAD },
    );
    y = doc.y + 8;
    hLine(y);
  }

  // --- Terms and signatory, at the foot of the last page
  const footTop = frameBottom - 84;
  hLine(footTop);
  vLine(middle, footTop, frameBottom);
  bold(8.5).text('Terms', left + PAD, footTop + 8);
  regular(8, MUTED);
  [
    'All amounts are in Indian rupees (INR).',
    'Please keep this invoice and show it at the hospital when asked.',
    'This is a computer-generated invoice, valid without a signature.',
  ].forEach((term, n) =>
    doc.text(`${n + 1}.  ${term}`, left + PAD, doc.y + 3, { width: width / 2 - 2 * PAD }),
  );
  bold(9).text(`For ${inv.hospitalName}`, middle + PAD, footTop + 8, {
    width: width / 2 - 2 * PAD,
    align: 'right',
  });
  regular(8.5, MUTED).text('Authorised signatory', middle + PAD, frameBottom - 17, {
    width: width / 2 - 2 * PAD,
    align: 'right',
  });

  // --- Frame and page number on every page
  const { count } = doc.bufferedPageRange();
  for (let i = 0; i < count; i++) {
    doc.switchToPage(i);
    doc
      .rect(left, MARGIN, width, frameBottom - MARGIN)
      .strokeColor(BORDER)
      .lineWidth(1)
      .stroke();
    regular(8, MUTED)
      .text(p.receiptNo, left, frameBottom + 5, { width, align: 'left' })
      .text(`Page ${i + 1} of ${count}`, left, frameBottom + 5, { width, align: 'right' });
  }

  doc.end();
  return done;
}

/** e.g. invoice-INV-26-27-0001.pdf */
export const receiptFileName = (p: PaymentDto) => `invoice-${p.receiptNo.replaceAll('/', '-')}.pdf`;
