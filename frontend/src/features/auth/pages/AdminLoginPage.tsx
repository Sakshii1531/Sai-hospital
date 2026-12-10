import { LayoutDashboard } from 'lucide-react';

import { LoginForm } from '../components/LoginForm';

export function AdminLoginPage() {
  return (
    <>
      <span className="flex size-12 items-center justify-center rounded-xl bg-brand-50 text-brand-700 ring-1 ring-brand-100">
        <LayoutDashboard className="size-6" aria-hidden="true" />
      </span>
      <h1 className="mt-5 text-2xl font-semibold tracking-tight text-slate-900">Admin sign in</h1>
      <p className="mt-1.5 mb-7 text-sm text-slate-600">
        Welcome back. Sign in with the staff account your administrator gave you.
      </p>
      <LoginForm />
    </>
  );
}
