import { Link } from 'react-router';

import { LoginForm } from '../components/LoginForm';

export function LoginPage() {
  return (
    <>
      <h1 className="text-xl font-semibold">Sign in</h1>
      <p className="mt-1 mb-6 text-sm text-slate-600">Access your appointments, reports and bills.</p>
      <LoginForm />
      <p className="mt-6 text-center text-sm text-slate-600">
        New patient?{' '}
        <Link to="/register" className="font-medium text-brand-600 hover:underline">
          Create an account
        </Link>
      </p>
    </>
  );
}
