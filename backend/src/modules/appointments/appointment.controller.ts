import type { Request, Response } from 'express';

import { sendSuccess } from '../../core/http/response.js';
import type { IdParams } from '../../core/http/schemas.js';
import { currentUser } from '../../core/middleware/authenticate.js';
import { appointmentService } from './appointment.service.js';
import type {
  AvailabilityQuery,
  BookAppointmentInput,
  CancelAppointmentInput,
  ListAppointmentsQuery,
  MissedAppointmentsQuery,
  MyAppointmentsQuery,
  QueueBoardQuery,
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
  async missed(req: Request, res: Response) {
    sendSuccess(res, await appointmentService.missed(req.query as unknown as MissedAppointmentsQuery));
  },
  async followUp(req: Request, res: Response) {
    sendSuccess(res, await appointmentService.followUp(String(req.params.id)));
  },
  async callIn(req: Request, res: Response) {
    sendSuccess(res, await appointmentService.callIn(String(req.params.id)));
  },
  async availability(req: Request, res: Response) {
    sendSuccess(res, await appointmentService.availability(req.query as unknown as AvailabilityQuery));
  },
  async book(req: Request, res: Response) {
    sendSuccess(res, await appointmentService.book(req.body as BookAppointmentInput, currentUser(req)), {
      status: 201,
    });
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
    sendSuccess(res, await appointmentService.updateStatus(id, req.body as UpdateAppointmentStatusInput));
  },
};
