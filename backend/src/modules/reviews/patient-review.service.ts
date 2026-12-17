import { Types } from 'mongoose';

import { AppError, isDuplicateKeyError } from '../../core/errors.js';
import { AppointmentModel, type Appointment } from '../appointments/appointment.model.js';
import { appointmentService } from '../appointments/index.js';
import { notifyStaff } from '../inbox/index.js';
import { HomeCollectionBookingModel, type HomeCollectionBooking } from '../home-collection/booking.model.js';
import { LabOrderModel, type LabOrder } from '../lab-orders/lab-order.model.js';
import { userService } from '../users/index.js';
import { ReviewModel, type Review, type ReviewKind, type ReviewService } from './review.model.js';
import type { EditReviewInput, MyReviewDto, WriteReviewInput } from './review.validators.js';

/** Staff who look after reviews: a new one (or a changed one to publish again). */
async function tellStaff(r: Review, edited: boolean) {
  const about = [r.doctorName ?? r.tests?.join(', ') ?? r.topic, r.branchName].filter(Boolean).join(', ');
  const low = r.rating <= 2;
  await notifyStaff({
    permissions: ['content.manage'],
    event: edited ? 'staff.review_edited' : 'staff.review_written',
    title: low
      ? `${r.rating}-star review: please look into it`
      : edited
        ? 'Review changed, waiting to be published again'
        : r.pending
          ? 'New review waiting to be published'
          : 'New patient review',
    body: `${r.name} rated ${r.booking?.ref ?? 'a visit'}${about ? ` (${about})` : ''} ${r.rating} out of 5${r.text ? `: "${r.text.slice(0, 140)}${r.text.length > 140 ? '…' : ''}"` : '.'}`,
    link: '/admin/reviews',
    refId: r._id.toString(),
  });
}

/** How long after a booking is completed its review can be written, and changed. */
export const REVIEW_WINDOW_DAYS = 30;
const DAY_MS = 86_400_000;

const SERVICE_TOPIC: Record<ReviewService, string | undefined> = {
  hospital_visit: undefined, // the doctor's speciality
  video_consultation: 'Video consultation',
  home_visit: 'Doctor home visit',
  lab_test: 'Lab tests',
  home_collection: 'Home sample collection',
};

const WHAT: Record<ReviewKind, string> = {
  appointment: 'visit',
  lab_order: 'lab booking',
  home_collection: 'home sample collection',
};

type Named = { _id: Types.ObjectId; name: string } | null | undefined;

/** What a review is about, taken from the booking (the patient never picks it). */
interface Snapshot {
  patientId: string;
  completed: boolean;
  completedAt?: Date;
  ref: string;
  service: ReviewService;
  topic?: string;
  doctor?: { id: Types.ObjectId; name: string };
  branch?: { id: Types.ObjectId; name: string };
  department?: string;
  tests?: string[];
}

const ref = (n: Named) => (n ? { id: n._id, name: n.name } : undefined);

