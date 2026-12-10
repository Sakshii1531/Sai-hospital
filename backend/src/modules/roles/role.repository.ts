import { RoleModel, type Role } from './role.model.js';

const CASE_INSENSITIVE = { locale: 'en', strength: 2 } as const;

/** Data access only. */
export const roleRepository = {
  list() {
    return RoleModel.find().sort({ isSuperAdmin: -1, name: 1 }).lean<Role[]>().exec();
  },

  findById(id: string) {
    return RoleModel.findById(id).lean<Role>().exec();
  },

  async nameTaken(name: string, exceptId?: string) {
    const found = await RoleModel.findOne({ name, ...(exceptId && { _id: { $ne: exceptId } }) })
      .collation(CASE_INSENSITIVE)
      .select('_id')
      .lean()
      .exec();
    return found !== null;
  },

  /** The Super Admin role, created the first time it is needed. */
  async superAdmin(): Promise<Role> {
    const upsert = () =>
      RoleModel.findOneAndUpdate(
        { isSuperAdmin: true },
        { $setOnInsert: { name: 'Super Admin', description: 'Full access to everything.', permissions: [] } },
        { upsert: true, returnDocument: 'after' },
      )
        .lean<Role>()
        .exec();
    // Two first requests at once: one inserts, the other hits the unique index and reads it.
    return (await upsert().catch(upsert))!;
  },

  async create(data: Pick<Role, 'name' | 'permissions'> & { description?: string }) {
    return (await RoleModel.create({ ...data, isSuperAdmin: false })).toObject();
  },

  update(id: string, set: Partial<Role>, unset: string[]) {
    return RoleModel.findOneAndUpdate(
      { _id: id, isSuperAdmin: false },
      {
        ...(Object.keys(set).length && { $set: set }),
        ...(unset.length && { $unset: Object.fromEntries(unset.map((k) => [k, 1])) }),
      },
      { returnDocument: 'after', runValidators: true },
    )
      .lean<Role>()
      .exec();
  },

  async remove(id: string) {
    return (await RoleModel.deleteOne({ _id: id, isSuperAdmin: false }).exec()).deletedCount > 0;
  },
};
