import PDFDocument from 'pdfkit';

import {
  formatHospitalDate,
  hospitalDateTime,
  hospitalTimeOf,
  hospitalToday,
} from '../../core/time/hospital-time.js';
import type { AppointmentDto } from '../appointments/index.js';
import { branchService } from '../branches/index.js';
import { doctorService } from '../doctors/index.js';
import { familyService } from '../family/index.js';
import { settingsService } from '../settings/index.js';
import { userService } from '../users/index.js';
import type { PrescriptionDto } from './teleconsult.validators.js';

const INK = '#0f172a';
const TEXT = '#334155';
const MUTED = '#64748b';
const LINE = '#e2e8f0';
const SOFT = '#f1f5f9';
const BRAND = '#0f766e';
const BRAND_SOFT = '#f0fdfa';

type Prescription = Omit<PrescriptionDto, 'consultationId'>;

/** Everything printed on the sheet, gathered first so the drawing itself can't fail half-way. */
/** How the visit took place, on the sheet. A home visit names the branch whose doctor came. */
const VISIT_LABEL: Record<PrescriptionSheet['visit']['mode'], (branch: string) => string> = {
  in_person: () => 'Hospital visit',
  video: () => 'Video consultation',
  home_visit: (branch) => `Home visit (${branch})`,
};

export interface PrescriptionSheet {
  hospital: { name: string; branch: string; address?: string; phone?: string; emergencyPhone?: string };
  doctor: { name: string; qualification?: string; department: string; specialization?: string };
  patient: { name: string; age?: number; gender?: string; relation?: string };
  visit: { mode: 'video' | 'in_person' | 'home_visit'; at: Date; bookingNo: string };
  prescription: Prescription;
}

const GENDER: Record<string, string> = { male: 'Male', female: 'Female', other: 'Other' };

function ageOn(dateOfBirth: string | undefined, day: string) {
  if (!dateOfBirth || !/^\d{4}-\d{2}-\d{2}/.test(dateOfBirth)) return undefined;
  const years = Number(day.slice(0, 4)) - Number(dateOfBirth.slice(0, 4));
  const age = day.slice(5, 10) < dateOfBirth.slice(5, 10) ? years - 1 : years;
  return age >= 0 && age < 150 ? age : undefined;
}

/** The details around the prescription: letterhead, doctor's qualification, the patient's age and gender. */
async function gather(p: Prescription, a: AppointmentDto): Promise<PrescriptionSheet> {
  const optional = <T>(promise: Promise<T>) => promise.catch(() => null);
  const [settings, branch, doctor, person] = await Promise.all([
    optional(settingsService.get()),
    optional(branchService.getById(a.branch.id)),
    optional(doctorService.getById(p.doctor.id)),
    a.forMember
      ? optional(familyService.profile(a.forMember.id))
      : optional(userService.getById(a.patient.id)),
  ]);
  return {
    hospital: {
      name: settings?.hospitalName ?? 'Hospital',
      branch: a.branch.name,
      ...(branch && {
        address: [branch.address, branch.city].filter(Boolean).join(', '),
        phone: branch.phone,
      }),
      ...(settings?.emergencyPhone && { emergencyPhone: settings.emergencyPhone }),
    },
    doctor: {
      name: p.doctor.name,
      department: a.department.name,
      ...(doctor?.qualification && { qualification: doctor.qualification }),
      ...(doctor?.specialization && { specialization: doctor.specialization }),
    },
    patient: {
      name: p.patientName,
      ...(ageOn(person?.dateOfBirth, hospitalToday()) !== undefined && {
        age: ageOn(person?.dateOfBirth, hospitalToday()),
      }),
      ...(person?.gender && { gender: GENDER[person.gender] ?? person.gender }),
      ...(a.forMember && { relation: a.forMember.relation }),
    },
    visit: {
      mode: a.mode === 'video' || a.mode === 'home_visit' ? a.mode : 'in_person',
      at: new Date(p.consultedAt),
      bookingNo: a.bookingNo,
    },
    prescription: p,
  };
}

/** The digital prescription as an A4 PDF, in the usual Rx layout. */
export async function renderPrescriptionPdf(p: Prescription, a: AppointmentDto): Promise<Buffer> {
  return drawPrescription(await gather(p, a));
}

