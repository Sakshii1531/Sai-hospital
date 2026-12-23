import type { Request, Response } from 'express';

import { API_V1_PREFIX } from '../../config/constants.js';
import { sendSuccess } from '../../core/http/response.js';
import { currentUser } from '../../core/middleware/authenticate.js';
import { prescriptionService } from './prescription.service.js';
import { teleconsultSettingsService } from './settings.service.js';
import { leadService } from '../leads/index.js';
import { teleconsultService } from './teleconsult.service.js';
import type {
  AttachmentParams,
  BookConsultationInput,
  CancelConsultationInput,
  CompleteConsultationInput,
  DoctorUnavailableInput,
  JoinRoomInput,
  ListConsultationsQuery,
  MyConsultationsQuery,
  PollRoomInput,
  RescheduleConsultationInput,
  SavePrescriptionInput,
  SendSignalInput,
  UpdateTeleconsultSettingsInput,
} from './teleconsult.validators.js';

const id = (req: Request) => String(req.params.id);
const apiBaseUrl = (req: Request) => `${req.protocol}://${req.get('host')}${API_V1_PREFIX}`;

export const teleconsultController = {
  async settings(_req: Request, res: Response) {
    sendSuccess(res, await teleconsultSettingsService.get());
  },
  async updateSettings(req: Request, res: Response) {
    sendSuccess(res, await teleconsultSettingsService.update(req.body as UpdateTeleconsultSettingsInput));
  },
  async myDoctor(req: Request, res: Response) {
    sendSuccess(res, await teleconsultService.myDoctor(currentUser(req)));
  },
  async book(req: Request, res: Response) {
    const input = req.body as BookConsultationInput;
    const booked = await teleconsultService.book(input, currentUser(req));
    await leadService.attachBooking(
      input.leadSessionId,
      {
        purpose: 'appointment',
        referenceId: booked.appointment.id,
        amount: booked.appointment.fee,
        holdUntil: booked.holdExpiresAt,
        confirmed: booked.status !== 'awaiting_payment',
      },
      currentUser(req),
    );
    sendSuccess(res, booked, { status: 201 });
  },
  async listMine(req: Request, res: Response) {
    const user = currentUser(req);
    const { items, meta } = await teleconsultService.listMine(
      user.id,
      req.query as unknown as MyConsultationsQuery,
      user,
    );
    sendSuccess(res, items, { meta });
  },
  async list(req: Request, res: Response) {
    const { items, meta } = await teleconsultService.list(
      req.query as unknown as ListConsultationsQuery,
      currentUser(req),
    );
    sendSuccess(res, items, { meta });
  },
  async getById(req: Request, res: Response) {
    sendSuccess(res, await teleconsultService.getById(id(req), currentUser(req)));
  },
  async discard(req: Request, res: Response) {
    sendSuccess(res, await teleconsultService.discard(id(req), currentUser(req)));
  },
  async history(req: Request, res: Response) {
    sendSuccess(res, await teleconsultService.history(id(req), currentUser(req)));
  },
  async addAttachment(req: Request, res: Response) {
    sendSuccess(res, await teleconsultService.addAttachment(id(req), req.file, currentUser(req)), {
      status: 201,
    });
  },
  async removeAttachment(req: Request, res: Response) {
    const { attachmentId } = req.params as unknown as AttachmentParams;
    sendSuccess(res, await teleconsultService.removeAttachment(id(req), attachmentId, currentUser(req)));
  },
  async attachmentLink(req: Request, res: Response) {
    const { attachmentId } = req.params as unknown as AttachmentParams;
    sendSuccess(
      res,
      await teleconsultService.attachmentLink(id(req), attachmentId, currentUser(req), apiBaseUrl(req)),
    );
  },
  async join(req: Request, res: Response) {
    sendSuccess(res, await teleconsultService.join(id(req), currentUser(req), req.body as JoinRoomInput));
  },
  async poll(req: Request, res: Response) {
    sendSuccess(res, await teleconsultService.poll(id(req), currentUser(req), req.body as PollRoomInput));
  },
  async signal(req: Request, res: Response) {
    sendSuccess(
      res,
      await teleconsultService.signal(id(req), currentUser(req), req.body as SendSignalInput),
      {
        status: 201,
      },
    );
  },
  async leave(req: Request, res: Response) {
    sendSuccess(res, await teleconsultService.leave(id(req), currentUser(req)));
  },
  async complete(req: Request, res: Response) {
    sendSuccess(
      res,
      await teleconsultService.complete(id(req), currentUser(req), req.body as CompleteConsultationInput),
    );
  },
  async doctorUnavailable(req: Request, res: Response) {
    sendSuccess(
      res,
      await teleconsultService.markDoctorUnavailable(
        id(req),
        currentUser(req),
        req.body as DoctorUnavailableInput,
      ),
    );
  },
  async cancel(req: Request, res: Response) {
    sendSuccess(
      res,
      await teleconsultService.cancel(id(req), currentUser(req), req.body as CancelConsultationInput),
    );
  },
  async reschedule(req: Request, res: Response) {
    sendSuccess(
      res,
      await teleconsultService.reschedule(id(req), currentUser(req), req.body as RescheduleConsultationInput),
    );
  },
  async retryRefund(req: Request, res: Response) {
    sendSuccess(res, await teleconsultService.retryRefund(id(req), currentUser(req)));
  },
  async confirmManualRefund(req: Request, res: Response) {
    sendSuccess(res, await teleconsultService.confirmManualRefund(id(req), currentUser(req)));
  },
  async savePrescription(req: Request, res: Response) {
    sendSuccess(
      res,
      await prescriptionService.save(id(req), currentUser(req), req.body as SavePrescriptionInput),
    );
  },
  async getPrescription(req: Request, res: Response) {
    sendSuccess(res, await prescriptionService.get(id(req), currentUser(req)));
  },
  async prescriptionPdf(req: Request, res: Response) {
    const { fileName, pdf } = await prescriptionService.pdf(id(req), currentUser(req));
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(pdf);
  },
};
