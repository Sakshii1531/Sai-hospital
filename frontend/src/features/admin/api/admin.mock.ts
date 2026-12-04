/**
 * SAMPLE DATA. The appointments, wards and billing modules don't exist in the backend
 * yet. Delete this file once `admin.api.ts` calls real endpoints.
 */
import type { AdminOverview, QueueStatus } from '../types';

const today = (hours: number, minutes = 0) => {
  const d = new Date();
  d.setHours(hours, minutes, 0, 0);
  return d.toISOString();
};

const appt = (
  id: string,
  patientName: string,
  patientCode: string,
  doctorName: string,
  department: string,
  startsAt: string,
  status: QueueStatus,
) => ({ id, patientName, patientCode, doctorName, department, startsAt, status });

export const mockAdminOverview = (): AdminOverview => ({
  kpis: {
    appointmentsToday: 142,
    appointmentsChangePct: 12,
    admittedPatients: 86,
    dischargesPending: 9,
    bedsOccupied: 156,
    bedsTotal: 200,
    revenueToday: 480000,
    revenueChangePct: 6,
  },
  appointments: [
    appt('t1', 'Priya Sharma', 'SH-204518', 'Dr. Arjun Mehta', 'Cardiology', today(10, 30), 'in_consult'),
    appt('t2', 'Mohammed Irfan', 'SH-198003', 'Dr. Rahul Verma', 'Orthopaedics', today(10, 45), 'waiting'),
    appt('t3', 'Lakshmi Iyer', 'SH-205112', 'Dr. Neha Kulkarni', 'Dermatology', today(11), 'waiting'),
    appt('t4', 'Aarav Singh', 'SH-205230', 'Dr. Meera Nair', 'Paediatrics', today(9, 30), 'completed'),
    appt('t5', 'Sunil Patil', 'SH-187644', 'Dr. Arjun Mehta', 'Cardiology', today(9, 45), 'completed'),
    appt(
      't6',
      'Fatima Shaikh',
      'SH-201977',
      'Dr. Vikram Rao',
      'General medicine',
      today(11, 15),
      'cancelled',
    ),
    appt('t7', 'Rohan Desai', 'SH-205301', 'Dr. Vikram Rao', 'General medicine', today(11, 30), 'waiting'),
  ],
  wards: [
    { name: 'ICU', occupied: 18, total: 20 },
    { name: 'General ward', occupied: 84, total: 110 },
    { name: 'Maternity', occupied: 22, total: 30 },
    { name: 'Paediatrics', occupied: 12, total: 20 },
    { name: 'Private rooms', occupied: 20, total: 20 },
  ],
  doctors: [
    { id: 'd1', name: 'Dr. Arjun Mehta', department: 'Cardiology', queue: 12, state: 'in_consult' },
    { id: 'd4', name: 'Dr. Rahul Verma', department: 'Orthopaedics', queue: 8, state: 'available' },
    { id: 'd5', name: 'Dr. Meera Nair', department: 'Paediatrics', queue: 5, state: 'in_surgery' },
    { id: 'd3', name: 'Dr. Vikram Rao', department: 'General medicine', queue: 9, state: 'available' },
  ],
});
