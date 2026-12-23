import type { Request, Response } from 'express';

import { API_V1_PREFIX } from '../../config/constants.js';
import { sendNoContent, sendSuccess, type PaginationMeta } from '../../core/http/response.js';
import type { IdParams } from '../../core/http/schemas.js';
import { currentUser } from '../../core/middleware/authenticate.js';
import { leadService } from '../leads/index.js';
import type { AuthUser } from '../../core/auth/jwt.js';
import { addressService } from './address.service.js';
import { bookingService } from './booking.service.js';
import { visitService } from './visit.service.js';
import { labService } from './lab.service.js';
import { refundService } from './refund.service.js';
import { homeCollectionSettingsService } from './settings.service.js';
import { technicianService } from './technician.service.js';
import type {
  AssignInput,
  BookingReportParams,
  CancelBookingInput,
  CollectInput,
  CreateAddressInput,
  BookingDto,
  CreateBookingInput,
  CreateTechnicianInput,
  DelayInput,
  FailVisitInput,
  HandoverInput,
  ListBookingsQuery,
  ListRefundsQuery,
  ListSamplesQuery,
  ListTechniciansQuery,
  ManualRefundInput,
  MyBookingsQuery,
  QuoteInput,
  ReasonInput,
  RejectSampleInput,
  RescheduleInput,
  VisitLabInput,
  SampleStatusInput,
  SlotsQuery,
  VisitStatusInput,
  UpdateAddressInput,
  UpdateHomeCollectionSettingsInput,
  UpdateTechnicianInput,
} from './home-collection.validators.js';

const apiBaseUrl = (req: Request) => `${req.protocol}://${req.get('host')}${API_V1_PREFIX}`;
const id = (req: Request) => (req.params as IdParams).id;
const page = <T>(res: Response, { items, meta }: { items: T[]; meta: PaginationMeta }) =>
  sendSuccess(res, items, { meta });

/** The unfinished booking this one came from is done, or waits for its payment. */
const attachLead = (sessionId: string | undefined, b: BookingDto, actor: AuthUser) =>
  leadService.attachBooking(
    sessionId,
    {
      purpose: 'home_collection',
      referenceId: b.id,
      amount: b.pricing.total,
      holdUntil: b.holdExpiresAt,
      confirmed: b.status !== 'pending_payment',
    },
    actor,
  );

