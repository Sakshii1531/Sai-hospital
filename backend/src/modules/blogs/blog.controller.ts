import type { Request, Response } from 'express';

import { isAdminRequest, visibleActiveFilter } from '../../core/auth/access.js';
import { sendSuccess } from '../../core/http/response.js';
import type { IdParams } from '../../core/http/schemas.js';
import { blogService } from './blog.service.js';
import type { BlogRefParams, CreateBlogInput, ListBlogsQuery, UpdateBlogInput } from './blog.validators.js';

export const blogController = {
  async list(req: Request, res: Response) {
    const query = req.query as unknown as ListBlogsQuery;
    const { items, meta } = await blogService.list(
      { ...query, isPublished: visibleActiveFilter(req, query.isPublished) },
      { visibleOnly: !isAdminRequest(req) },
    );
    sendSuccess(res, items, { meta });
  },
  async categories(req: Request, res: Response) {
    sendSuccess(res, await blogService.categories({ all: isAdminRequest(req) }));
  },
  async get(req: Request, res: Response) {
    const { ref } = req.params as BlogRefParams;
    sendSuccess(res, await blogService.get(ref, { publishedOnly: !isAdminRequest(req) }));
  },
  async create(req: Request, res: Response) {
    sendSuccess(res, await blogService.create(req.body as CreateBlogInput), { status: 201 });
  },
  async update(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(res, await blogService.update(id, req.body as UpdateBlogInput));
  },
  async setImage(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(res, await blogService.setImage(id, req.file));
  },
  async remove(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    await blogService.remove(id);
    res.status(204).end();
  },
};
