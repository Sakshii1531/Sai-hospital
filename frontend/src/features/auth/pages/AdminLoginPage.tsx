import { LoginForm } from '../components/LoginForm';

export function AdminLoginPage() {
  return (
    <>
      <h1 className="text-xl font-semibold">Admin sign in</h1>
      <p className="mt-1 mb-6 text-sm text-slate-600">For hospital administrators only.</p>
      <LoginForm />
    </>
  );
}
