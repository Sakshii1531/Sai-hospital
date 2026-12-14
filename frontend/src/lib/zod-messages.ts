import { z } from 'zod';

const plural = (n: number | bigint, one: string) => `${n} ${one}${Number(n) === 1 ? '' : 's'}`;

/**
 * Plain wording for every rule that has no message of its own, so forms show "At least 2
 * characters" instead of "Too small: expected string to have >=2 characters". The backend has
 * the same wording in `core/http/validation-messages.ts`. A message set on a schema always wins.
 */
z.config({
  customError: (issue) => {
    switch (issue.code) {
      case 'invalid_type':
        if (issue.input === undefined || issue.input === null || issue.input === '') return 'Required';
        if (issue.expected === 'int') return 'Enter a whole number';
        if (issue.expected === 'number') return 'Enter a number';
        return undefined;
      case 'too_small':
        if (issue.origin === 'string')
          return Number(issue.minimum) <= 1 ? 'Required' : `At least ${plural(issue.minimum, 'character')}`;
        if (issue.origin === 'array') return `Add at least ${issue.minimum}`;
        return `Must be ${issue.inclusive === false ? 'more than' : 'at least'} ${issue.minimum}`;
      case 'too_big':
        if (issue.origin === 'string') return `At most ${plural(issue.maximum, 'character')}`;
        if (issue.origin === 'array') return `At most ${issue.maximum} allowed`;
        return `Must be ${issue.inclusive === false ? 'less than' : 'at most'} ${issue.maximum}`;
      case 'invalid_value':
        return issue.input === undefined || issue.input === ''
          ? 'Required'
          : 'Choose one of the listed options';
      default:
        return undefined;
    }
  },
});
