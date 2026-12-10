import type { Request, Response } from 'express';

import { sendSuccess } from '../../core/http/response.js';
import type { IdParams } from '../../core/http/schemas.js';
import { aboutService } from './about.service.js';
import type {
  AddGalleryImageInput,
  ReorderGalleryInput,
  UpdateAboutInput,
  UpdateGalleryImageInput,
} from './about.validators.js';

export const aboutController = {
  async get(_req: Request, res: Response) {
    sendSuccess(res, await aboutService.get());
  },
  async update(req: Request, res: Response) {
    sendSuccess(res, await aboutService.update(req.body as UpdateAboutInput));
  },
  async setStoryImage(req: Request, res: Response) {
    sendSuccess(res, await aboutService.setStoryImage(req.file));
  },
  async removeStoryImage(_req: Request, res: Response) {
    sendSuccess(res, await aboutService.removeStoryImage());
  },
  async addGalleryImage(req: Request, res: Response) {
    sendSuccess(res, await aboutService.addGalleryImage(req.body as AddGalleryImageInput, req.file), {
      status: 201,
    });
  },
  async updateGalleryImage(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(res, await aboutService.updateGalleryImage(id, req.body as UpdateGalleryImageInput));
  },
  async reorderGallery(req: Request, res: Response) {
    sendSuccess(res, await aboutService.reorderGallery(req.body as ReorderGalleryInput));
  },
  async removeGalleryImage(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(res, await aboutService.removeGalleryImage(id));
  },
};
