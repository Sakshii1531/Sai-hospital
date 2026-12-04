/**
 * Writes the OpenAPI spec to openapi.json without a running server or database.
 * The frontend generates its API types from this file (`npm run api:types`).
 */
import { writeFileSync } from 'node:fs';

// Generating docs never connects anywhere; placeholders satisfy env validation.
process.env.MONGODB_URI ??= 'mongodb://placeholder';
process.env.REDIS_URL ??= 'redis://placeholder';
process.env.JWT_ACCESS_SECRET ??= 'placeholder-access-secret-for-openapi-export';
process.env.JWT_REFRESH_SECRET ??= 'placeholder-refresh-secret-for-openapi-export';
process.env.LOG_LEVEL = 'silent';

const { getOpenApiDocument } = await import('../src/api/openapi.js');

writeFileSync('openapi.json', `${JSON.stringify(getOpenApiDocument(), null, 2)}\n`);
process.stdout.write('openapi.json written\n');
