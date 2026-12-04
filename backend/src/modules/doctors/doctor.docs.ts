import { z } from 'zod';

import { idParamsSchema } from '../../core/http/schemas.js';
import {
  bearerAuth,
  errorResponses,
  registerCrudDocs,
  registry,
  successResponse,
} from '../../core/openapi/registry.js';
import {
  createDoctorSchema,
  DoctorSchema,
  listDoctorsQuerySchema,
  updateDoctorSchema,
} from './doctor.validators.js';

export function registerDoctorDocs() {
  const Doctor = registry.register('Doctor', DoctorSchema);
  registerCrudDocs({
    tag: 'Doctors',
    path: '/doctors',
    entity: Doctor,
    create: registry.register('CreateDoctorRequest', createDoctorSchema),
    update: registry.register('UpdateDoctorRequest', updateDoctorSchema),
    listQuery: listDoctorsQuerySchema,
    description: 'Filter by branch and department. Non-admins only receive active doctors.',
  });

  const security = [{ [bearerAuth.name]: [] }];
  registry.registerPath({
    method: 'put',
    path: '/doctors/{id}/photo',
    tags: ['Doctors'],
    summary: "Upload or replace the doctor's profile photo: JPG, PNG or WebP, up to 2 MB (admin)",
    security,
    request: {
      params: idParamsSchema,
      body: {
        content: {
          'multipart/form-data': { schema: z.object({ photo: z.string().openapi({ format: 'binary' }) }) },
        },
      },
    },
    responses: { 200: successResponse(Doctor), 400: errorResponses[400], 404: errorResponses[404] },
  });
  registry.registerPath({
    method: 'delete',
    path: '/doctors/{id}/photo',
    tags: ['Doctors'],
    summary: "Remove the doctor's profile photo (admin)",
    security,
    request: { params: idParamsSchema },
    responses: { 200: successResponse(Doctor), 404: errorResponses[404] },
  });
}
