import { UserPlus } from 'lucide-react';
import { Link, useLocation } from 'react-router';

import { LoginForm } from '../components/LoginForm';

export function LoginPage() {
  const { state } = useLocation();
  return (
    <>
      <h1 className="text-2xl font-semibold lg:text-[1.65rem] tracking-tight text-slate-900">
        Welcome back 👋
      </h1>
      <p className="mt-1 mb-5 text-sm leading-relaxed text-slate-500">
        Sign in to see your appointments, reports and bills.
      </p>
      <LoginForm />
      <div className="mt-5 flex items-center gap-3 text-xs font-medium text-slate-400">
        <span className="h-px flex-1 bg-slate-200" />
        New patient?
        <span className="h-px flex-1 bg-slate-200" />
      </div>
      <Link
        to="/register"
        state={state}
        className="mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-brand-200 bg-brand-50/60 text-[15px] font-semibold text-brand-700 transition-colors hover:bg-brand-50 active:scale-[0.99]"
      >
        <UserPlus className="size-4" aria-hidden="true" />
        Create an account
      </Link>
    </>
  );
}
