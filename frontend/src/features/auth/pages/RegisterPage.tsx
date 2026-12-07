import { Link, useLocation } from 'react-router';

import { RegisterForm } from '../components/RegisterForm';

export function RegisterPage() {
  const { state } = useLocation();
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900 lg:text-[1.65rem]">
        Create your account
      </h1>
      <p className="mt-1 mb-5 text-sm text-slate-500">Book visits and get your reports online.</p>
      <RegisterForm />
      <p className="mt-5 text-center text-sm text-slate-600">
        Already registered?{' '}
        <Link
          to="/login"
          state={state}
          className="font-semibold text-brand-700 underline-offset-4 hover:underline"
        >
          Sign in
        </Link>
      </p>
    </>
  );
}
