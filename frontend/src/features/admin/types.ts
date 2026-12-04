export type QueueStatus = 'waiting' | 'in_consult' | 'completed' | 'cancelled';
export type DoctorState = 'available' | 'in_consult' | 'in_surgery' | 'off_duty';

export interface AdminKpis {
  appointmentsToday: number;
  appointmentsChangePct: number;
  admittedPatients: number;
  dischargesPending: number;
  bedsOccupied: number;
  bedsTotal: number;
  revenueToday: number;
  revenueChangePct: number;
}

export interface TodayAppointment {
  id: string;
  patientName: string;
  patientCode: string;
  doctorName: string;
  department: string;
  startsAt: string;
  status: QueueStatus;
}

export interface WardOccupancy {
  name: string;
  occupied: number;
  total: number;
}

export interface DoctorOnDuty {
  id: string;
  name: string;
  department: string;
  queue: number;
  state: DoctorState;
}

export interface AdminOverview {
  kpis: AdminKpis;
  appointments: TodayAppointment[];
  wards: WardOccupancy[];
  doctors: DoctorOnDuty[];
}
