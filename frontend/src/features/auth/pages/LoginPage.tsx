import { Link, useLocation } from 'react-router';

import { LoginForm } from '../components/LoginForm';

export function LoginPage() {
  const { state } = useLocation();
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Welcome back</h1>
      <p className="mt-1 mb-6 text-sm text-slate-500">Sign in to see your appointments, reports and bills.</p>
      <LoginForm />
      <p className="mt-6 text-center text-sm text-slate-600">
        New patient?{' '}
        <Link to="/app/register" state={state} className="font-medium text-brand-600 hover:underline">
          Create an account
        </Link>
      </p>
    </>
  );
}
