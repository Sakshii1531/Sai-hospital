import { Navigate, useLocation } from 'react-router';

/** An old URL: the page's new address, keeping the query (e.g. ?doctorId=) and state. */
export function Moved({ to }: { to: string }) {
  const { search, state } = useLocation();
  return <Navigate to={`${to}${search}`} state={state} replace />;
}
