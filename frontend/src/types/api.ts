/**
 * API contract types. Schemas come from the backend's OpenAPI document via
 * `npm run api:types`. Never hand-write a type the backend already defines.
 */
import type { components } from './api.generated';

export type Schemas = components['schemas'];

export type User = Schemas['User'];
export type Role = User['role'];
export type PaginationMeta = Schemas['PaginationMeta'];
export type ApiErrorBody = Schemas['ApiError']['error'];

export interface ApiSuccess<T> {
  success: true;
  data: T;
  meta?: PaginationMeta;
}

export interface Paginated<T> {
  items: T[];
  meta: PaginationMeta;
}
