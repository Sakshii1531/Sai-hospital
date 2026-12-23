import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';

import { appointmentKeys, useBookAppointment } from '@/features/appointments';
import { bookingPath, useCreateBooking } from '@/features/combined-booking';
import { useCreateFamilyMember } from '@/features/family';
import { newEventId, useCancelHomeCollection, useCreateHomeCollection } from '@/features/home-collection';
import { useBookHomeVisit } from '@/features/home-visits';
import { useCancelLabOrder, useCreateLabOrder } from '@/features/lab-orders';
import { payPath, useCreateBill } from '@/features/payments';
import { useBookConsultation } from '@/features/teleconsult';

import {
  addOnAtHome,
  addOnCollectedAtHome,
  addOnDate,
  chosenAddOn,
  needsFasting,
  type BookingDraft,
} from './draft';
import type { Intake } from './intake';
import type { Person } from './person';

interface Submit {
  draft: BookingDraft;
  intake: Intake;
  person: Exclude<Person, { kind: 'unknown' }>;
  branchId: string;
  /** A checked membership number, or "none". */
  membership: string;
}

/** Where to go once booked: the payment, or the booking itself when there is nothing to pay. */
export interface Booked {
  to: string;
  state?: object;
}

/** One booked part and whether it waits for an online payment. */
interface Part {
  purpose: 'appointment' | 'lab_order' | 'home_collection' | 'home_visit';
  referenceId: string;
  due: boolean;
}

const BOOKED = { booked: true };
const UNDO_REASON = 'The other part of the booking could not be made';

/**
 * Makes the booking of the chosen service, and of the one added to it. Two services are kept as
 * two linked bookings (one combined booking) and paid online together, in one payment. Their
 * times are held while the patient pays.
 */
