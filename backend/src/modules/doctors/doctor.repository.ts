import { crudRepository } from '../../infra/crud-repository.js';
import { DoctorModel } from './doctor.model.js';

export const doctorRepository = {
  ...crudRepository(DoctorModel, {
    sort: { name: 1 },
    populate: [
      { path: 'branchId', select: 'name' },
      { path: 'departmentId', select: 'name' },
    ],
  }),

  /** Active doctors who work on the given weekday (optionally at one branch). */
  findWorkingOn(day: number, branchId?: string) {
    return DoctorModel.find({ isActive: true, 'schedule.day': day, ...(branchId && { branchId }) })
      .populate({ path: 'departmentId', select: 'name' })
      .sort({ name: 1 })
      .lean()
      .exec();
  },

  countActive(branchId?: string) {
    return DoctorModel.countDocuments({ isActive: true, ...(branchId && { branchId }) }).exec();
  },
};
