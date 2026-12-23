import { AppError } from '../../core/errors.js';
import { PatientAddressModel, type PatientAddress } from './address.model.js';
import { homeCollectionSettingsService } from './settings.service.js';
import type {
  CreateAddressInput,
  PatientAddressDto,
  UpdateAddressInput,
} from './home-collection.validators.js';

/** Most addresses one account can save. */
export const MAX_ADDRESSES = 10;

const toDto = (a: PatientAddress, serviceable: Set<string>): PatientAddressDto => ({
  id: a._id.toString(),
  label: a.label,
  houseNo: a.houseNo,
  street: a.street,
  locality: a.locality,
  city: a.city,
  ...(a.state && { state: a.state }),
  pincode: a.pincode,
  ...(a.landmark && { landmark: a.landmark }),
  isDefault: a.isDefault,
  serviceable: serviceable.has(a.pincode),
  createdAt: a.createdAt.toISOString(),
});

async function serviceablePincodes() {
  const s = await homeCollectionSettingsService.get();
  return new Set(s.enabled ? s.areas.filter((a) => a.isActive).map((a) => a.pincode) : []);
}

export const addressService = {
  async listMine(ownerId: string) {
    const [items, pins] = await Promise.all([
      PatientAddressModel.find({ ownerId })
        .sort({ isDefault: -1, createdAt: 1 })
        .lean<PatientAddress[]>()
        .exec(),
      serviceablePincodes(),
    ]);
    return items.map((a) => toDto(a, pins));
  },

  async getOwn(ownerId: string, id: string) {
    const address = await PatientAddressModel.findOne({ _id: id, ownerId }).lean<PatientAddress>().exec();
    if (!address) throw AppError.notFound('Address not found');
    return address;
  },

  async create(ownerId: string, input: CreateAddressInput) {
    const count = await PatientAddressModel.countDocuments({ ownerId }).exec();
    if (count >= MAX_ADDRESSES) throw AppError.badRequest(`You can save up to ${MAX_ADDRESSES} addresses`);
    const isDefault = input.isDefault ?? count === 0;
    if (isDefault) await PatientAddressModel.updateMany({ ownerId }, { isDefault: false }).exec();
    const created = await PatientAddressModel.create({ ...input, ownerId, isDefault });
    return toDto(created.toObject(), await serviceablePincodes());
  },

  async update(ownerId: string, id: string, input: UpdateAddressInput) {
    await this.getOwn(ownerId, id);
    if (input.isDefault) {
      await PatientAddressModel.updateMany({ ownerId, _id: { $ne: id } }, { isDefault: false }).exec();
    }
    const updated = await PatientAddressModel.findOneAndUpdate({ _id: id, ownerId }, input, {
      returnDocument: 'after',
      runValidators: true,
    })
      .lean<PatientAddress>()
      .exec();
    return toDto(updated!, await serviceablePincodes());
  },

  /** Bookings keep their own copy of the address, so deleting a saved one changes no booking. */
  async remove(ownerId: string, id: string) {
    const address = await this.getOwn(ownerId, id);
    await PatientAddressModel.deleteOne({ _id: id, ownerId }).exec();
    if (address.isDefault) {
      await PatientAddressModel.findOneAndUpdate(
        { ownerId },
        { isDefault: true },
        { sort: { createdAt: 1 } },
      ).exec();
    }
  },

  removeAllFor: (ownerId: string) => PatientAddressModel.deleteMany({ ownerId }).exec(),
};