async function snapshot(kind: ReviewKind, id: string): Promise<Snapshot | null> {
  if (kind === 'appointment') {
    const a = await AppointmentModel.findById(id)
      .populate([
        { path: 'doctorId', select: 'name' },
        { path: 'departmentId', select: 'name' },
        { path: 'branchId', select: 'name' },
      ])
      .lean<Appointment>()
      .exec();
    if (!a) return null;
    const service: ReviewService =
      a.mode === 'video' ? 'video_consultation' : a.mode === 'home_visit' ? 'home_visit' : 'hospital_visit';
    const department = (a.departmentId as unknown as Named)?.name;
    return {
      patientId: a.patientId.toString(),
      completed: a.status === 'completed',
      completedAt: a.completedAt ?? a.endsAt,
      ref: `APT-${a._id.toString().slice(-8).toUpperCase()}`,
      service,
      topic: SERVICE_TOPIC[service] ?? department,
      doctor: ref(a.doctorId as unknown as Named),
      branch: ref(a.branchId as unknown as Named),
      ...(department && { department }),
    };
  }
  if (kind === 'lab_order') {
    const o = await LabOrderModel.findById(id)
      .populate({ path: 'branchId', select: 'name' })
      .lean<LabOrder>()
      .exec();
    if (!o) return null;
    return {
      patientId: o.patientId.toString(),
      completed: o.status === 'report_ready',
      completedAt: o.reportReadyAt ?? o.updatedAt,
      ref: o.orderNo,
      service: 'lab_test',
      topic: SERVICE_TOPIC.lab_test,
      branch: ref(o.branchId as unknown as Named),
      tests: o.items.filter((i) => !i.cancelledAt).map((i) => i.name),
    };
  }
  const b = await HomeCollectionBookingModel.findById(id)
    .populate({ path: 'branchId', select: 'name' })
    .lean<HomeCollectionBooking>()
    .exec();
  if (!b) return null;
  return {
    patientId: b.patientId.toString(),
    completed: b.status === 'completed',
    completedAt: b.completedAt ?? b.updatedAt,
    ref: b.bookingNo,
    service: 'home_collection',
    topic: SERVICE_TOPIC.home_collection,
    branch: ref(b.branchId as unknown as Named),
    tests: b.items.map((i) => i.name),
  };
}

/** "Asha Rao" → "Asha R.": what the website shows of the patient. */
export function displayName(full: string) {
  const parts = full.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'A patient';
  const first = parts[0]!;
  const last = parts.length > 1 ? parts.at(-1)! : '';
  return last ? `${first} ${last.charAt(0).toUpperCase()}.` : first;
}

const editableUntil = (r: Pick<Review, 'booking'>) =>
  r.booking ? new Date(r.booking.completedAt.getTime() + REVIEW_WINDOW_DAYS * DAY_MS) : undefined;

/** Only reviews with a comment, that the patient let the hospital show, wait for staff to publish. */
const needsModeration = (r: { showOnWebsite?: boolean; text?: string }) => Boolean(r.showOnWebsite && r.text);

