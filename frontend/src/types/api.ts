/**
 * API contract types. Schemas come from the backend's OpenAPI document via
 * `npm run api:types`. Never hand-write a type the backend already defines.
 */
import type { components, paths } from './api.generated';

export type Schemas = components['schemas'];

/** Query params of a GET endpoint, e.g. `QueryOf<'/doctors'>`. */
export type QueryOf<P extends keyof paths> = paths[P] extends { get: { parameters: { query?: infer Q } } }
  ? NonNullable<Q>
  : never;

export type User = Schemas['User'];
export type Role = User['role'];
/** An admin-panel permission, e.g. `appointments.manage`. */
export type Permission = Schemas['Permission'];
/** The admin role and permissions a session was issued with (none for patients). */
export type Access = Schemas['Access'];
export type AdminRole = Schemas['Role'];
export type PermissionCatalogue = Schemas['PermissionCatalogue'];
export type Branch = Schemas['Branch'];
export type Department = Schemas['Department'];
export type Doctor = Schemas['Doctor'];
export type DiagnosticTest = Schemas['DiagnosticTest'];
export type MembershipPlan = Schemas['MembershipPlan'];
export type PlanBenefit = MembershipPlan['benefits'][number];
export type BenefitKey = PlanBenefit['key'];
export type Appointment = Schemas['Appointment'];
export type AppointmentStatus = Appointment['status'];
/** A hospital visit with what the doctor wrote about it. */
export type Visit = Schemas['Visit'];
export type AppointmentQuote = Schemas['AppointmentQuote'];
export type PrescriptionListItem = Schemas['PrescriptionListItem'];
export type QueueStatus = Schemas['QueueStatus'];
export type QueueBoard = Schemas['QueueBoard'];
/** A visit as the reception sees it: nothing clinical. */
export type DeskVisit = Schemas['DeskVisit'];
export type DeskLab = Schemas['DeskLab'];
export type DeskArrival = Schemas['DeskArrival'];
export type DeskArrivalDetails = Schemas['DeskArrivalDetails'];
export type DeskPart = 'visit' | 'lab';
export type DeskDoctor = Schemas['DeskDoctor'];
/** The patient's earlier visits and reports, for the doctor seeing them. */
export type VisitHistory = Schemas['VisitHistory'];
export type MissedAppointments = Schemas['MissedAppointments'];
export type Membership = Schemas['Membership'];
/** A membership with the benefits it has given so far, for staff about to cancel it. */
export type MembershipDetails = Schemas['MembershipDetails'];
export type MemberVerification = Schemas['MemberVerification'];
export type LabOrder = Schemas['LabOrder'];
export type LabOrderStatus = LabOrder['status'];
export type CombinedBooking = Schemas['CombinedBooking'];
export type LabQueue = Schemas['LabQueue'];
export type LabTicket = LabQueue['tickets'][number];
export type SampleCard = Schemas['SampleCard'];
export type DoctorLab = Schemas['DoctorLab'];
export type Payment = Schemas['Payment'];
export type PaymentMethod = Payment['method'];
export type PaymentPurpose = Payment['purpose'];
export type Revenue = Schemas['Revenue'];
export type SiteSettings = Schemas['SiteSettings'];
export type AboutPage = Schemas['AboutPage'];
export type Faq = Schemas['Faq'];
export type Banner = Schemas['Banner'];
export type Announcement = Schemas['Announcement'];
export type Blog = Schemas['Blog'];
export type BlogSummary = Schemas['BlogSummary'];
export type Review = Schemas['Review'];
export type PaginationMeta = Schemas['PaginationMeta'];
export type ApiErrorBody = Schemas['ApiError']['error'];

export interface ApiSuccess<T> {
  success: true;
  data: T;
  meta?: PaginationMeta;
}

export interface Paginated<T> {
  items: T[];
  meta: PaginationMeta;
}
export type SupportConversation = Schemas['SupportConversation'];
export type SupportMessage = Schemas['SupportMessage'];
export type StartChatResult = Schemas['StartChatResult'];

// Video consultations
export type Consultation = Schemas['Consultation'];
export type ConsultationStatus = Consultation['status'];
export type Prescription = Schemas['Prescription'];
export type TeleconsultSettings = Schemas['TeleconsultSettings'];
export type RoomState = Schemas['RoomState'];
export type JoinRoom = Schemas['JoinRoom'];
export type RoomSignal = RoomState['signals'][number];
