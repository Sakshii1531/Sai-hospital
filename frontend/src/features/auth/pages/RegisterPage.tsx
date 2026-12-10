import { Navigate, useLocation } from 'react-router';

/** Signing up is part of signing in with a mobile number: old /register links go there. */
export function RegisterPage() {
  const { state } = useLocation();
  return <Navigate to="/login" state={state} replace />;
}
