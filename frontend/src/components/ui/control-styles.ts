import { cn } from '@/lib/cn';

/** Border, focus and error look shared by select and text area controls. */
export const controlClass = (error?: string) =>
  cn(
    'block w-full rounded-md border border-slate-300 bg-white px-3 text-sm shadow-xs',
    'focus:border-brand-500 focus:ring-2 focus:ring-brand-100 focus:outline-none',
    'disabled:bg-slate-100 disabled:text-slate-500',
    error && 'border-red-500 focus:border-red-500 focus:ring-red-100',
  );
