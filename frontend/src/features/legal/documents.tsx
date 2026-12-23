import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { useContacts, useSiteName } from '@/features/settings';

function H({ children }: { children: ReactNode }) {
  return (
    <h2 className="mt-7 mb-2 text-lg font-semibold tracking-tight text-slate-900 first:mt-0">{children}</h2>
  );
}

function ContactLine() {
  const siteName = useSiteName();
  const { supportPhone, supportEmail } = useContacts();
  return (
    <p>
      Write to the {siteName} grievance officer
      {supportEmail && (
        <>
          {' '}
          at{' '}
          <a
            href={`mailto:${supportEmail}`}
            className="font-medium text-brand-700 underline underline-offset-2"
          >
            {supportEmail}
          </a>
        </>
      )}
      , call{' '}
      <a href={`tel:${supportPhone}`} className="font-medium text-brand-700 underline underline-offset-2">
        {supportPhone}
      </a>
      , or use Support chat in the app. We reply within 30 days.
    </p>
  );
}

/** The Privacy policy's text. Used by its page and by the sign-up form's pop-up. */
export function PrivacyPolicy() {
  const siteName = useSiteName();
  return (
    <>
      <H>Who we are</H>
      <p>
        {siteName} (&ldquo;we&rdquo;) runs this website and app so you can book doctor visits, order lab
        tests, get your reports and pay your bills. This policy explains what personal data we collect, why,
        and the choices you have. It follows India&apos;s Digital Personal Data Protection Act, 2023.
      </p>

      <H>What we collect</H>
      <ul>
        <li>
          <strong>Account details:</strong> your name, email and password (stored only as a secure hash).
        </li>
        <li>
          <strong>Profile and health details you add:</strong> phone, date of birth, gender, blood group,
          address, emergency contact and photo, and the family members you book for.
        </li>
        <li>
          <strong>Care records:</strong> your appointments, lab orders, reports and memberships.
        </li>
        <li>
          <strong>Payments:</strong> amounts, receipts and the payment reference. Card, UPI and bank details
          are handled by our payment partner (Razorpay); we never see or store them.
        </li>
        <li>
          <strong>Sign-in and device data:</strong> the browser and IP address of your signed-in sessions, to
          keep your account secure.
        </li>
        <li>
          <strong>Location, if you allow it:</strong> used in your browser to find the branch nearest to you.
          We don&apos;t receive or store it; you can refuse and choose a branch yourself.
        </li>
        <li>
          <strong>Messages:</strong> what you send us through Support chat or the form on our Contact page. If
          you write to us without signing in, we also keep the name and phone number you give us, and your
          email if you add one, so we can reply.
        </li>
      </ul>

      <H>Why we use it</H>
      <ul>
        <li>To book and manage your visits and tests, and to show you your reports and receipts.</li>
        <li>So our doctors and staff can care for you.</li>
        <li>To take payments and keep the accounts and tax records the law requires.</li>
        <li>To answer your questions and send emails about your account (for example a password reset).</li>
        <li>To keep the service secure and working, and to prevent fraud.</li>
      </ul>
      <p>We do not sell your data or use your health information for advertising.</p>

      <H>Who we share it with</H>
      <ul>
        <li>Our doctors, nurses and staff, only as needed for your care and your bookings.</li>
        <li>Service providers who work for us: hosting, email delivery and payment processing (Razorpay).</li>
        <li>Authorities, when the law requires it.</li>
      </ul>

      <H>How long we keep it</H>
      <p>
        We keep your account details while you have an account. Medical and payment records are kept for as
        long as Indian law requires hospitals to keep them, even after you delete your account; they are then
        no longer linked to your name, email or contact details.
      </p>

      <H>Your rights and choices</H>
      <ul>
        <li>
          <strong>See and correct</strong> your details any time in{' '}
          <Link to="/my-profile" className="font-medium text-brand-700 underline underline-offset-2">
            My profile
          </Link>
          .
        </li>
        <li>
          <strong>Delete your account</strong> yourself from My profile. We erase your personal details,
          cancel unpaid bookings and sign you out everywhere.
        </li>
        <li>
          <strong>Withdraw consent</strong> or ask what data we hold by contacting us (below). Withdrawing
          consent may mean we can no longer book services for you online.
        </li>
        <li>
          <strong>Complain</strong> to our grievance officer, and if you&apos;re not satisfied, to the Data
          Protection Board of India.
        </li>
      </ul>

      <H>Security</H>
      <p>
        Data travels encrypted (HTTPS). Passwords are hashed, reports are shared only through private links
        that expire, and staff access is limited to what their job needs.
      </p>

      <H>Children</H>
      <p>
        Accounts are for adults. A parent or guardian can book visits and tests for a child through Family
        members in their own account.
      </p>

      <H>Contact us</H>
      <ContactLine />

      <H>Changes</H>
      <p>
        If we change this policy we&apos;ll update the date below, and tell you in the app if the change
        matters to you.
      </p>
    </>
  );
}

