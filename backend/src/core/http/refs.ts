import type { Types } from 'mongoose';

type Populated = { _id: Types.ObjectId; name: string };

/** `{ id, name }` from a populated reference (or just the id if it wasn't populated). */
export function toRef(value: Types.ObjectId | Populated | null | undefined): { id: string; name: string } {
  if (!value) return { id: '', name: '' };
  if ('name' in value) return { id: value._id.toString(), name: value.name };
  return { id: value.toString(), name: '' };
}
