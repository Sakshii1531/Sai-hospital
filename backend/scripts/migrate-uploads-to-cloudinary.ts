/**
 * Moves files saved on this server's disk (UPLOAD_DIR) to Cloudinary and updates the database.
 *   npm run migrate:cloudinary            (add -- --dry-run to only list what would move)
 * Covers doctor and user photos, banners, the site's hero/FAQ images and lab report files.
 * Safe to run repeatedly: only records still marked `provider: 'local'` are touched.
 * Local files are left in place; delete the uploads folder yourself once you have checked the site.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { env } from '../src/config/env.js';
import { connectDatabase, disconnectDatabase } from '../src/infra/database.js';
import { storage, type PublicImage } from '../src/infra/storage.js';
import { BannerModel } from '../src/modules/banners/banner.model.js';
import { DoctorModel } from '../src/modules/doctors/doctor.model.js';
import { LabOrderModel } from '../src/modules/lab-orders/lab-order.model.js';
import { SettingsModel } from '../src/modules/settings/settings.model.js';
import { UserModel } from '../src/modules/users/user.model.js';

const dryRun = process.argv.includes('--dry-run');
const say = (message: string) => process.stdout.write(`${message}\n`);

if (!env.CLOUDINARY_CLOUD_NAME) {
  say(
    'Cloudinary is not configured: set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET.',
  );
  process.exit(1);
}

let moved = 0;
let failed = 0;

/** Uploads one local public image; returns the new record, or null if it was skipped. */
async function movePublic(label: string, image: PublicImage, fit: 'avatar' | 'banner') {
  const buffer = await storage.readPublic(image.key);
  if (!buffer) {
    say(`  ! ${label}: local file ${image.key} is missing, skipped`);
    failed++;
    return null;
  }
  if (dryRun) {
    say(`  would move ${label} (${image.key})`);
    return null;
  }
  const folder = image.key.split('/')[0] ?? 'misc';
  const next = await storage.savePublicImage(buffer, { folder, extension: path.extname(image.key), fit });
  say(`  moved ${label} -> ${next.url}`);
  moved++;
  return next;
}

const local = { provider: 'local' };
// Leave updatedAt alone: moving a file is not an edit.
const quiet = { timestamps: false } as const;

await connectDatabase(env.MONGODB_URI);
try {
  say('Doctor photos');
  for (const d of await DoctorModel.find({ 'photo.provider': 'local' })) {
    const next = await movePublic(`doctor "${d.name}"`, d.photo!, 'avatar');
    if (next) await DoctorModel.updateOne({ _id: d._id }, { $set: { photo: next } }, quiet);
  }

  say('User photos');
  for (const u of await UserModel.find({ 'photo.provider': 'local' })) {
    const next = await movePublic(`user "${u.name}"`, u.photo!, 'avatar');
    if (next) await UserModel.updateOne({ _id: u._id }, { $set: { photo: next } }, quiet);
  }

  say('Banners');
  for (const b of await BannerModel.find({ 'image.provider': 'local' })) {
    const next = await movePublic(`banner ${b.title ?? b._id}`, b.image, 'banner');
    if (next) await BannerModel.updateOne({ _id: b._id }, { $set: { image: next } }, quiet);
  }
  for (const b of await BannerModel.find({ 'mobileImage.provider': 'local' })) {
    const next = await movePublic(`banner ${b.title ?? b._id} (phone)`, b.mobileImage!, 'banner');
    if (next) await BannerModel.updateOne({ _id: b._id }, { $set: { mobileImage: next } }, quiet);
  }

  say('Site images');
  const settings = await SettingsModel.findOne({ key: 'site' });
  for (const field of ['heroImage', 'faqImage'] as const) {
    const image = settings?.[field];
    if (settings && image?.provider === local.provider) {
      const next = await movePublic(field, image, 'banner');
      if (next) await SettingsModel.updateOne({ _id: settings._id }, { $set: { [field]: next } }, quiet);
    }
  }

  say('Lab report files');
  for (const order of await LabOrderModel.find({ 'reports.provider': 'local' })) {
    for (const report of order.reports.filter((r) => r.provider === 'local')) {
      const label = `${order.orderNo} "${report.fileName}"`;
      let buffer: Buffer;
      try {
        buffer = await readFile(path.resolve(env.UPLOAD_DIR, report.storageKey));
      } catch {
        say(`  ! ${label}: local file ${report.storageKey} is missing, skipped`);
        failed++;
        continue;
      }
      if (dryRun) {
        say(`  would move ${label}`);
        continue;
      }
      const folder = report.storageKey.split('/')[0] ?? 'lab-reports';
      const stored = await storage.save(buffer, { folder, extension: path.extname(report.storageKey) });
      await LabOrderModel.updateOne(
        { _id: order._id, 'reports._id': report._id },
        { $set: { 'reports.$.storageKey': stored.key, 'reports.$.provider': stored.provider } },
        quiet,
      );
      say(`  moved ${label}`);
      moved++;
    }
  }

  say(dryRun ? '\nDry run: nothing changed.' : `\nDone: ${moved} moved, ${failed} skipped.`);
} finally {
  await disconnectDatabase();
}
