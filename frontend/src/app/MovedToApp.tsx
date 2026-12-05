import { Navigate, useLocation } from 'react-router';

/** An old patient URL: the same page in the patient app, keeping the query (e.g. ?doctorId=) and state. */
export function MovedToApp({ path }: { path: string }) {
  const { search, state } = useLocation();
  return <Navigate to={`${path}${search}`} state={state} replace />;
}
