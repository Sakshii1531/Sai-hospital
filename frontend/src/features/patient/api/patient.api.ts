import type { BookAppointmentInput, Doctor, PatientOverview, TimeSlot } from '../types';
import { mockDepartments, mockDoctors, mockOverview, mockSlots } from './patient.mock';

// TODO(backend): replace each body with `http.get/post(...)` from '@/lib/api-client'
// once the matching backend module exists. The signatures stay the same, so hooks
// and components don't change.
const latency = () => new Promise((resolve) => setTimeout(resolve, 300));

export const patientApi = {
  async getOverview(): Promise<PatientOverview> {
    await latency();
    return mockOverview();
  },
  async getDepartments(): Promise<string[]> {
    await latency();
    return mockDepartments;
  },
  async getDoctors(department: string): Promise<Doctor[]> {
    await latency();
    return mockDoctors.filter((d) => d.department === department);
  },
  async getSlots(_doctorId: string, day: string): Promise<TimeSlot[]> {
    await latency();
    return mockSlots(day);
  },
  async bookAppointment(
    input: BookAppointmentInput,
  ): Promise<{ id: string; token: number } & BookAppointmentInput> {
    await latency();
    return { id: crypto.randomUUID(), token: 15, ...input };
  },
};