export function useSubmitBooking() {
  const queryClient = useQueryClient();
  const appointment = useBookAppointment();
  const consultation = useBookConsultation();
  const homeVisit = useBookHomeVisit();
  const labOrder = useCreateLabOrder();
  const collection = useCreateHomeCollection();
  const combined = useCreateBooking();
  const cancelLabOrder = useCancelLabOrder();
  const cancelCollection = useCancelHomeCollection();
  const bill = useCreateBill();
  const familyMember = useCreateFamilyMember();
  // One key per attempt: a retried request can't book twice.
  const idempotencyKey = useRef(newEventId());

  /**
   * Two parts: one payment for all that is due, then back to the booking (`page`). A bill that
   * can't be made leaves both booked, each payable from the booking page.
   */
  const payFor = async (parts: Part[], page: string): Promise<Booked> => {
    const due = parts.filter((p) => p.due);
    const state = { ...BOOKED, back: page };
    if (due.length === 0) return { to: page };
    if (due.length === 1) return { to: payPath(due[0]!.purpose, due[0]!.referenceId), state };
    try {
      const b = await bill.mutateAsync({
        items: due.map(({ purpose, referenceId }) => ({ purpose, referenceId })),
      });
      return { to: payPath('combined', b.id), state };
    } catch {
      return { to: page };
    }
  };

  /**
   * Two parts booked one after the other: linked into one booking. Should that fail, both stand on
   * their own (still paid together), so the booking is not lost.
   */
  const link = async (
    body: { appointmentId: string } & ({ labOrderId: string } | { homeCollectionId: string }),
  ) => {
    try {
      return (await combined.mutateAsync(body)).id;
    } catch {
      return undefined;
    }
  };

  return useMutation({
    mutationFn: async ({ draft, intake, person, branchId, membership }: Submit): Promise<Booked> => {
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
      const { date, time, doctorId, addOn } = draft;
      const testIds = draft.tests.map((t) => t.id);
      const fastingWindow = (tests: Pick<BookingDraft, 'tests'>) =>
        needsFasting(tests) ? 'fasting_morning' : 'anytime';
      const extra = chosenAddOn(draft);
      const labDue = (o: { paymentStatus: string; total: number }) =>
        o.paymentStatus === 'unpaid' && o.total > 0;

      // Paid online, like every booking made here: no cash to the technician.
      const bookCollection = (tests: BookingDraft['tests'], day: string, slotStart: string) =>
        collection.mutateAsync({
          ...common,
          idempotencyKey: idempotencyKey.current,
          testIds: tests.map((t) => t.id),
          patientDetails: {
            name: intake.name,
            phone: intake.phone,
            gender: draft.gender || 'other',
            ...(intake.dateOfBirth ? { dateOfBirth: intake.dateOfBirth } : { age: intake.age }),
          },
          address: { label: 'Home', ...draft.collectAt },
          date: day,
          slotStart,
          paymentMode: 'online',
          preparationAcknowledged: true,
          notes: intake.illness,
        });
      const collectionPart = (b: { id: string; status: string }): Part => ({
        purpose: 'home_collection',
        referenceId: b.id,
        due: b.status === 'pending_payment',
      });
      const undoCollection = (id: string) => async (err: unknown) => {
        await cancelCollection.mutateAsync({ id, reason: UNDO_REASON }).catch(() => undefined);
        throw err;
      };

      // A doctor, and the tests collected at home: the collection first, let go again if the doctor
      // can't be booked; then the two linked, and paid together.
      const atTheHospital = draft.service === 'doctor' || draft.service === 'hospital';
      if (addOnCollectedAtHome(draft) && (atTheHospital || draft.service === 'video')) {
        const b = await bookCollection(addOn.tests, addOnDate(draft), addOn.time);
        const home = `/my-home-collections/${b.id}`;
        if (draft.service === 'video') {
          const c = await consultation
            .mutateAsync({
              ...common,
              doctorId,
              date,
              time,
              symptoms: intake.illness,
              ...(draft.concerns && { concerns: draft.concerns }),
              ...(draft.replacesId && { replacesId: draft.replacesId }),
            })
            .catch(undoCollection(b.id));
          const linked = await link({ appointmentId: c.appointment.id, homeCollectionId: b.id });
          return payFor(
            [
              { purpose: 'appointment', referenceId: c.appointment.id, due: c.status === 'awaiting_payment' },
              collectionPart(b),
            ],
            linked ? bookingPath(linked) : `/my-consultations/${c.id}`,
          );
        }
        const a = await appointment
          .mutateAsync({ ...common, doctorId, date, time, notes: intake.illness })
          .catch(undoCollection(b.id));
        const linked = await link({ appointmentId: a.id, homeCollectionId: b.id });
        return payFor(
          [
            { purpose: 'appointment', referenceId: a.id, due: a.status === 'pending_payment' },
            collectionPart(b),
          ],
          linked ? bookingPath(linked) : home,
        );
      }

      // A hospital visit and lab tests at its branch: one booking of both, made all at once.
      const visitAndLab =
        (extra === 'lab' && (draft.service === 'doctor' || draft.service === 'hospital')) ||
        (extra === 'doctor' && draft.service === 'lab_test');
      if (visitAndLab) {
        const visit =
          extra === 'lab'
            ? { doctorId, date, time }
            : { doctorId: addOn.doctorId, date: addOnDate(draft), time: addOn.time };
        const lab =
          extra === 'lab'
            ? {
                testIds: addOn.tests.map((t) => t.id),
                date: addOnDate(draft),
                collectionWindow: addOn.collectionWindow || fastingWindow(addOn),
              }
            : { testIds, date, collectionWindow: draft.collectionWindow || fastingWindow(draft) };
        const b = await combined.mutateAsync({
          ...common,
          branchId,
          appointment: { ...visit, notes: intake.illness },
          lab: { ...lab, notes: intake.illness },
        });
        const a = b.appointment;
        const o = b.labOrder!; // booked with tests at the lab
        return payFor(
          [
            { purpose: 'appointment', referenceId: a.id, due: a.status === 'pending_payment' },
            { purpose: 'lab_order', referenceId: o.id, due: labDue(o) },
          ],
          bookingPath(b.id),
        );
      }

      switch (draft.service) {
        case 'doctor':
        case 'hospital': {
          const a = await appointment.mutateAsync({ ...common, doctorId, date, time, notes: intake.illness });
          return a.status === 'pending_payment'
            ? { to: payPath('appointment', a.id), state: BOOKED }
            : { to: '/my-appointments', state: BOOKED };
        }
        case 'video': {
          // Added tests first: if the call can't be booked they are let go again.
          const o =
            extra === 'lab'
              ? await labOrder.mutateAsync({
                  ...common,
                  branchId,
                  testIds: addOn.tests.map((t) => t.id),
                  date: addOnDate(draft),
                  collectionWindow: addOn.collectionWindow || fastingWindow(addOn),
                  notes: intake.illness,
                })
              : undefined;
          const c = await consultation
            .mutateAsync({
              ...common,
              doctorId,
              date,
              time,
              symptoms: intake.illness,
              ...(draft.concerns && { concerns: draft.concerns }),
              ...(draft.replacesId && { replacesId: draft.replacesId }),
            })
            .catch(async (err: unknown) => {
              if (o)
                await cancelLabOrder.mutateAsync({ id: o.id, reason: UNDO_REASON }).catch(() => undefined);
              throw err;
            });
          const call = `/my-consultations/${c.id}`;
          if (!o)
            return c.status === 'awaiting_payment'
              ? { to: payPath('appointment', c.appointment.id), state: BOOKED }
              : { to: call, state: BOOKED };
          const linked = await link({ appointmentId: c.appointment.id, labOrderId: o.id });
          return payFor(
            [
              { purpose: 'appointment', referenceId: c.appointment.id, due: c.status === 'awaiting_payment' },
              { purpose: 'lab_order', referenceId: o.id, due: labDue(o) },
            ],
            linked ? bookingPath(linked) : call,
          );
        }
        case 'home_visit': {
          // The doctor at the patient's door: held until paid online, like everything booked here.
          const visit = (homeCollectionBookingId?: string) =>
            homeVisit.mutateAsync({
              ...common,
              doctorId,
              date,
              time,
              address: { label: 'Home', ...draft.collectAt },
              contactPhone: intake.phone,
              symptoms: intake.illness,
              ...(homeCollectionBookingId && { homeCollectionBookingId }),
            });
          const visitPart = (v: { id: string; status: string; pricing: { total: number } }): Part => ({
            purpose: 'home_visit',
            referenceId: v.id,
            due: v.status === 'pending_payment' && v.pricing.total > 0,
          });
          if (extra !== 'lab') {
            const v = await visit();
            return visitPart(v).due
              ? { to: payPath('home_visit', v.id), state: BOOKED }
              : { to: `/my-home-visits/${v.id}`, state: BOOKED };
          }
          if (addOnCollectedAtHome(draft)) {
            // Samples at the same address: the collection first, let go again if the doctor can't come.
            const b = await bookCollection(addOn.tests, addOnDate(draft), addOn.time);
            const v = await visit(b.id).catch(undoCollection(b.id));
            const linked = await link({ appointmentId: v.appointmentId, homeCollectionId: b.id });
            return payFor(
              [visitPart(v), collectionPart(b)],
              linked ? bookingPath(linked) : `/my-home-visits/${v.id}`,
            );
          }
          // Tests at the hospital lab of the branch chosen.
          const o = await labOrder.mutateAsync({
            ...common,
            branchId,
            testIds: addOn.tests.map((t) => t.id),
            date: addOnDate(draft),
            collectionWindow: addOn.collectionWindow || fastingWindow(addOn),
            notes: intake.illness,
          });
          const v = await visit().catch(async (err: unknown) => {
            await cancelLabOrder.mutateAsync({ id: o.id, reason: UNDO_REASON }).catch(() => undefined);
            throw err;
          });
          const linked = await link({ appointmentId: v.appointmentId, labOrderId: o.id });
          return payFor(
            [visitPart(v), { purpose: 'lab_order', referenceId: o.id, due: labDue(o) }],
            linked ? bookingPath(linked) : `/my-home-visits/${v.id}`,
          );
        }
        case 'lab_test': {
          const o = await labOrder.mutateAsync({
            ...common,
            branchId,
            testIds,
            date,
            collectionWindow: draft.collectionWindow || fastingWindow(draft),
            notes: intake.illness,
          });
          return labDue(o)
            ? { to: payPath('lab_order', o.id), state: { booked: 'Lab tests booked!' } }
            : { to: '/my-reports' };
        }
        case 'home_sample': {
          const b = await bookCollection(draft.tests, date, time);
          const home = `/my-home-collections/${b.id}`;
          if (extra !== 'doctor')
            return collectionPart(b).due
              ? { to: payPath('home_collection', b.id), state: BOOKED }
              : { to: home, state: BOOKED };
          // The added doctor: if they can't be booked, the collection is let go again.
          const undo = undoCollection(b.id);
          if (addOnAtHome(draft)) {
            const v = await homeVisit
              .mutateAsync({
                ...common,
                doctorId: addOn.doctorId,
                date: addOnDate(draft),
                time: addOn.time,
                address: { label: 'Home', ...draft.collectAt },
                contactPhone: intake.phone,
                symptoms: intake.illness,
                // Also shown on the home visit's own page.
                homeCollectionBookingId: b.id,
              })
              .catch(undo);
            const linked = await link({ appointmentId: v.appointmentId, homeCollectionId: b.id });
            return payFor(
              [
                collectionPart(b),
                {
                  purpose: 'home_visit',
                  referenceId: v.id,
                  due: v.status === 'pending_payment' && v.pricing.total > 0,
                },
              ],
              linked ? bookingPath(linked) : home,
            );
          }
          const a = await appointment
            .mutateAsync({
              ...common,
              doctorId: addOn.doctorId,
              date: addOnDate(draft),
              time: addOn.time,
              notes: intake.illness,
            })
            .catch(undo);
          const linked = await link({ appointmentId: a.id, homeCollectionId: b.id });
          return payFor(
            [
              collectionPart(b),
              { purpose: 'appointment', referenceId: a.id, due: a.status === 'pending_payment' },
            ],
            linked ? bookingPath(linked) : home,
          );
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
      void queryClient.invalidateQueries({ queryKey: ['home-visits'] });
    },
  });
}
