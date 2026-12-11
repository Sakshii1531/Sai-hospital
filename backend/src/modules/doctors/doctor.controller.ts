import type { Request, Response } from 'express';

import { isAdminRequest, visibleActiveFilter } from '../../core/auth/access.js';
import { sendSuccess } from '../../core/http/response.js';
import type { IdParams } from '../../core/http/schemas.js';
import { doctorService } from './doctor.service.js';
import type {
  CreateDoctorInput,
  DoctorDto,
  ListDoctorsQuery,
  UpdateDoctorInput,
} from './doctor.validators.js';

/** A doctor's own email and phone are for staff only; the public website shows the rest. */
const forViewer = (req: Request, doctor: DoctorDto): DoctorDto => {
  if (isAdminRequest(req)) return doctor;
  const publicProfile = { ...doctor };
  delete publicProfile.email;
  delete publicProfile.phone;
  delete publicProfile.userId;
  return publicProfile;
};

export const doctorController = {
  async list(req: Request, res: Response) {
    const query = req.query as unknown as ListDoctorsQuery;
    const { items, meta } = await doctorService.list({
      ...query,
      isActive: visibleActiveFilter(req, query.isActive),
    });
    sendSuccess(
      res,
      items.map((d) => forViewer(req, d)),
      { meta },
    );
  },
  async getById(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(res, forViewer(req, await doctorService.getById(id, { activeOnly: !isAdminRequest(req) })));
  },
  async create(req: Request, res: Response) {
    sendSuccess(res, await doctorService.create(req.body as CreateDoctorInput), { status: 201 });
  },
  async setPhoto(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(res, await doctorService.setPhoto(id, req.file));
  },
  async removePhoto(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(res, await doctorService.removePhoto(id));
  },
  async update(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(res, await doctorService.update(id, req.body as UpdateDoctorInput));
  },
};
