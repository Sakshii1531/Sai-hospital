import { useState } from 'react';
import type { z } from 'zod';

/**
 * Field errors for forms kept in plain state (the others use react-hook-form). Nothing shows
 * until the first submit; from then on each message updates as the user fixes the field.
 *
 *   const { errors, validate } = useFieldErrors(schema, { name });
 *   onSubmit: const data = validate(); if (!data) return; save(data);
 *
 * `errors` is keyed by path: "name", "areas.0.pincode".
 */
export function useFieldErrors<S extends z.ZodType>(schema: S, values: unknown) {
  const [shown, setShown] = useState(false);
  const result = schema.safeParse(values);
  const errors: Record<string, string | undefined> = {};
  if (shown && !result.success) {
    for (const issue of result.error.issues) errors[issue.path.join('.')] ??= issue.message;
  }
  return {
    errors,
    /** Shows the errors, or returns the checked (trimmed) values when there are none. */
    validate: (): z.output<S> | null => {
      setShown(!result.success);
      return result.success ? result.data : null;
    },
    /** Hides the errors again, e.g. when a wizard moves to another step. */
    reset: () => setShown(false),
  };
}
