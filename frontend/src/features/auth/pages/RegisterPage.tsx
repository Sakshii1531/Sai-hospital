import { Link, useLocation } from 'react-router';

import { RegisterForm } from '../components/RegisterForm';

export function RegisterPage() {
  const { state } = useLocation();
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Create your account</h1>
      <p className="mt-1 mb-6 text-sm text-slate-500">Book visits and get your reports online.</p>
      <RegisterForm />
      <p className="mt-6 text-center text-sm text-slate-600">
        Already registered?{' '}
        <Link to="/app/login" state={state} className="font-medium text-brand-600 hover:underline">
          Sign in
        </Link>
      </p>
    </>
  );
}
