import PDFDocument from 'pdfkit';

import { formatHospitalDate, hospitalDateTime, hospitalTimeOf } from '../../core/time/hospital-time.js';
import type { AppointmentDto } from '../appointments/index.js';
import { settingsService } from '../settings/index.js';
import type { PrescriptionDto } from './teleconsult.validators.js';

const INK = '#0f172a';
const MUTED = '#64748b';
const LINE = '#e2e8f0';
const BRAND = '#0f766e';

/** The digital prescription as a one-or-more page A4 PDF. */
export async function renderPrescriptionPdf(p: Omit<PrescriptionDto, 'consultationId'>, a: AppointmentDto): Promise<Buffer> {
  const hospitalName = await settingsService.hospitalName().catch(() => 'Hospital');
  const doc = new PDFDocument({ size: 'A4', margin: 48, info: { Title: 'Prescription', Author: hospitalName } });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  const rule = () => {
    doc.moveDown(0.4);
    doc.strokeColor(LINE).lineWidth(1).moveTo(left, doc.y).lineTo(left + width, doc.y).stroke();
    doc.moveDown(0.6);
  };
  const heading = (text: string) => {
    doc.moveDown(0.4).font('Helvetica-Bold').fontSize(11).fillColor(BRAND).text(text.toUpperCase(), left, doc.y);
    doc.moveDown(0.2);
  };
  const consulted = new Date(p.consultedAt);

  doc.font('Helvetica-Bold').fontSize(18).fillColor(BRAND).text(hospitalName, left, 48);
  doc.font('Helvetica').fontSize(10).fillColor(MUTED).text(`${a.branch.name} · ${a.mode === 'video' ? 'Online video consultation' : 'Hospital visit'}`);
  rule();

  doc.font('Helvetica-Bold').fontSize(12).fillColor(INK).text(p.doctor.name);
  doc.font('Helvetica').fontSize(10).fillColor(MUTED).text(a.department.name);
  doc.moveDown(0.6);
  doc.font('Helvetica').fontSize(10).fillColor(INK);
  doc.text(`Patient: ${p.patientName}`);
  doc.text(`${a.mode === 'video' ? 'Consultation' : 'Visit'}: ${formatHospitalDate(consulted)}, ${hospitalTimeOf(consulted)}`);
  doc.text(`Prescription issued: ${formatHospitalDate(new Date(p.issuedAt))}${p.version > 1 ? ` (amended, version ${p.version})` : ''}`);
  rule();

  if (p.complaints) {
    heading('Complaints');
    doc.font('Helvetica').fontSize(10).fillColor(INK).text(p.complaints, { width });
  }
  heading('Diagnosis');
  doc.font('Helvetica').fontSize(10).fillColor(INK).text(p.diagnosis, { width });

  heading('Rx · Medicines');
  if (!p.medicines.length) doc.font('Helvetica').fontSize(10).fillColor(MUTED).text('No medicines prescribed.');
  p.medicines.forEach((m, i) => {
    doc.font('Helvetica-Bold').fontSize(10).fillColor(INK).text(`${i + 1}. ${m.name}`, left, doc.y, { width });
    doc
      .font('Helvetica')
      .fillColor(INK)
      .text(`${m.dosage} · ${m.frequency} · for ${m.duration}`, left + 14, doc.y, { width: width - 14 });
    if (m.instructions) doc.fillColor(MUTED).text(m.instructions, left + 14, doc.y, { width: width - 14 });
    doc.moveDown(0.3);
  });

  if (p.tests.length) {
    heading('Recommended tests');
    p.tests.forEach((t, i) => {
      doc.font('Helvetica').fontSize(10).fillColor(INK).text(`${i + 1}. ${t.name}${t.instructions ? ` (${t.instructions})` : ''}`, left, doc.y, { width });
    });
  }
  if (p.advice) {
    heading('Advice');
    doc.font('Helvetica').fontSize(10).fillColor(INK).text(p.advice, left, doc.y, { width });
  }
  if (p.followUpDate) {
    heading('Follow-up');
    doc.font('Helvetica').fontSize(10).fillColor(INK).text(formatHospitalDate(hospitalDateTime(p.followUpDate, '12:00')));
  }

  rule();
  doc
    .font('Helvetica')
    .fontSize(8)
    .fillColor(MUTED)
    .text(
      `Digitally issued by ${p.doctor.name} after ${a.mode === 'video' ? 'an online video consultation' : 'a hospital visit'}. Prescription ID ${p.id}. In an emergency, visit the nearest hospital.`,
      left,
      doc.y,
      { width },
    );
  doc.end();
  return done;
}