/** The Terms of use's text. Used by its page and by the sign-up form's pop-up. */
export function TermsOfUse() {
  const siteName = useSiteName();
  const { emergencyPhone } = useContacts();
  return (
    <>
      <H>Using this service</H>
      <p>
        These terms apply when you use the {siteName} website and app. By creating an account you agree to
        them and to our{' '}
        <Link to="/privacy" className="font-medium text-brand-700 underline underline-offset-2">
          Privacy policy
        </Link>
        .
      </p>

      <H>Not for emergencies</H>
      <p>
        Do not use online booking or chat in an emergency. Call{' '}
        <a href={`tel:${emergencyPhone}`} className="font-semibold text-red-700 underline underline-offset-2">
          {emergencyPhone}
        </a>{' '}
        or go to the nearest emergency department.
      </p>

      <H>Your account</H>
      <ul>
        <li>Give true details and keep them up to date. Keep your password secret.</li>
        <li>You are responsible for what is done in your account.</li>
        <li>
          When you book for a family member, you confirm you are allowed to share their details and to book
          for them.
        </li>
      </ul>

      <H>Appointments</H>
      <ul>
        <li>Your slot and token are confirmed when you book. Please arrive 10 minutes early and check in.</li>
        <li>Times are a guide: emergencies and longer consultations can cause delays.</li>
        <li>
          You can move a visit yourself up to two times before it starts, and cancel unpaid visits. To cancel
          a paid visit, contact us.
        </li>
        <li>If a doctor becomes unavailable, we&apos;ll contact you to reschedule or refund.</li>
      </ul>

      <H>Payments and refunds</H>
      <ul>
        <li>Prices are in Indian rupees and include applicable taxes unless shown otherwise.</li>
        <li>Online payments are processed by Razorpay. You can download a receipt for every payment.</li>
        <li>
          Refunds for cancelled paid visits or tests are made to the original payment method, normally within
          7 working days of approval.
        </li>
      </ul>

      <H>Lab tests and reports</H>
      <p>
        Follow the preparation shown for each test. Reports are made available online for you to download;
        discuss them with a doctor before acting on them.
      </p>

      <H>Memberships</H>
      <p>
        Membership benefits apply only to the member, for the plan&apos;s validity period, and can&apos;t be
        transferred or exchanged for cash. Unused benefits lapse at the end of the period.
      </p>

      <H>Medical information</H>
      <p>
        Information on this website is general and does not replace a consultation. Diagnosis and treatment
        are decided by your doctor.
      </p>

      <H>Fair use</H>
      <p>
        Don&apos;t misuse the service: no false bookings, no attempts to access other people&apos;s data, no
        disruption of the website. We may suspend accounts that do.
      </p>

      <H>Ending your account</H>
      <p>
        You can delete your account any time from My profile, once paid bookings still to come are settled.
        The Privacy policy explains what we keep.
      </p>

      <H>Liability</H>
      <p>
        We work to keep the service available and accurate but can&apos;t promise it will always be
        error-free. Nothing in these terms limits rights you have under Indian consumer law.
      </p>

      <H>Law and disputes</H>
      <p>These terms are governed by the laws of India.</p>

      <H>Contact us</H>
      <ContactLine />
    </>
  );
}