export function drawPrescription(sheet: PrescriptionSheet): Promise<Buffer> {
  const { hospital, doctor, patient, visit, prescription: p } = sheet;
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 40, bottom: 56, left: 44, right: 44 },
    bufferPages: true,
    info: { Title: `Prescription · ${patient.name}`, Author: hospital.name },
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
  const bottom = () => doc.page.height - doc.page.margins.bottom;
  /** Starts a new page when `height` more points won't fit. */
  const room = (height: number) => {
    if (doc.y + height > bottom()) {
      doc.addPage();
      doc.y = doc.page.margins.top;
    }
  };
  const rxId = `RX-${p.id.slice(-8).toUpperCase()}`;
  const issued = new Date(p.issuedAt);

  // --- Letterhead: the hospital on the left, the doctor on the right ---
  doc.rect(0, 0, doc.page.width, 6).fill(BRAND);
  const top = 30;
  const half = width / 2 - 8;
  doc.font('Helvetica-Bold').fontSize(20).fillColor(BRAND).text(hospital.name, left, top, { width: half });
  doc.font('Helvetica').fontSize(9).fillColor(MUTED);
  doc.text(hospital.branch, { width: half });
  if (hospital.address) doc.text(hospital.address, { width: half });
  if (hospital.phone) doc.text(`Phone: ${hospital.phone}`, { width: half });
  const leftEnd = doc.y;

  doc
    .font('Helvetica-Bold')
    .fontSize(13)
    .fillColor(INK)
    .text(doctor.name, left + width / 2, top + 2, { width: half, align: 'right' });
  doc.font('Helvetica').fontSize(9).fillColor(TEXT);
  if (doctor.qualification) doc.text(doctor.qualification, { width: half, align: 'right' });
  doc.fillColor(MUTED).text([doctor.specialization, doctor.department].filter(Boolean).join(' · '), {
    width: half,
    align: 'right',
  });
  doc.y = Math.max(leftEnd, doc.y) + 10;
  doc.moveTo(left, doc.y).lineTo(right, doc.y).lineWidth(1.5).strokeColor(BRAND).stroke();
  doc.y += 12;

  // --- Patient strip ---
  const facts: [string, string][] = [
    [
      'Patient',
      patient.name +
        (patient.relation ? ` (${patient.relation[0]!.toUpperCase()}${patient.relation.slice(1)})` : ''),
    ],
    [
      'Age / Gender',
      [patient.age !== undefined ? `${patient.age} yrs` : '—', patient.gender ?? '—'].join(' / '),
    ],
    ['Date', formatHospitalDate(issued)],
    [
      'Visit',
      `${VISIT_LABEL[visit.mode](hospital.branch)}, ${formatHospitalDate(visit.at)} ${hospitalTimeOf(visit.at)}`,
    ],
    ['Booking ID', visit.bookingNo],
    ['Prescription ID', rxId + (p.version > 1 ? ` (amended, v${p.version})` : '')],
  ];
  const stripTop = doc.y;
  const colWidth = (width - 24) / 3;
  const cellHeight = 30;
  doc.roundedRect(left, stripTop, width, cellHeight * 2 + 16, 6).fill(SOFT);
  facts.forEach(([label, value], i) => {
    const x = left + 12 + (i % 3) * colWidth;
    const y = stripTop + 8 + Math.floor(i / 3) * cellHeight;
    doc
      .font('Helvetica')
      .fontSize(7.5)
      .fillColor(MUTED)
      .text(label.toUpperCase(), x, y, { width: colWidth - 8, characterSpacing: 0.4 });
    doc
      .font('Helvetica-Bold')
      .fontSize(9.5)
      .fillColor(INK)
      .text(value, x, y + 10, { width: colWidth - 8, lineBreak: false, ellipsis: true });
  });
  doc.y = stripTop + cellHeight * 2 + 16 + 14;

  // --- Sections ---
  const label = (text: string) => {
    room(40);
    doc
      .font('Helvetica-Bold')
      .fontSize(9)
      .fillColor(BRAND)
      .text(text.toUpperCase(), left, doc.y, { characterSpacing: 0.6 });
    doc.y += 3;
  };
  const paragraph = (text: string) => {
    doc.font('Helvetica').fontSize(10).fillColor(INK).text(text, left, doc.y, { width, lineGap: 2 });
    doc.y += 10;
  };

  if (p.complaints) {
    label('Chief complaints');
    paragraph(p.complaints);
  }
  label('Diagnosis');
  paragraph(p.diagnosis);

  // --- Rx: medicines ---
  room(70);
  doc.font('Times-BoldItalic').fontSize(26).fillColor(BRAND).text('Rx', left, doc.y);
  doc.y += 4;
  if (!p.medicines.length) {
    paragraph('No medicines prescribed.');
  } else {
    const cols = [
      { title: '#', w: 28 },
      { title: 'Medicine', w: 0.27 },
      { title: 'Dosage', w: 0.14 },
      { title: 'Frequency', w: 0.18 },
      { title: 'Duration', w: 0.11 },
      { title: 'Instructions', w: 0.3 },
    ];
    const free = width - 28;
    const widths = cols.map((c) => (c.w > 1 ? c.w : Math.floor(free * c.w)));
    widths[widths.length - 1] = width - widths.slice(0, -1).reduce((s, w) => s + w, 0);
    const pad = 6;
    const header = () => {
      const y = doc.y;
      doc.rect(left, y, width, 20).fill(BRAND_SOFT);
      let x = left;
      cols.forEach((c, i) => {
        doc
          .font('Helvetica-Bold')
          .fontSize(8)
          .fillColor(BRAND)
          .text(c.title.toUpperCase(), x + pad, y + 6, { width: widths[i]! - pad * 2 });
        x += widths[i]!;
      });
      doc.y = y + 20;
    };
    room(60);
    header();
    p.medicines.forEach((m, n) => {
      const cells = [String(n + 1), m.name, m.dosage, m.frequency, m.duration, m.instructions ?? '—'];
      const fonts = ['Helvetica', 'Helvetica-Bold', 'Helvetica', 'Helvetica', 'Helvetica', 'Helvetica'];
      const heights = cells.map((text, i) =>
        doc
          .font(fonts[i]!)
          .fontSize(9.5)
          .heightOfString(text, { width: widths[i]! - pad * 2 }),
      );
      const height = Math.max(...heights) + pad * 2;
      if (doc.y + height > bottom()) {
        doc.addPage();
        doc.y = doc.page.margins.top;
        header();
      }
      const y = doc.y;
      let x = left;
      cells.forEach((text, i) => {
        doc
          .font(fonts[i]!)
          .fontSize(9.5)
          .fillColor(i === 5 ? TEXT : INK)
          .text(text, x + pad, y + pad, { width: widths[i]! - pad * 2 });
        x += widths[i]!;
      });
      doc.y = y + height;
      doc.moveTo(left, doc.y).lineTo(right, doc.y).lineWidth(0.7).strokeColor(LINE).stroke();
    });
    doc.y += 14;
  }

  if (p.tests.length) {
    label('Investigations advised');
    p.tests.forEach((t, i) => {
      room(16);
      const y = doc.y;
      doc
        .font('Helvetica')
        .fontSize(10)
        .fillColor(MUTED)
        .text(`${i + 1}.`, left, y, { width: 16 });
      doc
        .font('Helvetica-Bold')
        .fillColor(INK)
        .text(t.name, left + 16, y, { width: width - 16, continued: Boolean(t.instructions) });
      if (t.instructions) doc.font('Helvetica').fillColor(TEXT).text(`  (${t.instructions})`);
      doc.y += 3;
    });
    doc.y += 8;
  }

  if (p.advice) {
    label('Advice');
    paragraph(p.advice);
  }

  if (p.followUpDate) {
    room(34);
    const y = doc.y;
    const text = `Follow-up: ${formatHospitalDate(hospitalDateTime(p.followUpDate, '12:00'))}`;
    doc.font('Helvetica-Bold').fontSize(10);
    const boxWidth = doc.widthOfString(text) + 24;
    doc.roundedRect(left, y, boxWidth, 24, 5).fill(BRAND_SOFT);
    doc.fillColor(BRAND).text(text, left + 12, y + 7);
    doc.y = y + 24 + 16;
  }

  // --- Signature ---
  room(70);
  const signY = Math.max(doc.y + 20, doc.y);
  const signX = right - 190;
  doc
    .moveTo(signX, signY + 24)
    .lineTo(right, signY + 24)
    .lineWidth(0.8)
    .strokeColor(MUTED)
    .stroke();
  doc
    .font('Helvetica-Bold')
    .fontSize(10)
    .fillColor(INK)
    .text(doctor.name, signX, signY + 30, { width: 190, align: 'right' });
  doc.font('Helvetica').fontSize(8.5).fillColor(MUTED);
  if (doctor.qualification) doc.text(doctor.qualification, signX, doc.y, { width: 190, align: 'right' });
  doc.text(`Digitally signed · ${formatHospitalDate(issued)}`, signX, doc.y, { width: 190, align: 'right' });

  // --- Footer on every page ---
  const pages = doc.bufferedPageRange();
  for (let i = 0; i < pages.count; i++) {
    doc.switchToPage(pages.start + i);
    const footerY = doc.page.height - 40;
    const oldBottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0; // writing inside the bottom margin must not start a page
    doc
      .moveTo(left, footerY - 6)
      .lineTo(right, footerY - 6)
      .lineWidth(0.5)
      .strokeColor(LINE)
      .stroke();
    const note = [
      'Digitally generated prescription; valid without a physical signature.',
      hospital.emergencyPhone
        ? `Emergency: ${hospital.emergencyPhone}.`
        : 'In an emergency, visit the nearest hospital.',
    ].join(' ');
    doc
      .font('Helvetica')
      .fontSize(7.5)
      .fillColor(MUTED)
      .text(note, left, footerY, { width: width - 70, lineBreak: false, ellipsis: true });
    doc.text(`Page ${i + 1} of ${pages.count}`, right - 70, footerY, {
      width: 70,
      align: 'right',
      lineBreak: false,
    });
    doc.page.margins.bottom = oldBottom;
  }

  doc.end();
  return done;
}
