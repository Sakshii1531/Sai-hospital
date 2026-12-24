import { expect, test } from '@playwright/test';
import { signInAdmin, signUpPatient, uniqueName, pickBirthDate } from './support';

test('a patient adds a family member', async ({ page }) => {
  await signUpPatient(page, 'Sunita Pawar');
  await page.goto('/my-family');
  await expect(page.getByText('No family members yet')).toBeVisible();
  await page.getByRole('button', { name: 'Add member' }).click();
  const form = page.getByRole('dialog', { name: 'Add family member' });
  await form.getByRole('textbox', { name: 'Full name' }).fill('Aarav Pawar');
  await form.getByRole('combobox', { name: 'Relation' }).selectOption({ label: 'Child' });
  await form.getByRole('combobox', { name: 'Gender (optional)' }).selectOption('male');
  await pickBirthDate(form, '2016-03-12');
  await form.getByRole('button', { name: 'Add family member' }).click();
  await expect(form).toBeHidden();
  await expect(page.getByText('No family members yet')).toHaveCount(0);
  await expect(page.getByRole('main')).toContainText('Aarav Pawar');

  // The member can now be chosen when booking.
  await page.goto('/book-appointment');
  const who = page.getByRole('group', { name: 'Who is this visit for?' });
  await who.getByRole('button', { name: 'Aarav Child' }).click();
  await expect(who.getByRole('button', { name: 'Aarav Child' })).toHaveAttribute('aria-pressed', 'true');
  // Their details are filled in, the age from the date of birth.
  await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue('Aarav Pawar');
  await expect(page.getByRole('textbox', { name: 'Age' })).toHaveValue(/^1\d$/);
});

test('a patient buys a membership', async ({ page }) => {
  await signUpPatient(page, 'Anil Bhosale');
  await page.goto('/my-membership');
  const gold = page.getByRole('heading', { name: 'Gold Care' });
  await expect(gold).toBeVisible();
  await expect(page.getByText('₹1,999 / 1 year')).toBeVisible();
  await page.getByRole('link', { name: 'Join Gold Care' }).click();
  await expect(page).toHaveURL(/\/membership\/join\//);
  await page.getByRole('button', { name: 'Pay ₹1,999', exact: true }).click();
  await expect(page).toHaveURL(/\/pay\/gateway\//);
  await page.getByRole('button', { name: 'Pay ₹1,999', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Payment successful' })).toBeVisible();
  await page.goto('/my-membership');
  await expect(page.getByText('Gold Care member')).toBeVisible();
  // 365 days from today.
  const until = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(Date.now() + 365 * 86_400_000));
  await expect(page.getByText(`– ${until}`)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Join Gold Care' })).toHaveCount(0);
});

test('a signed-in patient writes to the hospital and the team replies', async ({
  page,
  browser,
  isMobile,
}) => {
  const name = uniqueName('Meena');
  await signUpPatient(page, name);
  await page.goto('/contact');
  const form = page.getByRole('region', { name: 'Send us a message' });
  await expect(form).toContainText(`Sending as ${name}.`);
  await form
    .getByRole('combobox', { name: 'What is this about?' })
    .selectOption({ label: 'General enquiry' });
  await form.getByRole('textbox', { name: 'Your message' }).fill('Is the lab open on Sundays?');
  await form.getByRole('button', { name: 'Send message' }).click();
  await expect(form.getByRole('status')).toContainText('Thank you, we have your message');
  await expect(form.getByRole('button', { name: 'Send another message' })).toBeVisible();

  // The support team sees it in the admin panel and replies.
  const admin = await browser.newPage();
  await signInAdmin(admin);
  await admin.goto('/admin/support');
  await admin
    .getByRole('button', { name: new RegExp(`^${name} .*Is the lab open on Sundays\\? 1 new$`) })
    .click();
  await expect(admin.getByRole('main')).toContainText(
    new RegExp(`${name}\\s*Patient account\\s*Contact form`),
  );
  await admin.getByRole('textbox', { name: 'Reply' }).fill('Yes, from 8 AM to 1 PM.');
  await admin.getByRole('textbox', { name: 'Reply' }).press('Enter');
  await expect(admin.getByRole('textbox', { name: 'Reply' })).toHaveValue('');
  await expect(admin.getByRole('main')).toContainText('Yes, from 8 AM to 1 PM.');
  await admin.close();

  // The patient reads the reply in the chat on the website.
  // On a phone the chat is under Profile › Help & support; on a computer, in the bar at the top.
  // The button's name also says how many replies are unread.
  if (isMobile) {
    await page.goto('/me');
    await page.getByRole('button', { name: 'Chat with us, 1 unread reply' }).click();
  } else {
    await page.reload();
    await page.getByRole('button', { name: 'Contact Us, 1 unread reply' }).click();
  }
  const chat = page.getByRole('dialog', { name: 'Chat with us' });
  await expect(chat.getByText('Is the lab open on Sundays?')).toBeVisible();
  await expect(chat.getByText('Yes, from 8 AM to 1 PM.')).toBeVisible();
});