export const homeCollectionController = {
  // public
  async config(_req: Request, res: Response) {
    sendSuccess(res, await homeCollectionSettingsService.publicConfig());
  },
  async serviceability(req: Request, res: Response) {
    sendSuccess(res, await bookingService.serviceability((req.query as { pincode: string }).pincode));
  },

  // addresses
  async listAddresses(req: Request, res: Response) {
    sendSuccess(res, await addressService.listMine(currentUser(req).id));
  },
  async createAddress(req: Request, res: Response) {
    sendSuccess(res, await addressService.create(currentUser(req).id, req.body as CreateAddressInput), {
      status: 201,
    });
  },
  async updateAddress(req: Request, res: Response) {
    sendSuccess(
      res,
      await addressService.update(currentUser(req).id, id(req), req.body as UpdateAddressInput),
    );
  },
  async removeAddress(req: Request, res: Response) {
    await addressService.remove(currentUser(req).id, id(req));
    sendNoContent(res);
  },

  // booking
  async slots(req: Request, res: Response) {
    sendSuccess(res, await bookingService.slots(req.query as unknown as SlotsQuery, req.user));
  },
  async quote(req: Request, res: Response) {
    sendSuccess(res, await bookingService.quote(req.body as QuoteInput, currentUser(req)));
  },
  async create(req: Request, res: Response) {
    const input = req.body as CreateBookingInput;
    const booked = await bookingService.create(input, currentUser(req));
    await attachLead(input.leadSessionId, booked, currentUser(req));
    sendSuccess(res, booked, { status: 201 });
  },
  async listMine(req: Request, res: Response) {
    page(res, await bookingService.listMine(currentUser(req).id, req.query as unknown as MyBookingsQuery));
  },
  async getById(req: Request, res: Response) {
    sendSuccess(res, await bookingService.getById(id(req), currentUser(req)));
  },
  async cancel(req: Request, res: Response) {
    sendSuccess(res, await bookingService.cancel(id(req), req.body as CancelBookingInput, currentUser(req)));
  },
  async reschedule(req: Request, res: Response) {
    sendSuccess(res, await bookingService.reschedule(id(req), req.body as RescheduleInput, currentUser(req)));
  },
  async visitLab(req: Request, res: Response) {
    sendSuccess(res, await bookingService.visitLab(id(req), req.body as VisitLabInput, currentUser(req)));
  },
  async payOnCollection(req: Request, res: Response) {
    const booked = await bookingService.payOnCollection(id(req), currentUser(req));
    await attachLead(undefined, booked, currentUser(req));
    sendSuccess(res, booked);
  },
  async reportLink(req: Request, res: Response) {
    const { id: bookingId, reportId } = req.params as BookingReportParams;
    sendSuccess(res, await labService.reportLink(bookingId, reportId, currentUser(req), apiBaseUrl(req)));
  },

  // admin
  async list(req: Request, res: Response) {
    page(res, await bookingService.list(req.query as unknown as ListBookingsQuery));
  },
  async summary(_req: Request, res: Response) {
    sendSuccess(res, await bookingService.summary());
  },
  async activity(req: Request, res: Response) {
    sendSuccess(res, await bookingService.activity(id(req)));
  },
  async approve(req: Request, res: Response) {
    sendSuccess(res, await bookingService.approve(id(req), currentUser(req)));
  },
  async reject(req: Request, res: Response) {
    sendSuccess(
      res,
      await bookingService.reject(id(req), (req.body as ReasonInput).reason, currentUser(req)),
    );
  },
  async technicianOptions(req: Request, res: Response) {
    sendSuccess(res, await bookingService.technicianOptions(id(req)));
  },
  async assign(req: Request, res: Response) {
    sendSuccess(
      res,
      await bookingService.assign(id(req), (req.body as AssignInput).technicianId, currentUser(req)),
    );
  },
  async manualRefund(req: Request, res: Response) {
    const { amount, reason } = req.body as ManualRefundInput;
    sendSuccess(res, await bookingService.refund(id(req), amount, reason, currentUser(req)));
  },
  async getSettings(_req: Request, res: Response) {
    sendSuccess(res, await homeCollectionSettingsService.toDto(await homeCollectionSettingsService.get()));
  },
  async updateSettings(req: Request, res: Response) {
    sendSuccess(
      res,
      await bookingService.updateSettings(req.body as UpdateHomeCollectionSettingsInput, currentUser(req)),
    );
  },
  async listTechnicians(req: Request, res: Response) {
    page(res, await technicianService.list(req.query as unknown as ListTechniciansQuery));
  },
  async getTechnician(req: Request, res: Response) {
    sendSuccess(res, await technicianService.getById(id(req)));
  },
  async createTechnician(req: Request, res: Response) {
    sendSuccess(res, await technicianService.create(req.body as CreateTechnicianInput), { status: 201 });
  },
  async updateTechnician(req: Request, res: Response) {
    sendSuccess(res, await bookingService.updateTechnician(id(req), req.body as UpdateTechnicianInput));
  },
  async listRefunds(req: Request, res: Response) {
    page(res, await refundService.list(req.query as unknown as ListRefundsQuery));
  },
  async retryRefund(req: Request, res: Response) {
    sendSuccess(res, await refundService.retry(id(req), currentUser(req)));
  },
  async refundProcessed(req: Request, res: Response) {
    sendSuccess(
      res,
      await refundService.markProcessed(
        id(req),
        (req.body as { reference: string }).reference,
        currentUser(req),
      ),
    );
  },

  // the visit (admin records what the technician reports)
  async visitStatus(req: Request, res: Response) {
    sendSuccess(
      res,
      await visitService.updateStatus(id(req), req.body as VisitStatusInput, currentUser(req)),
    );
  },
  async visitDelay(req: Request, res: Response) {
    sendSuccess(res, await visitService.delay(id(req), req.body as DelayInput, currentUser(req)));
  },
  async visitCollect(req: Request, res: Response) {
    sendSuccess(res, await visitService.collect(id(req), req.body as CollectInput, currentUser(req)));
  },
  async visitFail(req: Request, res: Response) {
    sendSuccess(res, await visitService.fail(id(req), req.body as FailVisitInput, currentUser(req)));
  },
  async visitHandover(req: Request, res: Response) {
    sendSuccess(res, await visitService.handover(id(req), req.body as HandoverInput, currentUser(req)));
  },

  // laboratory
  async labSamples(req: Request, res: Response) {
    page(res, await labService.listSamples(req.query as unknown as ListSamplesQuery));
  },
  async labSampleStatus(req: Request, res: Response) {
    sendSuccess(res, await labService.updateSample(id(req), req.body as SampleStatusInput, currentUser(req)));
  },
  async labRejectSample(req: Request, res: Response) {
    sendSuccess(res, await labService.rejectSample(id(req), req.body as RejectSampleInput, currentUser(req)));
  },
  async labUploadReport(req: Request, res: Response) {
    const { testIds } = req.body as { testIds: string[] };
    sendSuccess(res, await labService.uploadReport(id(req), req.file, testIds, currentUser(req)), {
      status: 201,
    });
  },
  async labReportQueue(_req: Request, res: Response) {
    sendSuccess(res, await labService.reportQueue());
  },
  async labReleaseReport(req: Request, res: Response) {
    sendSuccess(res, await labService.approveReport(id(req), currentUser(req)));
  },
  async labRejectReport(req: Request, res: Response) {
    sendSuccess(
      res,
      await labService.rejectReport(id(req), (req.body as { note: string }).note, currentUser(req)),
    );
  },
};
