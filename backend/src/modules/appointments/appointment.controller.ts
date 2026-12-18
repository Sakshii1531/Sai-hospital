import type { Request, Response } from 'express';

import { sendSuccess } from '../../core/http/response.js';
import type { IdParams } from '../../core/http/schemas.js';
import { currentUser } from '../../core/middleware/authenticate.js';
import { leadService } from '../leads/index.js';
import { appointmentService } from './appointment.service.js';
import type {
  AvailabilityQuery,
  BookAppointmentInput,
  CancelAppointmentInput,
  ListAppointmentsQuery,
  DoctorRatingsQuery,
  MissedAppointmentsQuery,
  MyAppointmentsQuery,
  MyDayQuery,
  QueueBoardQuery,
  QuoteQuery,
  RescheduleAppointmentInput,
  UpdateAppointmentStatusInput,
} from './appointment.validators.js';

export const appointmentController = {
  async queueStatus(req: Request, res: Response) {
    sendSuccess(res, await appointmentService.queueStatus(String(req.params.id), currentUser(req)));
  },
  async queueBoard(req: Request, res: Response) {
    sendSuccess(res, await appointmentService.queueBoard(req.query as unknown as QueueBoardQuery));
  },
  async myDay(req: Request, res: Response) {
    const { date, doctorId } = req.query as unknown as MyDayQuery;
    sendSuccess(res, await appointmentService.myDay(currentUser(req), date, doctorId));
  },
  async missed(req: Request, res: Response) {
    sendSuccess(res, await appointmentService.missed(req.query as unknown as MissedAppointmentsQuery));
  },
  async ratingsSummary(_req: Request, res: Response) {
    sendSuccess(res, await appointmentService.ratingsSummary());
  },
  async ratingsOf(req: Request, res: Response) {
    sendSuccess(
      res,
      await appointmentService.ratingsOf(String(req.params.id), req.query as unknown as DoctorRatingsQuery),
    );
  },
  async followUp(req: Request, res: Response) {
    sendSuccess(res, await appointmentService.followUp(String(req.params.id)));
  },
  async reopen(req: Request, res: Response) {
    await appointmentService.assertCanRun(String(req.params.id), currentUser(req));
    sendSuccess(res, await appointmentService.reopen(String(req.params.id)));
  },
  async callIn(req: Request, res: Response) {
    await appointmentService.assertCanRun(String(req.params.id), currentUser(req));
    sendSuccess(res, await appointmentService.callIn(String(req.params.id)));
  },
  async availability(req: Request, res: Response) {
    sendSuccess(res, await appointmentService.availability(req.query as unknown as AvailabilityQuery));
  },
  async quote(req: Request, res: Response) {
    sendSuccess(res, await appointmentService.quote(req.query as unknown as QuoteQuery, currentUser(req)));
  },
  async book(req: Request, res: Response) {
    const input = req.body as BookAppointmentInput;
    const booked = await appointmentService.book(input, currentUser(req));
    await leadService.attachBooking(
      input.leadSessionId,
      {
        purpose: 'appointment',
        referenceId: booked.id,
        amount: booked.fee,
        holdUntil: booked.holdExpiresAt,
        confirmed: booked.status !== 'pending_payment',
      },
      currentUser(req),
    );
    sendSuccess(res, booked, { status: 201 });
  },
  async listMine(req: Request, res: Response) {
    const { items, meta } = await appointmentService.listMine(
      currentUser(req).id,
      req.query as unknown as MyAppointmentsQuery,
    );
    sendSuccess(res, items, { meta });
  },
  async list(req: Request, res: Response) {
    const { items, meta } = await appointmentService.list(req.query as unknown as ListAppointmentsQuery);
    sendSuccess(res, items, { meta });
  },
  async getById(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(res, await appointmentService.getById(id, currentUser(req)));
  },
  async cancel(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    const { reason } = req.body as CancelAppointmentInput;
    sendSuccess(res, await appointmentService.cancelOwn(id, currentUser(req), reason));
  },
  async reschedule(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(
      res,
      await appointmentService.reschedule(id, req.body as RescheduleAppointmentInput, currentUser(req)),
    );
  },
  async updateStatus(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    const input = req.body as UpdateAppointmentStatusInput;
    await appointmentService.assertCanRun(id, currentUser(req), input.status);
    sendSuccess(res, await appointmentService.updateStatus(id, input));
  },
};
