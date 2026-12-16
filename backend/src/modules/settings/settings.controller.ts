import type { Request, Response } from 'express';

import { sendSuccess } from '../../core/http/response.js';
import { settingsService, type SiteImageSlot } from './settings.service.js';
import type { UpdateSettingsInput } from './settings.validators.js';

const imageHandler = (slot: SiteImageSlot, action: 'set' | 'remove') =>
  async function (req: Request, res: Response) {
    sendSuccess(
      res,
      action === 'set'
        ? await settingsService.setImage(slot, req.file)
        : await settingsService.removeImage(slot),
    );
  };

export const settingsController = {
  async get(_req: Request, res: Response) {
    sendSuccess(res, await settingsService.get());
  },
  async update(req: Request, res: Response) {
    sendSuccess(res, await settingsService.update(req.body as UpdateSettingsInput));
  },
  setLogo: imageHandler('logo', 'set'),
  removeLogo: imageHandler('logo', 'remove'),
  setHeroImage: imageHandler('heroImage', 'set'),
  removeHeroImage: imageHandler('heroImage', 'remove'),
  setFaqImage: imageHandler('faqImage', 'set'),
  removeFaqImage: imageHandler('faqImage', 'remove'),
};
