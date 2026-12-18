import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';

import { appointmentKeys, useBookAppointment } from '@/features/appointments';
import { useCreateFamilyMember } from '@/features/family';
import { newEventId, useCreateHomeCollection } from '@/features/home-collection';
import { useCreateLabOrder } from '@/features/lab-orders';
import { payPath } from '@/features/payments';
import { useBookConsultation } from '@/features/teleconsult';

import { needsFasting, type BookingDraft } from './draft';
import type { Intake } from './intake';
import type { Person } from './person';

interface Submit {
  draft: BookingDraft;
  intake: Intake;
  person: Exclude<Person, { kind: 'unknown' }>;
  branchId: string;
  /** A checked membership number, or "none". */
  membership: string;
  /** Home sample collection: pay now, or the technician takes it. */
  paymentMode: 'online' | 'cash_on_collection';
}

/** Where to go once booked: the payment, or the booking itself when there is nothing to pay. */
export interface Booked {
  to: string;
  state?: object;
}

/** Makes the booking of the chosen service. Its time is then held while the patient pays. */
export function useSubmitBooking() {
  const queryClient = useQueryClient();
  const appointment = useBookAppointment();
  const consultation = useBookConsultation();
  const labOrder = useCreateLabOrder();
  const collection = useCreateHomeCollection();
  const familyMember = useCreateFamilyMember();
  // One key per attempt: a retried request can't book twice.
  const idempotencyKey = useRef(newEventId());

  return useMutation({
    mutationFn: async ({
      draft,
      intake,
      person,
      branchId,
      membership,
      paymentMode,
    }: Submit): Promise<Booked> => {
      let familyMemberId = person.kind === 'member' ? person.member.id : undefined;
      if (person.kind === 'new') {
        const added = await familyMember.mutateAsync({
          name: intake.name,
          relation: person.relation,
          ...(intake.dateOfBirth && { dateOfBirth: intake.dateOfBirth }),
          ...(draft.gender && { gender: draft.gender }),
        });
        familyMemberId = added.id;
      }
      const common = {
        intake,
        membership,
        leadSessionId: draft.sessionId,
        ...(familyMemberId && { familyMemberId }),
      };
      const { date, time, doctorId } = draft;
      const testIds = draft.tests.map((t) => t.id);

      switch (draft.service) {
        case 'doctor':
        case 'hospital': {
          const a = await appointment.mutateAsync({ ...common, doctorId, date, time, notes: intake.illness });
          return a.status === 'pending_payment'
            ? { to: payPath('appointment', a.id), state: { booked: true } }
            : { to: '/my-appointments', state: { booked: true } };
        }
        case 'video': {
          const c = await consultation.mutateAsync({
            ...common,
            doctorId,
            date,
            time,
            symptoms: intake.illness,
            ...(draft.concerns && { concerns: draft.concerns }),
            ...(draft.replacesId && { replacesId: draft.replacesId }),
          });
          return c.status === 'awaiting_payment'
            ? { to: payPath('appointment', c.appointment.id), state: { booked: true } }
            : { to: `/my-consultations/${c.id}`, state: { booked: true } };
        }
        case 'lab_test': {
          const o = await labOrder.mutateAsync({
            ...common,
            branchId,
            testIds,
            date,
            collectionWindow: draft.collectionWindow || (needsFasting(draft) ? 'fasting_morning' : 'anytime'),
            notes: intake.illness,
          });
          return o.paymentStatus === 'unpaid' && o.total > 0
            ? { to: payPath('lab_order', o.id), state: { booked: 'Lab tests booked!' } }
            : { to: '/my-reports' };
        }
        case 'home_sample': {
          const b = await collection.mutateAsync({
            ...common,
            idempotencyKey: idempotencyKey.current,
            testIds,
            patientDetails: {
              name: intake.name,
              phone: intake.phone,
              gender: draft.gender || 'other',
              ...(intake.dateOfBirth ? { dateOfBirth: intake.dateOfBirth } : { age: intake.age }),
            },
            address: { label: 'Home', ...draft.collectAt },
            date,
            slotStart: time,
            paymentMode,
            preparationAcknowledged: true,
            notes: intake.illness,
          });
          return b.status === 'pending_payment'
            ? { to: payPath('home_collection', b.id), state: { booked: true } }
            : { to: `/my-home-collections/${b.id}`, state: { booked: true } };
        }
        case '':
          throw new Error('No service chosen');
      }
    },
    onError: () => {
      // A refused booking (the time was just taken) needs a new key, and fresh times to pick from.
      idempotencyKey.current = newEventId();
      void queryClient.invalidateQueries({ queryKey: appointmentKeys.all });
      void queryClient.invalidateQueries({ queryKey: ['home-collection', 'slots'] });
    },
  });
}
