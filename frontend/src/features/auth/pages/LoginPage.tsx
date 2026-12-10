import { useState } from 'react';

import { PatientSignIn } from '../components/PatientSignIn';

const HEADINGS = {
  mobile: {
    title: 'Sign in or sign up 👋',
    text: 'Enter your mobile number to see your appointments, reports and bills. New here? The same steps create your account.',
  },
  code: { title: 'Enter the code', text: 'Check your messages for the code we just sent.' },
  details: { title: 'Create your account', text: 'Just one more step.' },
} as const;

/** Patients: sign in, or sign up, with a mobile number and a texted code. */
export function LoginPage() {
  const [step, setStep] = useState<keyof typeof HEADINGS>('mobile');
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900 lg:text-[1.65rem]">
        {HEADINGS[step].title}
      </h1>
      <p className="mt-1 mb-5 text-sm leading-relaxed text-slate-500">{HEADINGS[step].text}</p>
      <PatientSignIn onStepChange={setStep} />
    </>
  );
}
