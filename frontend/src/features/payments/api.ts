import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { http } from '@/lib/api-client';
import { CheckoutDismissed, openRazorpayCheckout } from '@/lib/razorpay';
import type { Payment, PaymentPurpose, QueryOf, Revenue, Schemas } from '@/types/api';

export const paymentKeys = {
  all: ['payments'] as const,
  config: ['payments', 'config'] as const,
  list: (params: QueryOf<'/payments'>) => ['payments', 'list', params] as const,
  mine: (params: QueryOf<'/payments/mine'>) => ['payments', 'mine', params] as const,
  revenue: (params: QueryOf<'/payments/revenue'>) => ['payments', 'revenue', params] as const,
};

export const paymentsApi = {
  config: () => http.get<Schemas['PaymentConfig']>('/payments/config'),
  checkout: (body: Schemas['CheckoutRequest']) => http.post<Schemas['Checkout']>('/payments/checkout', body),
  verify: (body: Schemas['VerifyPaymentRequest']) => http.post<Payment>('/payments/verify', body),
  counter: (body: Schemas['CounterPaymentRequest']) => http.post<Payment>('/payments/counter', body),
  list: (params: QueryOf<'/payments'>) => http.getPage<Payment>('/payments', { params }),
  mine: (params: QueryOf<'/payments/mine'>) => http.getPage<Payment>('/payments/mine', { params }),
  revenue: (params: QueryOf<'/payments/revenue'>) => http.get<Revenue>('/payments/revenue', { params }),
};

/** Whether Razorpay is configured on the server. */
export function usePaymentConfig() {
  return useQuery({ queryKey: paymentKeys.config, queryFn: paymentsApi.config, staleTime: Infinity });
}

export function usePayments(params: QueryOf<'/payments'>) {
  return useQuery({
    queryKey: paymentKeys.list(params),
    queryFn: () => paymentsApi.list(params),
    placeholderData: keepPreviousData,
  });
}

export function useMyPayments(params: QueryOf<'/payments/mine'>) {
  return useQuery({
    queryKey: paymentKeys.mine(params),
    queryFn: () => paymentsApi.mine(params),
    placeholderData: keepPreviousData,
  });
}

export function useRevenue(params: QueryOf<'/payments/revenue'>) {
  return useQuery({
    queryKey: paymentKeys.revenue(params),
    queryFn: () => paymentsApi.revenue(params),
    placeholderData: keepPreviousData,
  });
}

/**
 * A payment changes the paid item (appointment, membership, lab order), receipts and the dashboard,
 * so refresh everything rather than tracking which feature owns what.
 */
function useRefreshAll() {
  const queryClient = useQueryClient();
  return () =>
    queryClient.invalidateQueries({
      predicate: (q) => q.queryKey[0] !== 'payments' || q.queryKey[1] !== 'config',
    });
}

/**
 * Online payment, end to end: create the order on our server, let the patient pay in Razorpay
 * Checkout, then have the server verify the signed result. Resolves to null if the patient closes
 * the window.
 */
export function usePayOnline() {
  const refresh = useRefreshAll();
  return useMutation({
    mutationFn: async (item: { purpose: PaymentPurpose; referenceId: string }) => {
      const checkout = await paymentsApi.checkout(item);
      try {
        const result = await openRazorpayCheckout({
          keyId: checkout.razorpayKeyId,
          orderId: checkout.razorpayOrderId,
          amountPaise: checkout.amountPaise,
          description: checkout.description,
          prefill: checkout.prefill,
        });
        return await paymentsApi.verify({
          razorpayOrderId: result.razorpay_order_id,
          razorpayPaymentId: result.razorpay_payment_id,
          razorpaySignature: result.razorpay_signature,
        });
      } catch (error) {
        if (error instanceof CheckoutDismissed) return null;
        throw error;
      }
    },
    onSettled: refresh,
  });
}

export function useRecordCounterPayment() {
  const refresh = useRefreshAll();
  return useMutation({ mutationFn: paymentsApi.counter, onSuccess: refresh });
}
