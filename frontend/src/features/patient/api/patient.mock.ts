/**
 * SAMPLE DATA. The appointments, lab, pharmacy and billing modules don't exist in the
 * backend yet. Delete this file once `patient.api.ts` calls real endpoints.
 */
import type { Doctor, PatientOverview, TimeSlot } from '../types';

const at = (daysFromNow: number, hours: number, minutes = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + daysFromNow);
  d.setHours(hours, minutes, 0, 0);
  return d.toISOString();
};

export const mockOverview = (): PatientOverview => {
  const upcoming = [
    {
      id: 'a1',
      doctorName: 'Dr. Arjun Mehta',
      department: 'Cardiology',
      startsAt: at(2, 10, 30),
      location: 'OPD Block B, Room 204',
      token: 14,
      status: 'confirmed' as const,
    },
    {
      id: 'a2',
      doctorName: 'Dr. Neha Kulkarni',
      department: 'Dermatology',
      startsAt: at(11, 16),
      location: 'Video consultation',
      status: 'pending' as const,
    },
    {
      id: 'a3',
      doctorName: 'Dr. Rahul Verma',
      department: 'Orthopaedics',
      startsAt: at(30, 11, 15),
      location: 'OPD Block A, Room 112',
      status: 'confirmed' as const,
    },
  ];
  return {
    nextAppointment: upcoming[0] ?? null,
    upcomingAppointments: upcoming,
    labReports: [
      { id: 'r1', name: 'Complete blood count', collectedAt: at(-2, 9), status: 'ready' },
      { id: 'r2', name: 'Lipid profile', collectedAt: at(-2, 9), status: 'ready' },
      { id: 'r3', name: 'Chest X-ray', collectedAt: at(-1, 12), status: 'processing' },
    ],
    prescriptions: [
      { id: 'p1', medicine: 'Atorvastatin 10 mg', dosage: '1 tablet · after dinner', daysLeft: 18 },
      { id: 'p2', medicine: 'Metoprolol 25 mg', dosage: '1 tablet · morning', daysLeft: 18 },
      { id: 'p3', medicine: 'Vitamin D3 60K', dosage: '1 capsule · weekly', daysLeft: 21 },
    ],
    billing: {
      outstanding: 2450,
      invoiceNo: 'INV-30871',
      dueDate: at(11, 0),
      lastPayment: { amount: 1200, paidAt: at(-12, 11), method: 'UPI' },
    },
  };
};

export const mockDepartments = [
  'Cardiology',
  'General medicine',
  'Orthopaedics',
  'Paediatrics',
  'Dermatology',
];

export const mockDoctors: Doctor[] = [
  {
    id: 'd1',
    name: 'Dr. Arjun Mehta',
    department: 'Cardiology',
    qualification: 'MD, DM Cardiology',
    experienceYears: 14,
    fee: 800,
  },
  {
    id: 'd2',
    name: 'Dr. Sunita Kapoor',
    department: 'Cardiology',
    qualification: 'MD Cardiology',
    experienceYears: 9,
    fee: 700,
  },
  {
    id: 'd3',
    name: 'Dr. Vikram Rao',
    department: 'General medicine',
    qualification: 'MD Medicine',
    experienceYears: 11,
    fee: 500,
  },
  {
    id: 'd4',
    name: 'Dr. Rahul Verma',
    department: 'Orthopaedics',
    qualification: 'MS Orthopaedics',
    experienceYears: 12,
    fee: 700,
  },
  {
    id: 'd5',
    name: 'Dr. Meera Nair',
    department: 'Paediatrics',
    qualification: 'MD Paediatrics',
    experienceYears: 8,
    fee: 600,
  },
  {
    id: 'd6',
    name: 'Dr. Neha Kulkarni',
    department: 'Dermatology',
    qualification: 'MD Dermatology',
    experienceYears: 7,
    fee: 600,
  },
];

export const mockSlots = (day: string): TimeSlot[] => {
  const base = new Date(day);
  return [
    [9, 30],
    [10, 0],
    [10, 30],
    [11, 30],
    [12, 0],
    [16, 30],
  ].map(([h, m], i) => {
    const d = new Date(base);
    d.setHours(h!, m!, 0, 0);
    return { startsAt: d.toISOString(), available: (i + base.getDate()) % 4 !== 1 };
  });
};
