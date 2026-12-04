export type AppointmentStatus = 'confirmed' | 'pending' | 'completed' | 'cancelled';

export interface PatientAppointment {
  id: string;
  doctorName: string;
  department: string;
  startsAt: string; // ISO
  location: string;
  token?: number;
  status: AppointmentStatus;
}

export interface LabReport {
  id: string;
  name: string;
  collectedAt: string;
  status: 'ready' | 'processing';
}

export interface Prescription {
  id: string;
  medicine: string;
  dosage: string;
  daysLeft: number;
}

export interface BillingSummary {
  outstanding: number;
  invoiceNo: string;
  dueDate: string;
  lastPayment: { amount: number; paidAt: string; method: string } | null;
}

export interface PatientOverview {
  nextAppointment: PatientAppointment | null;
  upcomingAppointments: PatientAppointment[];
  labReports: LabReport[];
  prescriptions: Prescription[];
  billing: BillingSummary;
}

export interface Doctor {
  id: string;
  name: string;
  department: string;
  qualification: string;
  experienceYears: number;
  fee: number;
}

export interface TimeSlot {
  startsAt: string;
  available: boolean;
}

export interface BookAppointmentInput {
  doctorId: string;
  startsAt: string;
}
