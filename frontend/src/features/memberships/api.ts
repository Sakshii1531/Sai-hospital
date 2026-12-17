import { createResource } from '@/lib/resource';
import type { MembershipPlan, QueryOf, Schemas } from '@/types/api';

export const plansResource = createResource<
  MembershipPlan,
  Schemas['CreateMembershipPlanRequest'],
  Schemas['UpdateMembershipPlanRequest'],
  QueryOf<'/memberships/plans'>
>('/memberships/plans');

export const usePlans = plansResource.useList;
export const usePlan = plansResource.useOne;
export const useCreatePlan = plansResource.useCreate;
export const useUpdatePlan = plansResource.useUpdate;
