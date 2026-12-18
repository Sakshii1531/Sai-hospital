import { expect, test, type Page } from '@playwright/test';

import { signInAdmin } from './support';

/** A solid-colour PNG of the given size, drawn in the page. */
async function png(page: Page, width: number, height: number, colour: string) {
  const base64 = await page.evaluate<string>(`(() => {
    const c = Object.assign(document.createElement('canvas'), { width: ${width}, height: ${height} });
    const ctx = c.getContext('2d');
    ctx.fillStyle = '${colour}';
    ctx.fillRect(0, 0, ${width}, ${height});
    return c.toDataURL('image/png').split(',')[1];
  })()`);
  return { name: `${colour}.png`, mimeType: 'image/png', buffer: Buffer.from(base64, 'base64') };
}

test('a banner fills the screen on phones and tablets, with its own phone picture', async ({ page }) => {
  await signInAdmin(page);
  await page.goto('/admin/banners');
  await page.getByRole('button', { name: 'Add banner' }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog
    .getByLabel('Desktop and tablet picture', { exact: true })
    .setInputFiles(await png(page, 900, 600, 'red'));
  await dialog.getByRole('button', { name: 'Use this crop' }).click();
  await expect(dialog.getByText('Phones show the picture above')).toBeVisible();
  await dialog
    .getByLabel('Phone picture (optional)', { exact: true })
    .setInputFiles(await png(page, 600, 600, 'blue'));
  await dialog.getByRole('button', { name: 'Use this crop' }).click();
  await dialog.getByRole('button', { name: 'Add banner' }).click();
  await expect(dialog).toBeHidden();

  const slide = page.getByRole('region', { name: 'Offers and updates' }).getByRole('listitem').last();
  const size = () =>
    page.evaluate<string>(`(() => {
      const img = [...document.querySelectorAll('[aria-label="Offers and updates"] li:last-child img')].at(-1);
      return img ? img.naturalWidth + 'x' + img.naturalHeight : '';
    })()`);
  /** The slide is exactly as wide as the page's content and keeps its shape. */
  const expectFullWidth = async (ratio: number) => {
    const { width, height } = (await slide.boundingBox())!;
    expect(width).toBe(await page.evaluate<number>('document.querySelector("main").clientWidth'));
    expect(width / height).toBeCloseTo(ratio, 1);
  };

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect.poll(size).toBe('1200x800');
  await expectFullWidth(3 / 2);

  await page.setViewportSize({ width: 820, height: 1180 });
  await expect.poll(size).toBe('1400x700');
  await expectFullWidth(2);
});

test('banners show under the desktop hero only while switched on for desktop', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signInAdmin(page);
  await page.goto('/admin/banners');
  await page.getByRole('button', { name: 'Add banner' }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog
    .getByLabel('Desktop and tablet picture', { exact: true })
    .setInputFiles(await png(page, 800, 400, 'green'));
  await dialog.getByRole('button', { name: 'Use this crop' }).click();
  await dialog.getByLabel('Title (optional)', { exact: true }).fill('Desktop camp');
  await dialog.getByRole('button', { name: 'Add banner' }).click();
  await expect(dialog).toBeHidden();

  await page.goto('/');
  const strip = page.getByRole('region', { name: 'Offers and updates' });
  await expect(strip.getByText('Desktop camp')).toBeAttached();

  // One banner fills the row at a time; the dots move between them
  const view = (await strip.getByRole('list').boundingBox())!;
  const first = strip.getByRole('listitem').first();
  expect((await first.boundingBox())!.width).toBeCloseTo(view.width, 0);
  if ((await strip.getByRole('listitem').count()) > 1) {
    const dots = strip.getByRole('button', { name: /^Show slide/ });
    await expect(dots.first()).toHaveAttribute('aria-current', 'true');
    await dots.last().click();
    await expect(dots.last()).toHaveAttribute('aria-current', 'true');
    await dots.first().click();
    await expect(dots.first()).toHaveAttribute('aria-current', 'true');
  }

  // Every banner off for desktop: the strip goes, spacing and all
  await page.goto('/admin/banners');
  const toggles = page.getByRole('switch', { name: /on desktop$/ });
  await expect(toggles.first()).toBeVisible();
  for (const toggle of await toggles.all()) {
    await toggle.click();
    await expect(toggle).not.toBeChecked();
  }
  const loaded = page.waitForResponse((r) => r.url().includes('/banners?'));
  await page.goto('/');
  await loaded;
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(strip).toHaveCount(0);
});
