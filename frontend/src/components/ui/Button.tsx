import type { ComponentProps } from 'react';

import { cn } from '@/lib/cn';

import { buttonStyles, type ButtonStyleProps } from './button-styles';
import { Spinner } from './Spinner';

interface ButtonProps extends ComponentProps<'button'>, ButtonStyleProps {
  isLoading?: boolean;
}

export function Button({
  variant,
  size,
  isLoading = false,
  disabled,
  className,
  children,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || isLoading}
      aria-busy={isLoading || undefined}
      className={cn(buttonStyles({ variant, size }), className)}
      {...props}
    >
      {isLoading && <Spinner className="size-4" />}
      {children}
    </button>
  );
}