function toMyReviewDto(r: Review): MyReviewDto {
  const until = editableUntil(r);
  const b = r.booking!;
  return {
    id: r._id.toString(),
    kind: b.kind,
    bookingId: b.id.toString(),
    bookingRef: b.ref,
    service: r.service!,
    about: r.doctorName ?? r.tests?.join(', ') ?? r.topic ?? '',
    ...(r.branchName && { branch: r.branchName }),
    rating: r.rating,
    ...(r.text && { comment: r.text }),
    showOnWebsite: r.showOnWebsite ?? false,
    status: r.isActive ? 'published' : r.pending ? 'pending' : 'private',
    ...(until && until.getTime() > Date.now() && { editableUntil: until.toISOString() }),
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

/** A visit's review is also its rating, which staff see on the doctor and the visit. */
async function mirrorToVisit(r: Pick<Review, 'booking' | 'rating' | 'text'>) {
  if (r.booking?.kind !== 'appointment') return;
  await appointmentService.writeFeedback(r.booking.id.toString(), {
    rating: r.rating,
    ...(r.text && { comment: r.text }),
  });
}

/** Patients reviewing their own completed bookings: one review per booking, editable for a while. */
export const patientReviewService = {
  /** Every review the patient wrote, newest first (a patient has at most a few hundred). */
  async mine(patientId: string) {
    const items = await ReviewModel.find({ patientId, source: 'patient' })
      .sort({ createdAt: -1 })
      .limit(500)
      .lean<Review[]>()
      .exec();
    return items.map(toMyReviewDto);
  },

  async write(patientId: string, { kind, bookingId, rating, comment, showOnWebsite }: WriteReviewInput) {
    const s = await snapshot(kind, bookingId);
    // Someone else's booking looks the same as a missing one.
    if (!s || s.patientId !== patientId) throw AppError.notFound('Booking not found');
    if (!s.completed) throw AppError.badRequest(`You can review this ${WHAT[kind]} once it is completed`);
    const completedAt = s.completedAt ?? new Date();
    if (Date.now() - completedAt.getTime() > REVIEW_WINDOW_DAYS * DAY_MS)
      throw AppError.badRequest(
        `Reviews can be written up to ${REVIEW_WINDOW_DAYS} days after the ${WHAT[kind]}`,
      );
    if (await ReviewModel.exists({ 'booking.kind': kind, 'booking.id': bookingId }))
      throw AppError.conflict(
        `You have already reviewed this ${WHAT[kind]}. You can edit your review instead.`,
      );

    const user = await userService.getById(patientId);
    const text = comment?.trim() || undefined;
    let review: Review;
    try {
      review = (
        await ReviewModel.create({
          source: 'patient',
          name: displayName(user.name),
          ...(s.topic && { topic: s.topic.slice(0, 60) }),
          rating,
          ...(text && { text }),
          order: 0,
          isActive: false,
          pending: needsModeration({ showOnWebsite, text }),
          showOnWebsite,
          patientId: new Types.ObjectId(patientId),
          booking: { kind, id: new Types.ObjectId(bookingId), ref: s.ref, completedAt },
          service: s.service,
          ...(s.doctor && { doctorId: s.doctor.id, doctorName: s.doctor.name }),
          ...(s.branch && { branchId: s.branch.id, branchName: s.branch.name }),
          ...(s.department && { departmentName: s.department }),
          ...(s.tests?.length && { tests: s.tests }),
        })
      ).toObject<Review>();
    } catch (err) {
      // Sent twice at once (two tabs, a double tap): the first one counts.
      if (isDuplicateKeyError(err))
        throw AppError.conflict(
          `You have already reviewed this ${WHAT[kind]}. You can edit your review instead.`,
        );
      throw err;
    }
    await mirrorToVisit(review);
    await tellStaff(review, false);
    return toMyReviewDto(review);
  },

  /**
   * Changes the patient's own review while the window is open. A changed review comes off the
   * website until staff look at it again.
   */
  async edit(patientId: string, id: string, input: EditReviewInput) {
    const review = await ReviewModel.findOne({ _id: id, patientId, source: 'patient' }).lean<Review>().exec();
    if (!review) throw AppError.notFound('Review not found');
    const until = editableUntil(review);
    if (!until || until.getTime() <= Date.now())
      throw AppError.badRequest(
        `A review can be changed for ${REVIEW_WINDOW_DAYS} days after the ${WHAT[review.booking!.kind]}`,
      );

    const text = input.comment === undefined ? review.text : input.comment.trim() || undefined;
    const rating = input.rating ?? review.rating;
    const showOnWebsite = input.showOnWebsite ?? review.showOnWebsite ?? false;
    const changed =
      text !== review.text || rating !== review.rating || showOnWebsite !== (review.showOnWebsite ?? false);
    if (!changed) return toMyReviewDto(review);

    const updated = await ReviewModel.findOneAndUpdate(
      { _id: id, patientId },
      {
        $set: {
          rating,
          showOnWebsite,
          ...(text && { text }),
          isActive: false,
          pending: needsModeration({ showOnWebsite, text }),
        },
        ...(!text && { $unset: { text: 1 } }),
      },
      { new: true, runValidators: true },
    )
      .lean<Review>()
      .exec();
    if (!updated) throw AppError.notFound('Review not found');
    await mirrorToVisit(updated);
    // Staff look again only when there is something to publish, or it turned into a bad rating.
    if (updated.pending || (updated.rating <= 2 && review.rating > 2)) await tellStaff(updated, true);
    return toMyReviewDto(updated);
  },

  /** A deleted account's reviews go with it (they carry the patient's name). */
  async removeAllFor(patientId: string) {
    await ReviewModel.deleteMany({ patientId }).exec();
  },
};
