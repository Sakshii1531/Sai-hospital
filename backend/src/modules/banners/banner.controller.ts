import type { Request, Response } from 'express';

import { isAdminRequest, visibleActiveFilter } from '../../core/auth/access.js';
import { sendSuccess } from '../../core/http/response.js';
import type { IdParams } from '../../core/http/schemas.js';
import { bannerService } from './banner.service.js';
import type {
  CreateBannerInput,
  ListBannersQuery,
  ReorderBannersInput,
  UpdateBannerInput,
} from './banner.validators.js';

export const bannerController = {
  async list(req: Request, res: Response) {
    const query = req.query as unknown as ListBannersQuery;
    const { items, meta } = await bannerService.list({
      ...query,
      isActive: visibleActiveFilter(req, query.isActive),
    });
    sendSuccess(res, items, { meta });
  },
  async getById(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(res, await bannerService.getById(id, { activeOnly: !isAdminRequest(req) }));
  },
  async create(req: Request, res: Response) {
    const files = req.files as Partial<Record<'image' | 'mobileImage', Express.Multer.File[]>> | undefined;
    const banner = await bannerService.create(req.body as CreateBannerInput, {
      image: files?.image?.[0],
      mobileImage: files?.mobileImage?.[0],
    });
    sendSuccess(res, banner, { status: 201 });
  },
  async update(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(res, await bannerService.update(id, req.body as UpdateBannerInput));
  },
  async setImage(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(res, await bannerService.setImage(id, req.file));
  },
  async setMobileImage(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(res, await bannerService.setMobileImage(id, req.file));
  },
  async removeMobileImage(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(res, await bannerService.removeMobileImage(id));
  },
  async remove(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    await bannerService.remove(id);
    res.status(204).end();
  },
  async reorder(req: Request, res: Response) {
    sendSuccess(res, await bannerService.reorder(req.body as ReorderBannersInput));
  },
};
