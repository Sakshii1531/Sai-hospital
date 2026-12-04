export const patientKeys = {
  all: ['patient'] as const,
  overview: () => [...patientKeys.all, 'overview'] as const,
  departments: () => [...patientKeys.all, 'departments'] as const,
  doctors: (department: string) => [...patientKeys.all, 'doctors', department] as const,
  slots: (doctorId: string, day: string) => [...patientKeys.all, 'slots', doctorId, day] as const,
};
