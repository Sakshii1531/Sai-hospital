import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';

import { http } from '@/lib/api-client';
import { CheckoutDismissed, openRazorpayCheckout } from '@/lib/razorpay';
import type { Payment, PaymentPurpose, QueryOf, Revenue, Schemas } from '@/types/api';

export const paymentKeys = {
  all: ['payments'] as const,
  config: ['payments', 'config'] as const,
  list: (params: QueryOf<'/payments'>) => ['payments', 'list', params] as const,
  mine: (params: QueryOf<'/payments/mine'>) => ['payments', 'mine', params] as const,
  one: (id: string) => ['payments', 'one', id] as const,
  payable: (item: PayableItem) => ['payments', 'payable', item.purpose, item.referenceId] as const,
  revenue: (params: QueryOf<'/payments/revenue'>) => ['payments', 'revenue', params] as const,
};

export interface PayableItem {
  purpose: PaymentPurpose;
  referenceId: string;
}

export interface RefundRef {
  id: string;
  refundId: string;
}

export const paymentsApi = {
  config: () => http.get<Schemas['PaymentConfig']>('/payments/config'),
  checkout: (body: Schemas['CheckoutRequest']) => http.post<Schemas['Checkout']>('/payments/checkout', body),
  verify: (body: Schemas['VerifyPaymentRequest']) => http.post<Payment>('/payments/verify', body),
  payable: (item: PayableItem) => http.get<Schemas['Payable']>('/payments/payable', { params: item }),
  createBill: (body: Schemas['CreateBillRequest']) => http.post<Schemas['Bill']>('/payments/bills', body),
  mineOne: (id: string) => http.get<Payment>(`/payments/mine/${id}`),
  completeMock: (id: string, outcome: 'success' | 'failure') =>
    http.post<Payment>(`/payments/mock/${id}/complete`, { outcome }),
  counter: (body: Schemas['CounterPaymentRequest']) => http.post<Payment>('/payments/counter', body),
  completeRefund: ({ id, refundId, ...body }: RefundRef & { reference?: string }) =>
    http.post<Payment>(`/payments/${id}/refunds/${refundId}/complete`, body),
  retryRefund: ({ id, refundId }: RefundRef) =>
    http.post<Payment>(`/payments/${id}/refunds/${refundId}/retry`),
  list: (params: QueryOf<'/payments'>) => http.getPage<Payment>('/payments', { params }),
  mine: (params: QueryOf<'/payments/mine'>) => http.getPage<Payment>('/payments/mine', { params }),
  revenue: (params: QueryOf<'/payments/revenue'>) => http.get<Revenue>('/payments/revenue', { params }),
};

/** Whether Razorpay is configured on the server. */
export function usePaymentConfig() {
  return useQuery({ queryKey: paymentKeys.config, queryFn: paymentsApi.config, staleTime: Infinity });
}

/** An item's amount and whether the patient can pay it now. */
export function usePayable(item: PayableItem) {
  return useQuery({ queryKey: paymentKeys.payable(item), queryFn: () => paymentsApi.payable(item) });
}

/** Groups an unpaid doctor visit and lab order into one bill, paid as purpose "combined". */
export function useCreateBill() {
  return useMutation({ mutationFn: paymentsApi.createBill });
}

/** One of the patient's payments (the result screen). */
export function useMyPayment(id: string) {
  return useQuery({ queryKey: paymentKeys.one(id), queryFn: () => paymentsApi.mineOne(id) });
}

export function usePayments(params: QueryOf<'/payments'>, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: paymentKeys.list(params),
    queryFn: () => paymentsApi.list(params),
    placeholderData: keepPreviousData,
    ...options,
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

/** The test gateway's success / failure buttons. */
export function useCompleteMockPayment() {
  const refresh = useRefreshAll();
  return useMutation({
    mutationFn: ({ id, outcome }: { id: string; outcome: 'success' | 'failure' }) =>
      paymentsApi.completeMock(id, outcome),
    onSettled: refresh,
  });
}

/** Testing: checkout and its outcome in one go, through the same server steps as the test gateway page. */
export function useMockPay() {
  const refresh = useRefreshAll();
  return useMutation({
    mutationFn: async ({ item, outcome }: { item: PayableItem; outcome: 'success' | 'failure' }) => {
      const checkout = await paymentsApi.checkout(item);
      if (checkout.gateway !== 'mock') throw new Error('Test payments are switched off');
      return paymentsApi.completeMock(checkout.paymentId, outcome);
    },
    onSettled: refresh,
  });
}

/**
 * Online payment, end to end: create the order on our server, let the patient pay, then show the
 * result screen.
 * - Razorpay: Checkout opens over the page and the server verifies its signed result. Resolves to
 *   null if the patient closes the window.
 * - Mock gateway (no Razorpay keys, outside production): opens the test payment page instead.
 */
export function usePayOnline() {
  const refresh = useRefreshAll();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: async (item: PayableItem) => {
      const checkout = await paymentsApi.checkout(item);
      if (checkout.gateway === 'mock') {
        await navigate(`/pay/gateway/${checkout.paymentId}`);
        return null;
      }
      try {
        const result = await openRazorpayCheckout({
          keyId: checkout.razorpayKeyId,
          orderId: checkout.razorpayOrderId,
          amountPaise: checkout.amountPaise,
          description: checkout.description,
          prefill: checkout.prefill,
        });
        const payment = await paymentsApi.verify({
          razorpayOrderId: result.razorpay_order_id,
          razorpayPaymentId: result.razorpay_payment_id,
          razorpaySignature: result.razorpay_signature,
        });
        await navigate(`/pay/result/${payment.id}`);
        return payment;
      } catch (error) {
        if (error instanceof CheckoutDismissed) return null;
        throw error;
      }
    },
    onSettled: refresh,
  });
}

/** Money handed back at the hospital. */
export function useCompleteRefund() {
  const refresh = useRefreshAll();
  return useMutation({ mutationFn: paymentsApi.completeRefund, onSuccess: refresh });
}

/** Asks the gateway again for a refund it refused. */
export function useRetryRefund() {
  const refresh = useRefreshAll();
  return useMutation({ mutationFn: paymentsApi.retryRefund, onSettled: refresh });
}

export function useRecordCounterPayment() {
  const refresh = useRefreshAll();
  return useMutation({ mutationFn: paymentsApi.counter, onSuccess: refresh });
}
