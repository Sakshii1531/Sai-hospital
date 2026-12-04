import { OpenApiGeneratorV31 } from '@asteasolutions/zod-to-openapi';
import { Router } from 'express';
import swaggerUi from 'swagger-ui-express';

import { API_V1_PREFIX } from '../config/constants.js';
import { registry } from '../core/openapi/registry.js';
import { registerAuthDocs } from '../modules/auth/index.js';
import { registerUserDocs } from '../modules/users/index.js';

let document: ReturnType<OpenApiGeneratorV31['generateDocument']> | undefined;

export function getOpenApiDocument() {
  if (!document) {
    registerAuthDocs();
    registerUserDocs();

    document = new OpenApiGeneratorV31(registry.definitions).generateDocument({
      openapi: '3.1.0',
      info: { title: 'Sai Hospital API', version: '1.0.0' },
      servers: [{ url: API_V1_PREFIX }],
    });
  }
  return document;
}

export function createDocsRouter() {
  const router = Router();
  const spec = getOpenApiDocument();

  router.get('/openapi.json', (_req, res) => res.json(spec));
  router.use('/', swaggerUi.serve, swaggerUi.setup(spec));

  return router;
}
