import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';

import { toApiError } from './api-error';

/**
 * Shows server-side validation errors on the matching form fields and returns
 * the message to display at form level for everything else.
 */
export function applyServerErrors<T extends FieldValues>(error: unknown, setError: UseFormSetError<T>) {
  const apiError = toApiError(error);
  const issues = apiError.fieldIssues;
  issues.forEach(({ path, message }) => setError(path as Path<T>, { type: 'server', message }));
  return issues.length > 0 ? null : apiError.message;
}
