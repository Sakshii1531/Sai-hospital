import { expect, test } from '@playwright/test';

import { signInAdmin } from './support';

/** The admin panel on a phone: the menu button opens every section the sidebar has. */
test.describe('admin menu on a phone', () => {
  test.use({ viewport: { width: 360, height: 740 } });

  test('opens every section, goes to a page and closes', async ({ page }) => {
    await signInAdmin(page);
    const menu = page.getByRole('dialog', { name: 'Menu' });
    const open = page.getByRole('button', { name: 'Open menu' });

    await open.click();
    await expect(menu).toBeVisible();
    for (const section of [
      'Overview',
      'Doctors & OPD',
      'Lab & Diagnostics',
      'Home Collection',
      'Patients & Members',
      'Finance & Reports',
      'Website & Content',
      'Administration & Setup',
    ]) {
      await expect(menu.getByRole('button', { name: section })).toBeVisible();
    }

    // The page behind doesn't scroll.
    await page.mouse.move(330, 400);
    await page.mouse.wheel(0, 600);
    await page.waitForTimeout(300);
    expect(await page.evaluate('window.scrollY')).toBe(0);

    await menu.getByRole('button', { name: 'Finance & Reports' }).click();
    await menu.getByRole('link', { name: 'Payments' }).click();
    await expect(page).toHaveURL(/\/admin\/payments$/);
    await expect(menu).toBeHidden();

    // Search works in the drawer too.
    await open.click();
    await menu.getByRole('searchbox', { name: 'Search menu' }).fill('roles');
    await menu.getByRole('link', { name: 'Roles & permissions' }).click();
    await expect(page).toHaveURL(/\/admin\/roles$/);
    await expect(menu).toBeHidden();
  });

  test('closes from the X, the backdrop, Esc and when the screen widens', async ({ page }) => {
    await signInAdmin(page);
    const menu = page.getByRole('dialog', { name: 'Menu' });
    const open = page.getByRole('button', { name: 'Open menu' });

    await open.click();
    await menu.getByRole('button', { name: 'Close menu' }).click();
    await expect(menu).toBeHidden();

    await open.click();
    await page.mouse.click(330, 400);
    await expect(menu).toBeHidden();

    await open.click();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();

    await open.click();
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(menu).toBeHidden();
    await expect(open).toBeHidden();
    await page
      .getByRole('navigation', { name: 'Main', exact: true })
      .getByRole('link', { name: 'Dashboard' })
      .click();
  });
});
