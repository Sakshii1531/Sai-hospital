import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { http } from '@/lib/api-client';
import type { CombinedBooking, QueryOf, Schemas } from '@/types/api';

type MineParams = QueryOf<'/bookings/mine'>;

/** Under "bookings", which every change to a visit or lab order refreshes too. */
export const bookingKeys = {
  all: ['bookings'] as const,
  mine: (params: MineParams) => ['bookings', 'mine', params] as const,
  one: (id: string) => ['bookings', 'one', id] as const,
};

const bookingsApi = {
  mine: (params: MineParams) => http.getPage<CombinedBooking>('/bookings/mine', { params }),
  get: (id: string) => http.get<CombinedBooking>(`/bookings/${id}`),
  create: (body: Schemas['CreateCombinedBookingRequest']) => http.post<CombinedBooking>('/bookings', body),
};

export function useMyBookings(params: MineParams, { enabled = true } = {}) {
  return useQuery({
    queryKey: bookingKeys.mine(params),
    queryFn: () => bookingsApi.mine(params),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
    enabled,
  });
}

/** One booking with both parts, refreshed every 15 seconds while something is still to happen. */
export function useBooking(id: string) {
  return useQuery({
    queryKey: bookingKeys.one(id),
    queryFn: () => bookingsApi.get(id),
    refetchInterval: ({ state }) =>
      state.data?.status === 'completed' || state.data?.status === 'cancelled' ? false : 15_000,
    refetchOnWindowFocus: true,
  });
}

/** Books a visit and lab tests together, or joins one the patient already has with the other. */
export function useCreateBooking() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: bookingsApi.create,
    onSuccess: () =>
      Promise.all(
        ['bookings', 'appointments', 'lab-orders', 'dashboard'].map((key) =>
          queryClient.invalidateQueries({ queryKey: [key] }),
        ),
      ),
  });
}
